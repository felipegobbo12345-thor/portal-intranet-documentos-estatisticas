// Monta a pasta pronta para copiar para o servidor da intranet (\\dados.intranet...\site$ = /unidades/cprv/).
// Uso:  npm run pacote:intranet                      -> endereço /unidades/cprv
//       npm run pacote:intranet -- --base /unidades/cprv/novo   -> pasta de TESTE (antes de trocar o site)
// Resultado: pacote-intranet/  (site + api/ + privado/, SEM o acervo e SEM config.php)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, relative, sep } from 'node:path';
import { normalizarBase } from './integracao-intranet.mjs';

const RAIZ = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const arg = (nome, padrao) => { const i = process.argv.indexOf(nome); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao; };
const BASE = normalizarBase(arg('--base', '/unidades/cprv'));
if (!/^\/[a-z0-9\/_-]+$/i.test(BASE)) { console.error(`Endereço base inválido: ${BASE} (use algo como /unidades/cprv/novo; no Git Bash o caminho pode ser trocado, rode pelo PowerShell)`); process.exit(1); }
const SAIDA = join(RAIZ, arg('--saida', 'pacote-intranet'));
const DIST = join(RAIZ, 'dist');

// Só estes tipos de arquivo podem ir para o servidor (qualquer outro pode ser baixado por qualquer pessoa da rede).
const PERMITIDOS = new Set(['.html', '.php', '.css', '.js', '.json', '.geojson', '.pmtiles', '.webp', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.woff2', '.woff', '.txt', '.pdf']);

console.log(`\n1/4  Build do site com endereço base ${BASE} ...`);
const b = spawnSync('npx astro build', { cwd: RAIZ, stdio: 'inherit', shell: true, env: { ...process.env, CPRV_BASE: BASE } });
if (b.status !== 0) { console.error('Build falhou.'); process.exit(1); }

console.log(`2/4  Montando ${relative(RAIZ, SAIDA)}/ ...`);
await rm(SAIDA, { recursive: true, force: true });
await mkdir(SAIDA, { recursive: true });
await cp(DIST, SAIDA, { recursive: true, filter: (o) => relative(DIST, o).split(sep)[0] !== 'acervo' });
await cp(join(RAIZ, 'intranet', 'api'), join(SAIDA, 'api'), { recursive: true });
await mkdir(join(SAIDA, 'privado'));
for (const f of await readdir(join(RAIZ, 'intranet', 'privado'))) {
  if (f === 'config.php' || !f.endsWith('.php')) continue; // a configuração com a senha fica só no servidor
  await cp(join(RAIZ, 'intranet', 'privado', f), join(SAIDA, 'privado', f));
}

console.log('3/4  Números das estatísticas (protegidos dentro de um arquivo .php) ...');
const fonte = join(RAIZ, 'servidor-estatisticas', 'dados', 'estatisticas.json');
const dados = JSON.parse(await readFile(fonte, 'utf8'));
await writeFile(join(SAIDA, 'privado', 'estatisticas.json.php'),
  '<?php http_response_code(404); exit; ?>\n' + JSON.stringify(dados, null, 1) + '\n');

// Boletins Internos Reservados (CONFIDENCIAL): pasta boletins-reservados/AAAA/*.pdf deste computador (fora do Git e do public/).
// Cada PDF vira privado/reservados/<código>.pdf.php: aberto direto pelo navegador responde 404 (o PHP para no
// __halt_compiler e não lê o resto). Só sai pela API, com login e autorização (intranet/privado/reservados.php).
const CAB_PDF = '<?php http_response_code(404); exit; __halt_compiler();\n';
const CAB_LISTA = '<?php http_response_code(404); exit; ?>\n';
const MESES = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
const resOrigem = join(RAIZ, 'boletins-reservados');
const resDestino = join(SAIDA, 'privado', 'reservados');
await mkdir(resDestino, { recursive: true });
const resAnos = {}; let resN = 0; const resTextos = [];
if (existsSync(resOrigem)) {
  for (const pasta of (await readdir(resOrigem, { withFileTypes: true })).filter((e) => e.isDirectory())) {
    const ano = (pasta.name.match(/(19|20)\d{2}/) || [])[0];
    if (!ano) { console.warn(`   (ignorada: pasta "${pasta.name}" sem ano no nome)`); continue; }
    for (const f of (await readdir(join(resOrigem, pasta.name))).sort()) {
      if (!/\.pdf$/i.test(f)) continue;
      const bytes = await readFile(join(resOrigem, pasta.name, f));
      // leitores de PDF aceitam a assinatura em qualquer ponto do 1º KB (os do Siabin têm 19 bytes antes dela)
      if (!bytes.subarray(0, 1024).toString('latin1').includes('%PDF-')) { console.warn(`   (ignorado: "${f}" não é PDF)`); continue; }
      const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
      if (existsSync(join(resDestino, id + '.pdf.php'))) continue; // mesmo arquivo repetido
      // nome padronizado por preparar-reservados.mjs: NNN-AAAA[ - complemento].pdf
      const pad = f.match(/^(\d{3})-\d{4}(?: - (.+))?\.pdf$/i);
      const m = pad ? null : f.match(/(\d{1,3})(?:[-/]\d{2,4})?\s+de\s+(\d{1,2})\s*([A-Z]{3})[A-Z]?\s*\d{2,4}/i);
      const num = pad ? pad[1] : m ? m[1].padStart(3, '0') : ((f.match(/\d{1,3}/) || ['?'])[0]).padStart(3, '0');
      const mes = m ? MESES[m[3].toUpperCase()] : null;
      const data = m && mes ? `${m[2].padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}` : '';
      const extra = pad ? (pad[2] || '') : /anexo/i.test(f) ? 'Anexo' : '';
      await writeFile(join(resDestino, id + '.pdf.php'), Buffer.concat([Buffer.from(CAB_PDF, 'latin1'), bytes]));
      resTextos.push([id, join(resOrigem, pasta.name, f)]);
      (resAnos[ano] ||= []).push([num, data, id, Math.round(bytes.length / 1024), extra]);
      resN++;
    }
  }
}
// Busca por palavra DENTRO dos reservados: texto de cada PDF (pdftotext, com cache local em .cache/textos-reservados/)
// vira uma linha "código<TAB> palavra1 palavra2 ..." em privado/reservados/textos.txt.php (protegido como a lista).
// Quem pesquisa é o servidor (privado/reservados.php), só para quem tem acesso; o texto nunca vai inteiro ao navegador.
{
  const PDFTOTEXT = process.env.PDFTOTEXT
    || ['C:/Program Files/Git/ucrt64/bin/pdftotext.exe', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe', '/usr/bin/pdftotext'].find((x) => existsSync(x)) || 'pdftotext';
  const PARADAS = new Set(('que para com por uma dos das nos nas aos pelo pela pelos pelas sua seu suas seus ser sao foi este esta esse essa '
    + 'isso como mais nao sem sob sobre entre ate apos quando onde qual quais tem ter ele ela eles elas lhe the and dia mes ano').split(' '));
  const cache = join(RAIZ, '.cache', 'textos-reservados');
  await mkdir(cache, { recursive: true });
  const { execFile } = await import('node:child_process');
  const linhas = new Array(resTextos.length);
  let prox = 0, comTexto = 0;
  const trabalhar = async () => {
    while (prox < resTextos.length) {
      const i = prox++; const [id, pdf] = resTextos[i];
      const txt = join(cache, id + '.txt');
      if (!existsSync(txt)) {
        await new Promise((ok) => execFile(PDFTOTEXT, ['-q', '-enc', 'UTF-8', pdf, txt], { timeout: 120000 }, () => ok()));
        if (!existsSync(txt)) await writeFile(txt, '');
      }
      const palavras = new Set();
      for (const w of (await readFile(txt, 'utf8')).normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().split(/[^a-z0-9]+/)) {
        if (w.length >= 3 && w.length <= 25 && !PARADAS.has(w)) palavras.add(w);
      }
      if (palavras.size > 5) comTexto++;
      linhas[i] = id + '\t ' + [...palavras].join(' ') + ' ';
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabalhar));
  await writeFile(join(resDestino, 'textos.txt.php'), CAB_LISTA + linhas.join('\n') + '\n');
  console.log(`     Reservados com texto pesquisável: ${comTexto} de ${resTextos.length}`);
}
for (const l of Object.values(resAnos)) l.sort((a, b) => a[0].localeCompare(b[0]) || a[4].localeCompare(b[4]));
await writeFile(join(resDestino, 'lista.json.php'), CAB_LISTA + JSON.stringify({ anos: resAnos }) + '\n');
console.log(`     Boletins Internos Reservados: ${resN} (protegidos em privado/reservados/)`);

console.log('4/4  Conferindo o pacote ...');
let n = 0, bytes = 0; const problemas = [];
const varrer = async (d) => {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name), rel = relative(SAIDA, p).split(sep).join('/');
    if (e.isDirectory()) { await varrer(p); continue; }
    n++; bytes += (await stat(p)).size;
    if (e.name.startsWith('.')) problemas.push(`arquivo oculto: ${rel}`);
    else if (!PERMITIDOS.has(extname(e.name).toLowerCase())) problemas.push(`tipo não permitido: ${rel}`);
    if (/estatisticas.*\.json$/i.test(e.name)) problemas.push(`números das estatísticas expostos: ${rel}`);
    if (rel === 'privado/config.php') problemas.push('config.php não pode ir no pacote');
    if (rel.startsWith('privado/') && !rel.endsWith('.php')) problemas.push(`arquivo exposto em privado/: ${rel}`);
    if (/\.pdf$/i.test(e.name) && !rel.startsWith('acervo/') && !rel.startsWith('img/')) problemas.push(`PDF solto (seria baixável sem login): ${rel}`);
    if (rel.startsWith('privado/reservados/') && rel.endsWith('.pdf.php')) {
      const ini = (await readFile(p)).subarray(0, CAB_PDF.length).toString('latin1');
      if (ini !== CAB_PDF) problemas.push(`reservado sem proteção: ${rel}`);
    }
  }
};
await varrer(SAIDA);
for (const p of ['estatisticas/index.php', 'admin/usuarios/index.php', 'documentos/secretaria/reservados/index.php', 'api/index.php', 'privado/nucleo.php', 'privado/guarda.php', 'privado/reservados.php', 'privado/reservados/lista.json.php']) {
  if (!existsSync(join(SAIDA, p))) problemas.push(`faltando: ${p}`);
}
if (existsSync(join(SAIDA, 'estatisticas', 'index.html'))) problemas.push('estatisticas/index.html ficou sem proteção');
if (existsSync(join(SAIDA, 'documentos', 'secretaria', 'reservados', 'index.html'))) problemas.push('página dos BI Reservados ficou sem proteção');
if (problemas.length) { console.error('\nPROBLEMAS NO PACOTE:\n - ' + problemas.join('\n - ')); process.exit(1); }

const acervo = join(RAIZ, 'public', 'acervo');
console.log(`\nPronto: ${n} arquivos, ${(bytes / 1048576).toFixed(1)} MB em ${relative(RAIZ, SAIDA)}/  (endereço ${BASE}/)`);
console.log(`O acervo (public/acervo${existsSync(acervo) ? '' : ' — não encontrado aqui'}) não entra no pacote: copie a pasta "acervo" para o servidor separadamente, só na 1ª vez e quando entrar documento novo.`);
console.log('No servidor, privado/config.php é criado uma única vez a partir de privado/config.exemplo.php (veja intranet/LEIA-ME.md).\n');
