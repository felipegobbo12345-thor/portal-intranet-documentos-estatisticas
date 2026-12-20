// Gera os DADOS FICTÍCIOS da versão pública (portfólio) do projeto.
//
// A versão em produção roda na intranet e usa dados internos. Nada disso vem para
// o repositório público: estatísticas, mapa operacional (bases, telefones, malha),
// acervo de documentos, fotos e brasões foram trocados por dados gerados aqui.
//
// Uso: node scripts/gerar-dados-demo.mjs
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// ---------- números "aleatórios" mas sempre iguais (semente fixa) ----------
let semente = 20261220;
const rnd = () => ((semente = (semente * 1103515245 + 12345) % 2147483648) / 2147483648);
const entre = (a, b) => Math.round(a + rnd() * (b - a));

const escrever = async (arq, obj) => {
  await mkdir(path.dirname(arq), { recursive: true });
  await writeFile(arq, JSON.stringify(obj, null, 1) + '\n', 'utf8');
  console.log('gerado', arq);
};

// ===================== 1. Estatísticas =====================
const INDICADORES = [
  ['armas', 'Apreensões de armas', 'armas de fogo', 'apreensao', [10, 60]],
  ['cigarros', 'Apreensões de cigarros', 'maços', 'apreensao', [1000, 90000]],
  ['drogas', 'Apreensões de drogas', 'kg', 'apreensao', [50, 3000]],
  ['art306', 'Embriaguez ao volante (art. 306 do CTB)', 'ocorrências', 'ocorrencia', [40, 400]],
  ['presos', 'Pessoas presas', 'pessoas', 'pessoa', [100, 900]],
  ['procurados', 'Procurados capturados', 'pessoas', 'pessoa', [20, 300]],
  ['roubo-cargas', 'Cargas roubadas recuperadas', 'cargas', 'recuperacao', [2, 40]],
  ['veiculos', 'Veículos recuperados', 'veículos', 'recuperacao', [30, 400]],
  ['outros', 'Outras apreensões', 'itens', 'apreensao', [5, 200]],
];
const ANOS = ['2023', '2024', '2025'];
const estatisticas = {
  _fonte: 'DADOS FICTÍCIOS gerados por scripts/gerar-dados-demo.mjs (versão pública de demonstração).',
  atualizadoEm: '31/12/2025',
  anos: ANOS,
  unidades: [1, 2, 3, 4, 5, 6].map((n) => ({ id: n, sigla: `${n}º BPRv`, nome: `${n}º Batalhão (exemplo)` })),
  indicadores: INDICADORES.map(([id, titulo, unidade, tipo, [a, b]]) => ({
    id, titulo, unidade, tipo,
    valores: Object.fromEntries(ANOS.map((ano) => {
      const bprv = [1, 2, 3, 4, 5, 6].map(() => entre(a / 6, b / 6));
      return [ano, { bprv, cprv: bprv.reduce((s, v) => s + v, 0) }];
    })),
  })),
};
// mantém o mesmo formato de "unidades" do arquivo original, se for diferente
try {
  const orig = JSON.parse(await readFile('src/data/estatisticas.json', 'utf8'));
  if (orig.unidades) estatisticas.unidades = orig.unidades;
} catch { /* primeira geração */ }
await escrever('src/data/estatisticas.json', estatisticas);
await escrever('servidor-estatisticas/dados/estatisticas.json', estatisticas);

// ===================== 2. Mapa (região e rodovias inventadas) =====================
// 6 batalhões em uma grade 3 x 2; uma rodovia fictícia "SP-9xx" cruzando cada um.
const LON0 = -49.4, LAT0 = -23.2, LARG = 0.8, ALT = 0.7;
const ret = (x, y) => {
  const lo = LON0 + x * LARG, la = LAT0 + y * ALT;
  return [[[lo, la], [lo + LARG, la], [lo + LARG, la + ALT], [lo, la + ALT], [lo, la]]];
};
const R_TERRA = 6371008.8;
const dist = (p, q) => {
  const r = Math.PI / 180, dLa = (q[1] - p[1]) * r, dLo = (q[0] - p[0]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(p[1] * r) * Math.cos(q[1] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R_TERRA * Math.asin(Math.sqrt(h));
};
const MUNICIPIOS = ['Vila Aurora', 'Campo Verde', 'Serra Azul', 'Rio Claro do Sul', 'Monte Alegre', 'Boa Vista', 'Lagoa Seca', 'Santa Luz', 'Pedra Branca', 'Nova Esperança', 'Porto Real', 'Bela Vista'];
const tel = () => `(11) 0000-${String(entre(1000, 9999))}`;

const territorios = { type: 'FeatureCollection', features: [] };
const eixos = { type: 'FeatureCollection', features: [] };
const malha = {};
const unidades = { batalhoes: [], companhias: [], bases: [] };
const concessionarias = [];

unidades.batalhoes.push({ bprv: null, unidade: 'Sede (exemplo)', municipio: 'Vila Aurora', endereco: 'Avenida Exemplo, 1000', lat: LAT0 + ALT, lon: LON0 + LARG * 1.5, telefone: tel() });

for (let n = 1; n <= 6; n++) {
  const x = (n - 1) % 3, y = Math.floor((n - 1) / 3);
  territorios.features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: ret(x, y) }, properties: { tipo: 'batalhao', bprv: n } });

  const codigo = String(900 + n);
  const ini = [LON0 + x * LARG + 0.05, LAT0 + y * ALT + 0.1];
  const fim = [LON0 + (x + 1) * LARG - 0.05, LAT0 + (y + 1) * ALT - 0.1];
  const meio = [(ini[0] + fim[0]) / 2 + 0.05, (ini[1] + fim[1]) / 2 - 0.05];
  const kmFim = Math.round((dist(ini, meio) + dist(meio, fim)) / 1000);
  const m1 = MUNICIPIOS[(n * 2) % MUNICIPIOS.length], m2 = MUNICIPIOS[(n * 2 + 1) % MUNICIPIOS.length];
  const nomeRod = `Rodovia Exemplo ${n}`;
  eixos.features.push({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [ini, meio, fim] },
    properties: { rodovia: `SP-${codigo}`, nome: nomeRod, municipio: m1, km_ini: 0, km_fim: kmFim, origem_tracado: 'ficticio', marcos: [[0, 0], [kmFim, dist(ini, meio) + dist(meio, fim)]] },
  });

  const metade = Math.round(kmFim / 2);
  malha[`${n}º BPRv`] = {
    '1ª Cia': { '1º Pel': [{ prefixo: 'SP', codigo, nome: nomeRod, kmInicial: 0, kmFinal: metade, municipio: m1 }] },
    '2ª Cia': { '1º Pel': [{ prefixo: 'SP', codigo, nome: nomeRod, kmInicial: metade + 0.001, kmFinal: kmFim, municipio: m2 }] },
  };

  const centro = [LON0 + (x + 0.5) * LARG, LAT0 + (y + 0.5) * ALT];
  unidades.batalhoes.push({ bprv: n, unidade: `${n}º BPRv`, municipio: m1, endereco: `Rua Fictícia, ${100 * n}`, lat: centro[1] + 0.2, lon: centro[0] - 0.2, telefone: tel() });
  ['1ªCia', '2ªCia'].forEach((cia, i) => {
    unidades.companhias.push({ bprv: n, cia, municipio: i ? m2 : m1, endereco: `Estrada Modelo, ${10 + i}`, lat: centro[1] - 0.2 + i * 0.1, lon: centro[0] + 0.2 - i * 0.1, telefone: tel() });
  });
  [0.25, 0.75].forEach((f, i) => {
    const km = Math.round(kmFim * f);
    const pt = f < 0.5
      ? [ini[0] + (meio[0] - ini[0]) * f * 2, ini[1] + (meio[1] - ini[1]) * f * 2]
      : [meio[0] + (fim[0] - meio[0]) * (f - 0.5) * 2, meio[1] + (fim[1] - meio[1]) * (f - 0.5) * 2];
    unidades.bases.push({ bprv: n, cia: i ? '2ªCia' : '1ªCia', pel: '1ºPel', bop: `${codigo}/${i + 1}`, rodovia: `SP-${codigo}`, denominacao: nomeRod, km: `${km},000`, municipio: i ? m2 : m1, lat: pt[1], lon: pt[0], telefone: tel() });
  });
  concessionarias.push({ rodovia: `SP-${codigo}`, kmInicial: 0, kmFinal: kmFim, concessionaria: 'CONCESSIONÁRIA EXEMPLO', lote: `L${n}`, telefone: '0800 000 0000' });
}
const corredor = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-48.0, -22.5], [-47.9, -22.5], [-47.9, -22.4], [-48.0, -22.4], [-48.0, -22.5]]] }, properties: { rodovia: 'SP-999', bprv: 6, meiaLarguraMetros: 500 } }],
};
territorios.features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-47.0, -22.0], [-46.9, -22.0], [-46.9, -21.9], [-47.0, -21.9], [-47.0, -22.0]]] }, properties: { tipo: 'sem_batalhao', municipio: 'Cidade Exemplo' } });

const M = 'public/mapa/dados/';
await escrever(M + 'territorios_batalhao.geojson', territorios);
await escrever(M + 'eixos_calibrados.geojson', eixos);
await escrever(M + 'corredor_rodoanel.geojson', corredor);
await escrever(M + 'malha-viaria.json', malha);
await escrever(M + 'unidades_cprv.json', unidades);
await escrever(M + 'concessionarias.json', concessionarias);
await escrever('fontes-mapa/dados/unidades_cprv.json', unidades);

// ===================== 3. Acervo de documentos e fotos =====================
const PDF = '/demo/documento-exemplo.pdf';
const doc = (grupo, tipo, numero, ano, titulo, extra = {}) => ({ grupo, tipo, orgao: '', numero, ano, titulo, url: PDF, kb: entre(40, 900), ...extra });
const documentos = [
  doc('academicos', '', '', '2025', 'Uso de dados abertos para planejamento de fiscalização em rodovias (exemplo)', { autor: 'Autor Fictício A', curso: 'Especialização (exemplo)' }),
  doc('academicos', '', '', '2024', 'Indicadores de desempenho em policiamento rodoviário: um estudo de caso fictício', { autor: 'Autor Fictício B', curso: 'Mestrado (exemplo)' }),
  doc('academicos', '', '', '2023', 'Tecnologia embarcada em viaturas: proposta de avaliação (exemplo)', { autor: 'Autor Fictício C', curso: 'Doutorado (exemplo)' }),
  ...['resolucoes', 'deliberacoes', 'portarias', 'leis'].flatMap((tipo, i) =>
    [2023, 2024, 2025].map((ano, j) => doc('legislacao', tipo, String(100 + i * 10 + j), String(ano), `Documento de exemplo de ${tipo} nº ${100 + i * 10 + j}`))),
  ...['notas-de-instrucao', 'normas-de-servico', 'notas-de-servico', 'ordens-de-servico'].flatMap((tipo, i) =>
    [2024, 2025].map((ano, j) => doc('normas', tipo, String(i * 2 + j + 1), String(ano), `Texto fictício de ${tipo.replace(/-/g, ' ')} (exemplo ${i * 2 + j + 1})`))),
  doc('manuais', 'manuais', '', '2024', 'Manual de exemplo do sistema'),
];
await escrever('src/data/acervo/documentos.json', documentos);

const FOTOS = ['rodovia-castelo-branco', 'rodovia-imigrantes', 'via-anchieta-serra', 'viatura-190-rodovia'];
const fotos = [
  { id: 'album-exemplo', titulo: 'Álbum de exemplo', categoria: 'fotos', ano: '2025' },
  { id: 'calendario-exemplo', titulo: 'Calendário de exemplo', categoria: 'calendarios', ano: '2024' },
].map((a) => ({
  ...a,
  fotos: FOTOS.map((f, i) => ({ g: `/img/historico/${f}.webp`, p: `/img/historico/${f}.webp`, w: 1200, h: 741, pw: 480, ph: 296, legenda: `Imagem ilustrativa ${i + 1}` })),
}));
await escrever('src/data/acervo/fotos.json', fotos);

const boletins = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(2006 + i), entre(150, 250)]));
await escrever('src/data/acervo/boletins-resumo.json', boletins);

// PDF mínimo de exemplo (uma página com texto)
{
  const texto = 'Documento de exemplo - versao publica de demonstracao';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 16 Tf 60 780 Td (${texto}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let pdf = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  await mkdir('public/demo', { recursive: true });
  await writeFile('public/demo/documento-exemplo.pdf', pdf, 'latin1');
  console.log('gerado public/demo/documento-exemplo.pdf');
}

// ===================== 4. Imagens -> placeholders =====================
// Fotos, brasões e logotipos oficiais não vão para o repositório público.
// Cada imagem vira um quadro neutro do mesmo tamanho, escrito "Imagem ilustrativa".
async function* arquivos(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* arquivos(p); else yield p;
  }
}
const quadro = (w, h, rotulo) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
  `<rect width="100%" height="100%" fill="#d9dee5"/>` +
  `<rect x="2%" y="2%" width="96%" height="96%" fill="none" stroke="#9aa5b1" stroke-width="${Math.max(1, Math.round(Math.min(w, h) / 120))}" stroke-dasharray="8 6"/>` +
  (Math.min(w, h) >= 60 ? `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="${Math.round(Math.min(w / 14, h / 5))}" fill="#52606d">${rotulo}</text>` : '') +
  `</svg>`);
const circulo = (w, h) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><circle cx="50%" cy="50%" r="${Math.min(w, h) / 2 - 1}" fill="#1f4e79" stroke="#fff" stroke-width="2"/></svg>`);

const alvos = [];
for await (const p of arquivos('public/img')) if (/\.(webp|png|jpe?g)$/i.test(p)) alvos.push(p);
for await (const p of arquivos('public/mapa/dados')) if (/\.png$/i.test(p)) alvos.push(p);
alvos.push('public/favicon.png');

for (const p of alvos) {
  const { width: w, height: h } = await sharp(await readFile(p)).metadata();
  const icone = /icone-|favicon/.test(p);
  const ehLogo = /brasao|logo/.test(p);
  const svg = icone ? circulo(w, h) : quadro(w, h, ehLogo ? 'Logotipo' : 'Imagem ilustrativa');
  let img = sharp(svg);
  img = /\.png$/i.test(p) ? img.png() : /\.jpe?g$/i.test(p) ? img.jpeg({ quality: 70 }) : img.webp({ quality: 60 });
  await writeFile(p, await img.toBuffer());
}
console.log('imagens trocadas por placeholders:', alvos.length);
