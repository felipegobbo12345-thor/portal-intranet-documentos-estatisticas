// Importa do backup do WordPress antigo as páginas das medalhas (Institucional › Honrarias).
//
// Uso:  npm run paginas-antigas            (usa os caminhos padrão abaixo)
//       node scripts/importar-paginas-antigas.mjs <backup.sql.gz> <pasta wp-content/uploads>
//
// Entrada (só leitura): o backup do banco (D:\SITE - CPRV\BANCO-cprv-*.sql.gz) e a cópia dos arquivos.
// Saída:  src/data/paginas-antigas.json  (texto das páginas, já limpo)
//         public/acervo/paginas/          (imagens usadas nessas páginas, em WebP)
//
// Segurança: o HTML do WordPress NÃO é copiado como veio. Cada página é lida por um analisador e
// reescrita do zero só com uma lista fechada de elementos (p, h2, ul, table, img, video...).
// Atributos de estilo, classes, scripts, iframes, formulários e eventos (onclick...) são descartados;
// links só passam se forem http(s), mailto ou páginas do próprio site.
import fs from 'node:fs';
import { mkdir, copyFile, writeFile, stat, rm } from 'node:fs/promises';
import zlib from 'node:zlib';
import readline from 'node:readline';
import path from 'node:path';
import sharp from 'sharp';
import { parse, ELEMENT_NODE, TEXT_NODE } from 'ultrahtml';

const BACKUP = process.argv[2] || 'D:/SITE - CPRV/BANCO-cprv-2026-12-15.sql.gz';
const UPLOADS = process.argv[3] || 'D:/SITE - CPRV/wp-content/uploads';
const SAIDA_JSON = 'src/data/paginas-antigas.json';
const PASTA_MIDIA = 'public/acervo/paginas';
const URL_MIDIA = '/acervo/paginas';

// ---------- quais páginas trazer e onde ficam no site novo ----------
// Por decisão do CPRv (15/12/2026) só as duas páginas das medalhas vieram. O resto do site antigo
// (dicas, notícias, vídeos etc.) ficou de fora; as fotos dessas páginas já estão na Galeria.
const PAGINAS = [
  { antigo: 'medalha-cinquentenario-do-policiamento-rodoviario', secao: 'institucional', grupo: 'Honrarias', slug: 'medalha-cinquentenario' },
  { antigo: 'medalhao-do-merito-policial-rodoviario', secao: 'institucional', grupo: 'Honrarias', slug: 'medalhao-do-merito' },
];
// Páginas do site antigo que já existem no novo (links para elas são reaproveitados)
const JA_EXISTEM = {
  inicio: '/', historico: '/historico/', comandante: '/comandantes/', contato: '/contato/',
  'boletins-internos': '/documentos/boletins/', legislacao: '/documentos/legislacao/', monografias: '/documentos/trabalhos/',
  'anos-anteriores': '/galeria/', 'versao-em-portugues': '/galeria/',
};
// ---------- 1. ler o backup ----------
function lerTupla(s) {
  const out = []; let i = 1; const n = s.length;
  while (i < n) {
    while (s[i] === ' ' || s[i] === ',') i++;
    if (s[i] === ')') break;
    if (s[i] === "'") {
      i++; let v = '';
      while (i < n) {
        const c = s[i];
        if (c === '\\') { const d = s[i + 1]; v += d === 'n' ? '\n' : d === 'r' ? '\r' : d === 't' ? '\t' : d === '0' ? '' : d; i += 2; continue; }
        if (c === "'") { if (s[i + 1] === "'") { v += "'"; i += 2; continue; } i++; break; }
        v += c; i++;
      }
      out.push(v);
    } else {
      let j = i; while (j < n && s[j] !== ',' && s[j] !== ')') j++;
      const t = s.slice(i, j).trim(); out.push(t === 'NULL' ? null : t); i = j;
    }
  }
  return out;
}

const posts = new Map(); const anexos = new Map(); let tablepress = {};
{
  const rl = readline.createInterface({ input: fs.createReadStream(BACKUP).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  let tabela = null, cols = null;
  for await (const linha of rl) {
    const m = linha.match(/^INSERT INTO `([^`]+)` \(([^)]*)\) VALUES/);
    if (m) { tabela = ['wp_posts', 'wp_postmeta', 'wp_options'].includes(m[1]) ? m[1] : null; cols = m[2].replace(/`/g, '').split(', '); continue; }
    if (!tabela || !linha.startsWith('(')) continue;
    const v = lerTupla(linha); const o = {}; cols.forEach((c, k) => (o[c] = v[k]));
    if (tabela === 'wp_posts' && o.post_type !== 'revision') posts.set(o.ID, o);
    else if (tabela === 'wp_postmeta' && o.meta_key === '_wp_attached_file') anexos.set(o.post_id, o.meta_value);
    else if (tabela === 'wp_options' && o.option_name === 'tablepress_tables') tablepress = JSON.parse(o.option_value).table_post || {};
    if (/\);\s*$/.test(linha)) tabela = null;
  }
}
const porNomeArquivo = new Map([...anexos.values()].map((rel) => [path.basename(rel).toLowerCase(), rel]));
const porSlug = new Map([...posts.values()].filter((p) => p.post_type === 'page' && p.post_status === 'publish').map((p) => [p.post_name, p]));
console.log(`backup lido: ${posts.size} registros, ${anexos.size} anexos`);

// ---------- 2. mídia (imagens → WebP, vídeos copiados) ----------
await rm(PASTA_MIDIA, { recursive: true, force: true });
await mkdir(PASTA_MIDIA, { recursive: true });
const midiaPronta = new Map();
const porUrl = new Map(); // url nova → { url, w, h } (só arquivos gerados por este script)
const nomeSeguro = (rel) => rel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');

/** Caminho relativo dentro de uploads a partir de uma URL antiga; null se não for do site. */
function relUploads(url) {
  const m = /\/wp-content\/uploads\/(.+)$/i.exec(decodeURIComponent(url.split(/[?#]/)[0]));
  return m ? m[1].replace(/-\d+x\d+(\.[a-z0-9]+)$/i, '$1') : null; // usa o original, não a miniatura
}

/** Copia/otimiza um arquivo de uploads e devolve { url, w, h } (ou null se não existir). */
async function midia(rel) {
  if (!rel) return null;
  if (midiaPronta.has(rel)) return midiaPronta.get(rel);
  let origem = path.join(UPLOADS, rel);
  if (!fs.existsSync(origem)) { midiaPronta.set(rel, null); return null; }
  const ext = path.extname(rel).toLowerCase();
  let r = null;
  if (['.jpg', '.jpeg', '.png', '.gif', '.tif', '.tiff', '.webp'].includes(ext)) {
    const nome = nomeSeguro(rel.replace(/\.[^.]+$/, '')) + '.webp';
    const destino = path.join(PASTA_MIDIA, nome);
    const info = await sharp(origem, { failOn: 'none' }).rotate()
      .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toFile(destino);
    r = { url: `${URL_MIDIA}/${nome}`, w: info.width, h: info.height };
  } else if (['.mp4', '.pdf', '.mp3'].includes(ext)) {
    const nome = nomeSeguro(rel);
    const destino = path.join(PASTA_MIDIA, nome);
    const [a, b] = [await stat(origem), fs.existsSync(destino) ? await stat(destino) : null];
    if (!b || b.size !== a.size) await copyFile(origem, destino);
    r = { url: `${URL_MIDIA}/${nome}` };
  }
  midiaPronta.set(rel, r);
  if (r) porUrl.set(r.url, r);
  return r;
}

// ---------- 3. limpeza do HTML ----------
const ENTIDADES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ordm: 'º', ordf: 'ª', deg: '°', middot: '·', bull: '•', copy: '©', reg: '®', sect: '§', eacute: 'é', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', ccedil: 'ç', atilde: 'ã', otilde: 'õ', acirc: 'â', ecirc: 'ê', ocirc: 'ô', agrave: 'à', Eacute: 'É', Aacute: 'Á', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ccedil: 'Ç', Atilde: 'Ã', Otilde: 'Õ', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô', Agrave: 'À' };
const decodificar = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (t, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENTIDADES[e] ?? t;
});
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const BLOCOS = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'br']);
const INLINE = new Set(['strong', 'em', 'u', 'sup', 'sub']);
const RENOMEAR = { b: 'strong', i: 'em', h1: 'h2', h5: 'h4', h6: 'h4', dl: 'ul', dt: 'li', dd: 'li' };
const DESCARTAR = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'select', 'textarea', 'button', 'noscript', 'svg', 'math', 'template', 'link', 'meta']);

/** Resolve um href antigo para um destino seguro, ou null (o link vira texto). */
async function href(url, mapaPaginas) {
  url = decodificar(url || '').trim();
  if (/^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(url)) return url;
  let rel = relUploads(url);
  if (!rel && /policiamilitar\.sp\.gov\.br\/unidades\/cprv\/.+\.(pdf|jpe?g|png|mp4)$/i.test(url)) rel = porNomeArquivo.get(decodeURIComponent(path.basename(url)).toLowerCase()) || null;
  if (rel) return (await midia(rel))?.url ?? null;
  const pid = /[?&](?:page_id|p)=(\d+)/.exec(url);
  if (pid && /policiamilitar\.sp\.gov\.br\/unidades\/cprv/i.test(url)) { const p = posts.get(pid[1]); return (p && mapaPaginas.get(p.post_name)) || null; }
  if (/^https?:\/\/[a-z0-9.-]+(?::\d+)?(\/[^\s<>"']*)?$/i.test(url)) {
    if (/^https?:\/\/(www\.)?facebook\.com\/hashtag\//i.test(url)) url = url.split('?')[0]; // tira o rastreamento
    return url;
  }
  return null;
}

async function limpar(nos, mapaPaginas, ctx) {
  let out = '';
  for (const no of nos) {
    if (no.type === TEXT_NODE) { out += esc(decodificar(no.value)); continue; }
    if (no.type !== ELEMENT_NODE) continue; // comentários etc.
    let nome = no.name.toLowerCase();
    if (DESCARTAR.has(nome)) continue;
    nome = RENOMEAR[nome] || nome;
    const a = no.attributes || {};
    if (nome === 'img') {
      const rel = relUploads(a.src || '');
      if (rel && /barra_menu/i.test(rel)) continue; // barrinha decorativa dos títulos
      const m = porUrl.get(a.src) || (await midia(rel));
      if (!m || !m.w) continue;
      const alt = esc(decodificar(a.alt || '').trim() || ctx.titulo);
      out += `<img src="${m.url}" alt="${alt}" width="${m.w}" height="${m.h}" loading="lazy" decoding="async">`;
      continue;
    }
    if (nome === 'video') { out += await limpar(no.children, mapaPaginas, ctx); continue; }
    const dentro = await limpar(no.children, mapaPaginas, ctx);
    if (nome === 'a') {
      const h = await href(a.href, mapaPaginas);
      if (!h || !dentro.trim()) { out += dentro; continue; }
      const externo = /^https?:/i.test(h);
      out += `<a href="${esc(h)}"${externo ? ' target="_blank" rel="noopener noreferrer"' : ''}>${dentro}</a>`;
      continue;
    }
    if (nome === 'br' || nome === 'hr') { out += `<${nome}>`; continue; }
    if (nome === 'td' || nome === 'th') {
      const span = ['colspan', 'rowspan'].filter((k) => /^\d{1,2}$/.test(a[k] || '')).map((k) => ` ${k}="${a[k]}"`).join('');
      out += `<${nome}${span}>${dentro.trim()}</${nome}>`;
      continue;
    }
    if (BLOCOS.has(nome) || INLINE.has(nome)) {
      if (['p', 'li', 'h2', 'h3', 'h4', 'strong', 'em', 'u', 'blockquote', 'figcaption', 'figure'].includes(nome) && !dentro.replace(/<br>/g, '').trim()) continue;
      out += `<${nome}>${/^h[234]$/.test(nome) ? dentro.trim() : dentro}</${nome}>`;
      continue;
    }
    out += dentro; // span, div, font, center... : fica só o conteúdo
  }
  return out;
}

// ---------- 4. shortcodes do WordPress / WPBakery ----------
async function expandirShortcodes(html, ctx) {
  // imagem de capa da página (fundo da primeira faixa)
  const capa = /\[vc_row[^\]]*\bbg_image="(\d+)"/.exec(html);
  if (capa && anexos.has(capa[1])) ctx.capa = await midia(anexos.get(capa[1]));
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  // tabelas do TablePress
  html = html.replace(/\[table id=(\d+)\s*\/?\]/g, (_, id) => {
    const p = posts.get(String(tablepress[id]));
    if (!p) return '';
    let linhas; try { linhas = JSON.parse(p.post_content); } catch { return ''; }
    const cel = (c, t) => `<${t}>${esc(String(c)).trim().replace(/\n+/g, '<br>')}</${t}>`;
    const [cab, ...resto] = linhas;
    return `\n\n<table><thead><tr>${cab.map((c) => cel(c, 'th')).join('')}</tr></thead><tbody>${resto.map((l) => `<tr>${l.map((c) => cel(c, 'td')).join('')}</tr>`).join('')}</tbody></table>\n\n`;
  });
  // imagens soltas
  const trocas = [];
  const linkImg = {};
  html = html.replace(/\[vc_single_image([^\]]*)\]/g, (t, at) => {
    const id = (/\bimage="(\d+)"/.exec(at) || [])[1]; if (!id) return '';
    const ln = /\blink="([^"]+)"/.exec(at); if (ln) linkImg[id] = ln[1];
    trocas.push(id); return `\n\n@@IMG${id}@@\n\n`;
  });
  for (const id of trocas) {
    const m = anexos.has(id) ? await midia(anexos.get(id)) : null;
    const t0 = decodificar(posts.get(id)?.post_title || '').trim();
    const tit = esc(t0 && /\s/.test(t0) ? t0 : ctx.titulo); // títulos tipo "vtr_rodoviaria" não servem de descrição
    const img = m && m.w ? `<img src="${m.url}" alt="${tit}" width="${m.w}" height="${m.h}" loading="lazy" decoding="async">` : '';
    html = html.replace(`@@IMG${id}@@`, img ? `<figure>${linkImg[id] ? `<a href="${esc(linkImg[id])}">${img}</a>` : img}</figure>` : '');
  }
  // vídeos
  const videos = [...html.matchAll(/\[video([^\]]*)\]\s*\[\/video\]/g)];
  for (const v of videos) {
    const at = (k) => (new RegExp(`\\b${k}="([^"]+)"`).exec(v[1]) || [])[1];
    const mp4 = await midia(relUploads(at('mp4') || ''));
    const poster = await midia(relUploads(at('poster') || ''));
    ctx.videos += mp4 ? 1 : 0;
    html = html.replace(v[0], mp4 ? `\n\n@@VIDEO:${mp4.url}|${poster?.url || ''}@@\n\n` : '');
  }
  // seções de abas/sanfonas viram subtítulos
  html = html.replace(/\[vc_tta_section[^\]]*\btitle="([^"]+)"[^\]]*\]/g, (_, t) => `\n\n<h3>${t}</h3>\n\n`);
  // qualquer outro shortcode: some (o conteúdo de dentro fica)
  html = html.replace(/\[\/?(vc_[a-z_]+|kleo_[a-z_]+|rev_slider|wp1s|prettyfilelist|audio)\b[^\]]*\]/g, '\n\n');
  return html;
}

/** Versão simples do "wpautop": linhas em branco viram parágrafos e quebras simples viram <br>. */
function autop(html) {
  const bloco = /^\s*<(h[1-6]|p|ul|ol|li|table|thead|tbody|tr|td|th|blockquote|figure|div|hr|dl|center)\b/i;
  return html.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean)
    .map((t) => (t.startsWith('@@VIDEO:') || bloco.test(t) ? t : `<p>${t.replace(/\n/g, '<br>\n')}</p>`)).join('\n');
}

async function converter(p, ctx, mapaPaginas) {
  let html = await expandirShortcodes(p.post_content || '', ctx);
  html = autop(html);
  // o primeiro título igual ao nome da página é redundante (a página já mostra o título)
  let limpo = await limpar(parse(html).children, mapaPaginas, ctx);
  const normal = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim().toLowerCase();
  limpo = limpo.replace(/^\s*<h2>(.*?)<\/h2>/, (t, dentro) => (normal(dentro) === ctx.titulo.toLowerCase() ? '' : t));
  // vídeos: o marcador passou pelo limpador como texto; agora vira o elemento <video>
  limpo = limpo.replace(/(?:<p>)?@@VIDEO:([^|@]+)\|([^@]*)@@(?:<\/p>)?/g, (_, src, poster) =>
    `<figure><video controls preload="none" src="${esc(src)}"${poster ? ` poster="${esc(poster)}"` : ''}></video></figure>`);
  return limpo.replace(/(<p>\s*<\/p>|<p><br><\/p>)/g, '').trim();
}

const resumo = (html) => decodificar((html.replace(/<(h2|h3|table)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, '').trim() ? html.replace(/<(h2|h3|table)[\s\S]*?<\/\1>/g, ' ') : html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  .replace(/^POL[ÍI]CIA MILITAR DO ESTADO DE S[ÃA]O PAULO\s+COMANDO DE POLICIAMENTO RODOVI[ÁA]RIO\s*/i, '').slice(0, 180);

// ---------- 5. montar ----------
const mapaPaginas = new Map(Object.entries(JA_EXISTEM));
for (const d of PAGINAS) mapaPaginas.set(d.antigo, `/${d.secao}/${d.slug}/`);

const paginas = [];
for (const d of PAGINAS) {
  const p = porSlug.get(d.antigo);
  if (!p) { console.warn(`!! página não encontrada no backup: ${d.antigo}`); continue; }
  const titulo = decodificar(p.post_title).trim();
  const ctx = { titulo, capa: null, videos: 0 };
  let html = await converter(p, ctx, mapaPaginas);
  paginas.push({
    secao: d.secao, grupo: d.grupo, slug: d.slug, titulo, resumo: resumo(html),
    capa: ctx.capa && ctx.capa.w ? ctx.capa : null, atualizadoEm: (p.post_modified || p.post_date).slice(0, 10), html,
  });
}

await writeFile(SAIDA_JSON, JSON.stringify({ geradoEm: new Date().toISOString().slice(0, 10), paginas }, null, 1));
const usados = [...midiaPronta.values()].filter(Boolean);
console.log(`${paginas.length} páginas → ${SAIDA_JSON}`);
console.log(`${usados.length} arquivos de mídia → ${PASTA_MIDIA}`);
const faltando = [...midiaPronta.entries()].filter(([, v]) => !v).map(([k]) => k);
if (faltando.length) console.log('não encontrados (ignorados):', faltando.join(', '));
