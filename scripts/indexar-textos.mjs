// Busca por palavra-chave DENTRO dos documentos do acervo (boletins, normas, legislação, trabalhos...).
// Uso: npm run acervo:busca   (rode depois de "npm run acervo")
//
// 1. Extrai o texto de cada PDF com o pdftotext (uma vez só; fica guardado em .cache/textos/).
// 2. Monta um índice de palavras -> documentos, dividido em pedaços pelas 2 primeiras letras,
//    em public/acervo/busca/. O navegador só baixa o pedaço da palavra procurada.
// Tudo estático: nenhum código roda no servidor.
import { readFile, writeFile, mkdir, stat, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const SAIDA = 'public/acervo/busca';
const CACHE = '.cache/textos';
const PDFTOTEXT = process.env.PDFTOTEXT
  || ['C:/Program Files/Git/ucrt64/bin/pdftotext.exe', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe', '/usr/bin/pdftotext'].find((p) => existsSync(p))
  || 'pdftotext';

const rotuloTipo = {
  'notas-de-instrucao': 'NI', 'normas-de-servico': 'NS', 'notas-de-servico': 'Nota de Serviço', 'ordens-de-servico': 'OSv',
  'processos-operacionais': 'Processo Operacional', resolucoes: 'Resolução', deliberacoes: 'Deliberação', portarias: 'Portaria',
  leis: 'Lei', decretos: 'Decreto', manuais: 'Manual',
};

// ---------- lista de documentos ----------
const docs = JSON.parse(await readFile('src/data/acervo/documentos.json', 'utf8'));
const bol = JSON.parse(await readFile('public/acervo/boletins.json', 'utf8'));
const lista = [];
for (const d of docs) {
  if (d.grupo === 'manuais' || d.grupo === 'outros') continue; // "Manuais e outros documentos" retirados do site (15/12/2026)
  const sig = rotuloTipo[d.tipo] ?? '';
  const n = d.numero ? `nº ${d.numero.replace(/^0+(?=\d)/, '')}${d.ano ? '/' + d.ano : ''}` : '';
  const ident = [sig, n].filter(Boolean).join(' ');
  const titulo = [ident, d.titulo].filter(Boolean).join(' – ') + (d.autor ? ` (${d.autor})` : '');
  lista.push({ grupo: d.grupo, tipo: d.tipo, orgao: d.orgao, ano: d.ano, titulo, url: d.url, extra: [d.autor, d.curso].filter(Boolean).join(' ') });
}
for (const [ano, itens] of Object.entries(bol.anos)) {
  for (const [num, data, url, , extra] of itens) {
    const titulo = `Boletim Interno nº ${num.replace(/^0+(?=\d)/, '')}/${ano}${data ? ` de ${data}` : ''}${extra ? ` – ${extra}` : ''}`;
    lista.push({ grupo: 'boletins', tipo: '', orgao: 'CPRv', ano, titulo, url, extra: '' });
  }
}

// ---------- extração do texto (com cache) ----------
const extrair = (pdf, txt) => new Promise((ok) => {
  execFile(PDFTOTEXT, ['-q', '-enc', 'UTF-8', pdf, txt], { timeout: 120000 }, () => ok());
});
async function texto(doc) {
  const pdf = `public${doc.url}`;
  const txt = `${CACHE}${doc.url.replace(/\.pdf$/i, '.txt')}`;
  try {
    const sp = await stat(pdf);
    if (!existsSync(txt) || (await stat(txt)).mtimeMs < sp.mtimeMs) {
      await mkdir(path.dirname(txt), { recursive: true });
      await extrair(pdf, txt);
      if (!existsSync(txt)) await writeFile(txt, '');
    }
    return await readFile(txt, 'utf8');
  } catch { return ''; }
}

// ---------- palavras ----------
const PARADAS = new Set(('que para com por uma dos das nos nas aos pelo pela pelos pelas sua seu suas seus ser sao foi este esta esse essa '
  + 'isso como mais nao sem sob sobre entre ate apos quando onde qual quais tem ter ele ela eles elas lhe the and dia mes ano').split(' '));
const normalizar = (s) => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
function palavras(s) {
  const set = new Set();
  for (const p of normalizar(s).split(/[^a-z0-9]+/)) {
    if (p.length < 3 || p.length > 25 || PARADAS.has(p)) continue;
    if (!/^[a-z]+$/.test(p) && !/^\d+$/.test(p)) continue; // descarta lixo de OCR tipo "a1b2"
    set.add(p);
  }
  return set;
}

// ---------- índice ----------
const indice = new Map(); // palavra -> [ids]
let comTexto = 0, feitos = 0;
const temTexto = new Uint8Array(lista.length);
const PARALELO = Math.max(2, Math.min(8, os.cpus().length));
let prox = 0;
const inicio = Date.now();
async function trabalhador() {
  while (prox < lista.length) {
    const id = prox++;
    const d = lista[id];
    const t = await texto(d);
    if (t.replace(/\s/g, '').length > 50) { temTexto[id] = 1; comTexto++; }
    for (const p of palavras(`${d.titulo} ${d.extra} ${d.orgao} ${t}`)) {
      let l = indice.get(p);
      if (!l) indice.set(p, (l = []));
      l.push(id);
    }
    if (++feitos % 500 === 0) console.log(`  ${feitos}/${lista.length} (${Math.round((Date.now() - inicio) / 1000)} s)`);
  }
}
console.log(`Extraindo texto de ${lista.length} PDFs com ${PARALELO} processos (${PDFTOTEXT})...`);
await Promise.all(Array.from({ length: PARALELO }, trabalhador));

// pedaços pelas 2 primeiras letras (arquivo "p-xx.json"; poucos arquivos maiores: pendrive e cópia ficam muito mais rápidos); ids em ordem crescente, codificados como diferenças em base 36
const pedacos = new Map();
for (const [p, ids] of indice) {
  ids.sort((a, b) => a - b);
  let ant = 0;
  const cod = ids.map((i) => { const v = (i - ant).toString(36); ant = i; return v; }).join('.');
  const chave = p.slice(0, 2);
  if (!pedacos.has(chave)) pedacos.set(chave, {});
  pedacos.get(chave)[p] = cod;
}
await rm(SAIDA, { recursive: true, force: true });
await mkdir(`${SAIDA}/i`, { recursive: true });
for (const [chave, obj] of pedacos) await writeFile(`${SAIDA}/i/p-${chave}.json`, JSON.stringify(obj));
// lista de documentos: [grupo, tipo, orgao, ano, titulo, url, temTexto]
await writeFile(`${SAIDA}/docs.json`, JSON.stringify({ v: Date.now(), docs: lista.map((d, i) => [d.grupo, d.tipo, d.orgao, d.ano, d.titulo, d.url, temTexto[i]]) }));
console.log(`Busca: ${lista.length} documentos (${comTexto} com texto pesquisável), ${indice.size} palavras em ${pedacos.size} arquivos.`);
