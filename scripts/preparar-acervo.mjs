// Prepara o acervo do site antigo (pasta acervo-site-antigo/, fora do Git) para o site novo.
// Uso: npm run acervo
//
// Entrada: acervo-site-antigo/ (organizado: 01-boletins-internos, 02-normas..., inventario.csv)
// Saída:
//   public/acervo/docs/...        PDFs de normas, legislação, manuais e trabalhos (link físico, sem ocupar espaço)
//   public/acervo/boletins/AAAA/  Boletins Internos (link físico)
//   public/acervo/fotos/...       fotos em WebP (miniatura e ampliada), sem metadados
//   public/acervo/boletins.json   lista dos boletins (lida pela página, por ano)
//   public/img/comandantes/       fotos dos comandantes em WebP
//   src/data/acervo/documentos.json e fotos.json  (usados no build das páginas)
//
// Não inclui: estatísticas/P3, vídeos de apreensão, fotos de apreensão, arquivos .rar/.docx.
import sharp from 'sharp';
import { readFile, writeFile, mkdir, readdir, stat, link, copyFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ACERVO = 'acervo-site-antigo';
const PUB = 'public/acervo';
const DADOS = 'src/data/acervo';

if (!existsSync(ACERVO)) {
  console.log(`Pasta ${ACERVO}/ não encontrada: nada a fazer.`);
  process.exit(0);
}

// ---------- utilitários ----------
const slug = (t, max = 80) =>
  t.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'arquivo';

async function lerCsv(arq) {
  const txt = (await readFile(arq, 'utf8')).replace(/^﻿/, '');
  const linhas = txt.split(/\r?\n/).filter(Boolean);
  const campos = (l) => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ';') { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  };
  const cab = campos(linhas[0]);
  return linhas.slice(1).map((l) => Object.fromEntries(campos(l).map((v, i) => [cab[i], v])));
}

/** Link físico (mesmo disco: não duplica espaço); se não der, copia. Só refaz se o tamanho mudou.
 *  Se existir versão otimizada (OCR + compressão, "npm run acervo:otimizar") em acervo-otimizado/, usa ela. */
const OTIM = 'acervo-otimizado';
async function publicar(origem, destino) {
  const otim = OTIM + destino.slice(PUB.length);
  if (existsSync(otim)) origem = otim;
  await mkdir(path.dirname(destino), { recursive: true });
  if (existsSync(destino)) {
    const [a, b] = await Promise.all([stat(origem), stat(destino)]);
    if (a.size === b.size) return;
    await rm(destino);
  }
  try { await link(origem, destino); } catch { await copyFile(origem, destino); }
}

const usados = new Set();
function nomeUnico(pasta, base, ext) {
  let n = `${pasta}/${base}${ext}`, i = 2;
  while (usados.has(n)) n = `${pasta}/${base}-${i++}${ext}`;
  usados.add(n); return n;
}

const kb = async (f) => Math.round((await stat(f)).size / 1024);
await mkdir(DADOS, { recursive: true });

// ---------- 1. documentos (normas, legislação, manuais, trabalhos, outros) ----------
const inv = await lerCsv(`${ACERVO}/inventario.csv`);
const trabalhos = JSON.parse((await readFile(`${ACERVO}/05-trabalhos-academicos/trabalhos.json`, 'utf8')).replace(/^﻿/, ''));
const porArqTrab = new Map(trabalhos.map((t) => [t.arqNovo, t]));
const IGNORAR_OUTROS = /KL SOFT|Modelo|\.rar$|\.docx$/i;

const documentos = [];
for (const l of inv) {
  const arq = l.Arquivo.replaceAll('\\', '/');
  if (!/\.pdf$/i.test(arq)) continue;
  const g = l.Grupo;
  if (!['normas', 'legislacao', 'manuais', 'academicos', 'outros'].includes(g)) continue;
  if (g === 'outros' && IGNORAR_OUTROS.test(arq)) continue;
  const origem = `${ACERVO}/${arq}`;
  if (!existsSync(origem)) continue;
  const nomeArq = path.basename(arq, '.pdf');
  const pasta = `docs/${g}${g === 'normas' || g === 'legislacao' ? '/' + (l.Tipo || 'outros') : ''}`;
  const destRel = nomeUnico(pasta, slug(nomeArq), '.pdf');
  await publicar(origem, `${PUB}/${destRel}`);
  const d = {
    grupo: g, tipo: l.Tipo || '', orgao: l.Orgao || '', numero: l.Numero || '', ano: l.Ano || '',
    titulo: l.Titulo || nomeArq.replace(/^\d{4}(-\d+)? - /, ''), url: `/acervo/${destRel}`, kb: Number(l.TamanhoKB) || (await kb(origem)),
  };
  if (g === 'academicos') {
    const t = porArqTrab.get(path.basename(arq));
    if (t) Object.assign(d, { titulo: t.titulo, autor: `${t.posto} ${t.autor}`.trim(), curso: t.curso, ano: String(t.ano) });
  }
  if (g === 'outros') d.titulo = nomeArq.replace(/^NBI CPRv 001 150 21 /, 'NBI CPRv 001/150/21 - ');
  documentos.push(d);
}
documentos.sort((a, b) => a.grupo.localeCompare(b.grupo) || a.tipo.localeCompare(b.tipo) || (b.ano || '0').localeCompare(a.ano || '0') || (b.numero || '').localeCompare(a.numero || '', 'pt', { numeric: true }));
await writeFile(`${DADOS}/documentos.json`, JSON.stringify(documentos));
console.log(`Documentos: ${documentos.length}`);

// ---------- 2. boletins internos ----------
const anos = {};
let totalBol = 0;
const raizBol = `${ACERVO}/01-boletins-internos`;
if (existsSync(raizBol)) {
  for (const ano of (await readdir(raizBol)).sort()) {
    const dir = `${raizBol}/${ano}`;
    if (!(await stat(dir)).isDirectory()) continue;
    for (const f of (await readdir(dir)).sort()) {
      const m = f.match(/^(\d{3}[A-Z]?)-(\d{4}) - BolInt CPRv(?: de (\d{2})-(\d{2})-(\d{4}))?(?: - ([^(]+?))?(?: \(versao (\d+)\))?\.pdf$/i);
      if (!m) continue;
      const [, num, a, dd, mm, , extra, versao] = m;
      const anexo = /anexo/i.test(extra || '') ? '-anexo' : '';
      const destRel = `boletins/${a}/${num}-${a}${anexo}${versao ? '-v' + versao : ''}.pdf`;
      await publicar(`${dir}/${f}`, `${PUB}/${destRel}`);
      (anos[a] ||= []).push([num, dd ? `${dd}/${mm}/${a}` : '', `/acervo/${destRel}`, await kb(`${dir}/${f}`), [extra, versao ? `versão ${versao}` : ''].filter(Boolean).join(' · ')]);
      totalBol++;
    }
  }
}
await mkdir(PUB, { recursive: true });
await writeFile(`${PUB}/boletins.json`, JSON.stringify({ anos }));
await writeFile(`${DADOS}/boletins-resumo.json`, JSON.stringify(Object.fromEntries(Object.entries(anos).map(([a, l]) => [a, l.length]))));
console.log(`Boletins: ${totalBol} em ${Object.keys(anos).length} anos`);

// ---------- 3. fotos (calendários e fotos gerais) ----------
const FOTOS = `${ACERVO}/06-fotos`;
const EXT_IMG = /\.(jpe?g|png|gif|tif|jpe|webp)$/i;
const SEM_P3 = /apreens|apreen|droga|cocaina|maconha|muni[cç]/i; // fotos de apreensão ficam de fora (assunto do P3)
// Lista revisada à mão (foto por foto): o que não entra na galeria.
const FORA = new Set(JSON.parse(await readFile('scripts/acervo-fotos-fora.json', 'utf8')).fotos);
const MESES = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

async function webp(origem, destino, larg, alt, qualidade) {
  if (existsSync(destino)) { const m = await sharp(destino).metadata(); return { w: m.width, h: m.height }; }
  await mkdir(path.dirname(destino), { recursive: true });
  const info = await sharp(origem, { failOn: 'none' }).rotate().resize({ width: larg, height: alt, fit: 'inside', withoutEnlargement: true }).webp({ quality: qualidade }).toFile(destino);
  return { w: info.width, h: info.height };
}

const albuns = [];
async function album(id, titulo, categoria, ano, dir) {
  if (!existsSync(dir)) return;
  const arqs = (await readdir(dir)).filter((f) => EXT_IMG.test(f) && !SEM_P3.test(f)).sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
  const fotos = [];
  for (const f of arqs) {
    const base = nomeUnico(`fotos/${id}`, slug(f.replace(EXT_IMG, ''), 60), '');
    if (FORA.has(base)) { // revisada e retirada (ícone do site antigo ou foto de apreensão/números)
      for (const x of [`${PUB}/${base}.webp`, `${PUB}/${base}-p.webp`]) if (existsSync(x)) await rm(x);
      continue;
    }
    try {
      const g = await webp(`${dir}/${f}`, `${PUB}/${base}.webp`, 1600, 1600, 80);
      const t = await webp(`${dir}/${f}`, `${PUB}/${base}-p.webp`, 480, 480, 72);
      let legenda = f.replace(EXT_IMG, '').replace(/[-_]+/g, ' ').trim();
      const mc = f.match(/^(\d{2})-([A-Za-zçÇ]+)(?:-(Frente|Verso))?/);
      if (mc) legenda = `${MESES[Number(mc[1])] || mc[2]}${mc[3] ? ' (' + mc[3].toLowerCase() + ')' : ''}`;
      fotos.push({ g: `/acervo/${base}.webp`, p: `/acervo/${base}-p.webp`, w: g.w, h: g.h, pw: t.w, ph: t.h, legenda });
    } catch (e) { console.warn('  imagem ignorada:', f, e.message); }
  }
  if (fotos.length) albuns.push({ id, titulo, categoria, ano, fotos });
}

const cal = `${FOTOS}/calendarios`;
if (existsSync(cal)) {
  for (const d of (await readdir(cal)).sort()) {
    if (/^\d{4}$/.test(d) && Number(d) < 2100) await album(`calendario-${d}`, `Calendário ${d}`, 'calendarios', d, `${cal}/${d}`);
    else if (d.startsWith('publicado-em-')) { const [a, m] = d.slice(13).split('-'); await album(`calendario-${a}-${m}`, `Calendário (publicado em ${m}/${a})`, 'calendarios', a, `${cal}/${d}`); }
    else await album(`calendario-${slug(d)}`, 'Calendários (outras páginas)', 'calendarios', '', `${cal}/${d}`);
  }
}
const ger = `${FOTOS}/geral`;
if (existsSync(ger)) {
  const porAno = {};
  for (const d of (await readdir(ger)).sort()) (porAno[d.slice(0, 4)] ||= []).push(d);
  for (const [a, meses] of Object.entries(porAno)) {
    const antes = albuns.length;
    for (const m of meses) await album(`fotos-${m}`, `Fotos ${a}`, 'fotos', a, `${ger}/${m}`);
    // junta os meses do mesmo ano num álbum só
    const novos = albuns.splice(antes);
    if (novos.length) albuns.push({ id: `fotos-${a}`, titulo: `Fotos ${a}`, categoria: 'fotos', ano: a, fotos: novos.flatMap((x) => x.fotos) });
  }
}
await writeFile(`${DADOS}/fotos.json`, JSON.stringify(albuns));
console.log(`Fotos: ${albuns.reduce((s, a) => s + a.fotos.length, 0)} em ${albuns.length} álbuns`);

// ---------- 4. comandantes ----------
const CMD = `${FOTOS}/comandantes`;
if (existsSync(CMD)) {
  let n = 0;
  for (const f of await readdir(CMD)) {
    if (!EXT_IMG.test(f)) continue;
    const destino = `public/img/comandantes/${slug(f.replace(EXT_IMG, '').replace(/^Cel PM /, ''))}.webp`;
    await webp(`${CMD}/${f}`, destino, 480, 600, 84);
    n++;
  }
  console.log(`Comandantes: ${n} fotos`);
}
