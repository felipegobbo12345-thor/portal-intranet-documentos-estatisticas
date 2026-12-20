// Ajuste do build para o servidor da intranet da PM (intranet.exemplo.gov.br/unidades/cprv/).
// Só age quando a variável CPRV_BASE está definida (npm run build:intranet). Sem ela, o build continua igual.
//
// O servidor da PM é Nginx + PHP e não aceita configuração nossa (.htaccess não funciona), por isso:
//  1. todos os endereços "/..." das páginas e do CSS ganham o endereço base (ex.: /unidades/cprv/...);
//  2. o <html> recebe data-base e data-api="php" (os scripts usam para montar endereços e chamar api/index.php);
//  3. a política de segurança (CSP) vai numa <meta> dentro de cada página, já que não dá para mandar cabeçalho;
//  4. as páginas restritas (estatisticas e admin) viram index.php e só abrem com login (privado/guarda.php).
import { readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'";

// páginas restritas: pasta dentro do site -> nível exigido (null = qualquer pessoa com login), caminho de volta após entrar
// e área do login (cada área tem sessão própria; null = a página de administração, que diz a área no endereço ?a=)
const RESTRITAS = [
  { pasta: 'estatisticas', nivel: null, volta: '/estatisticas/', area: 'estatisticas' },
  { pasta: 'admin/usuarios', nivel: 'administrador', volta: '/admin/usuarios/', area: null },
  { pasta: 'admin/arquivos', nivel: 'administrador', volta: '/admin/arquivos/', area: null },
  { pasta: 'admin/p3', nivel: 'administrador', volta: '/admin/p3/', area: 'estatisticas' },
  { pasta: 'documentos/secretaria/reservados', nivel: null, volta: '/documentos/secretaria/reservados/', area: 'reservados' },
];

async function* arquivos(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    // acervo: só PDFs, fotos e JSON (os scripts já somam o endereço base)
    if (e.isDirectory()) { if (e.name !== 'acervo') yield* arquivos(p); }
    else yield p;
  }
}

/** Normaliza: "unidades/cprv" -> "/unidades/cprv" (sem barra no fim). */
export const normalizarBase = (b) => '/' + String(b || '').replace(/^\/+|\/+$/g, '');

export function prefixarHtml(html, base) {
  const pref = (u) => (u.startsWith('/') && !u.startsWith('//') && !u.startsWith(base + '/') ? base + u : u);
  let s = html.replace(/(\s(?:href|src|action|poster|data-src|data-href|data-full)=)(["'])(\/[^"']*)\2/gi, (_, a, q, u) => a + q + pref(u) + q);
  s = s.replace(/(\ssrcset=)(["'])([^"']*)\2/gi, (_, a, q, v) => a + q + v.split(',').map((p) => p.replace(/^(\s*)(\S+)/, (m, e, u) => e + pref(u))).join(',') + q);
  s = s.replace(/url\((["']?)(\/[^)"']*)\1\)/g, (_, q, u) => `url(${q}${pref(u)}${q})`);
  if (!/<html[^>]*\sdata-base=/.test(s)) s = s.replace(/<html(\s|>)/, `<html data-base="${base}" data-api="php"$1`);
  if (!s.includes('http-equiv="Content-Security-Policy"')) {
    s = s.replace(/(<meta charset="utf-8"\s*\/?>)/i, `$1<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
  }
  return s;
}

export function prefixarCss(css, base) {
  return css.replace(/url\((["']?)(\/[^)"']*)\1\)/g, (m, q, u) => (u.startsWith('//') || u.startsWith(base + '/') ? m : `url(${q}${base}${u}${q})`));
}

function paginaPhp(html, r) {
  if (html.includes('<?')) throw new Error(`intranet: a página ${r.pasta} tem "<?" no HTML; não dá para virar PHP com segurança.`);
  const subir = r.pasta.split('/').map(() => '..').join('/');
  const nivel = r.nivel ? `'${r.nivel}'` : 'null';
  return `<?php require __DIR__ . '/${subir}/privado/guarda.php'; cprv_guarda(${nivel}, '${r.volta}', ${r.area ? `'${r.area}'` : 'null'}); ?>\n` + html;
}

export async function ajustarParaIntranet(dir, baseBruta) {
  const base = normalizarBase(baseBruta);
  let n = 0;
  for await (const f of arquivos(dir)) {
    if (f.endsWith('.html')) { const t = await readFile(f, 'utf8'); const novo = prefixarHtml(t, base); if (novo !== t) { await writeFile(f, novo); n++; } }
    else if (f.endsWith('.css')) { const t = await readFile(f, 'utf8'); const novo = prefixarCss(t, base); if (novo !== t) { await writeFile(f, novo); n++; } }
  }
  for (const r of RESTRITAS) {
    const html = join(dir, ...r.pasta.split('/'), 'index.html');
    await writeFile(join(dir, ...r.pasta.split('/'), 'index.php'), paginaPhp(await readFile(html, 'utf8'), r));
    await rm(html);
  }
  return { base, ajustados: n };
}

/** Integração do Astro: roda no fim do build quando CPRV_BASE existe. */
export default function intranet() {
  return {
    name: 'cprv-intranet',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const base = process.env.CPRV_BASE;
        if (!base) return;
        const r = await ajustarParaIntranet(fileURLToPath(dir), base);
        logger.info(`endereço base ${r.base}: ${r.ajustados} arquivos ajustados; estatisticas, admin e BI reservados viraram index.php com login`);
      },
    },
  };
}
