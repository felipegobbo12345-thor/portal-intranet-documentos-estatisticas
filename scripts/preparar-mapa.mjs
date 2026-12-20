// Prepara os arquivos públicos do mapa do CPRv. Rode: npm run mapa
//
// Origem: fontes-mapa/dados (pacote "Mapa CPRv - pacote para outro site", NÃO editar à mão;
//         quando vier pacote novo, basta substituir a pasta e rodar este script de novo).
// Destino: public/mapa/dados (o que o site publica) e public/vendor (bibliotecas do mapa).
//
// O que muda em relação ao pacote:
//  - unidades: sai a "situacao" (escala de funcionamento das bases), que não deve ser pública;
//  - eixos das rodovias: coordenadas arredondadas a 6 casas (~10 cm) e JSON compacto (arquivo menor);
//  - a planilha malha_cprv.csv não é publicada (o mapa usa malha-viaria.json).
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';

const ORIGEM = 'fontes-mapa/dados';
const DESTINO = 'public/mapa/dados';
const VENDOR = 'public/vendor';
await mkdir(DESTINO, { recursive: true });
await mkdir(`${VENDOR}/leaflet/images`, { recursive: true });

const ler = async (arq) => JSON.parse(await readFile(`${ORIGEM}/${arq}`, 'utf8'));
const gravar = async (arq, obj) => {
  await writeFile(`${DESTINO}/${arq}`, JSON.stringify(obj));
  console.log('✓', arq);
};
const arred = (v) => (Array.isArray(v) ? v.map(arred) : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);

// unidades: só o necessário para o público (sem escala/situação)
const unidades = await ler('unidades_cprv.json');
const campos = ['bprv', 'unidade', 'cia', 'pel', 'bop', 'rodovia', 'denominacao', 'km', 'municipio', 'endereco', 'lat', 'lon', 'telefone'];
const limpar = (u) => Object.fromEntries(campos.filter((k) => u[k] != null && u[k] !== '').map((k) => [k, u[k]]));
await gravar('unidades_cprv.json', {
  batalhoes: unidades.batalhoes.map(limpar),
  companhias: unidades.companhias.map(limpar),
  bases: unidades.bases.map(limpar),
});

// eixos: mesmo conteúdo, coordenadas arredondadas
const eixos = await ler('eixos_calibrados.geojson');
for (const f of eixos.features) f.geometry.coordinates = arred(f.geometry.coordinates);
await gravar('eixos_calibrados.geojson', eixos);

// concessionárias: pacote "Concessionárias - dados do mapa" (fontes-mapa/concessionarias/).
// Usa "Trechos concedidos (planilha).csv" (138 trechos: rodovia, km inicial/final, concessionária, lote).
// O que não está nesta lista é do DER (conforme o LEIA-ME do pacote).
// Telefones: fontes-mapa/concessionarias/telefones.json, no formato { "NOME NA PLANILHA": "0800 ..." }
// (o pacote não traz telefones; números pesquisados nos sites oficiais e aprovados pelo CPRv em 11/11/2026,
//  fontes em telefones-PARA-VALIDAR.md).
{
  const csv = (await readFile('fontes-mapa/concessionarias/Trechos concedidos (planilha).csv', 'utf8')).replace(/^﻿/, '');
  const telefones = JSON.parse(await readFile('fontes-mapa/concessionarias/telefones.json', 'utf8'));
  const [cab, ...linhas] = csv.split(/\r?\n/).filter((l) => l.trim());
  const col = cab.split(';');
  const i = (nome) => { const k = col.indexOf(nome); if (k < 0) throw new Error(`coluna "${nome}" não encontrada`); return k; };
  const num = (s) => Number(String(s).replace(',', '.'));
  const trechos = linhas.map((l) => {
    const c = l.split(';');
    const nome = c[i('Concessionária')].trim();
    const t = {
      rodovia: c[i('Rodovia')].trim(),
      kmInicial: num(c[i('Km inicial')]),
      kmFinal: num(c[i('Km final')]),
      concessionaria: nome,
      lote: c[i('Lote')].trim(),
    };
    // valor pode ser só o telefone ou { nome, telefone } (ex.: RENOVIAS -> Rota Mogiana, que assumiu em 01/11/2026)
    const tel = telefones[nome];
    if (typeof tel === 'string') t.telefone = tel;
    else if (tel) { t.telefone = tel.telefone; if (tel.nome) t.concessionaria = tel.nome; if (tel.lote) t.lote = tel.lote; }
    return t;
  });
  if (trechos.some((t) => !t.rodovia || Number.isNaN(t.kmInicial) || Number.isNaN(t.kmFinal))) throw new Error('trecho de concessão inválido');
  await writeFile(`${DESTINO}/concessionarias.json`, JSON.stringify(trechos));
  console.log('✓ concessionarias.json', trechos.length, 'trechos,', Object.keys(telefones).length, 'telefones');
}

for (const arq of ['territorios_batalhao.geojson', 'corredor_rodoanel.geojson', 'malha-viaria.json']) await gravar(arq, await ler(arq));
for (const arq of ['icone-base-operacional.png', 'icone-sede-batalhao.png', 'icone-sede-companhia.png']) {
  await copyFile(`${ORIGEM}/${arq}`, `${DESTINO}/${arq}`);
  console.log('✓', arq);
}

// bibliotecas (servidas pelo próprio site, nada de CDN)
await copyFile('node_modules/leaflet/dist/leaflet.js', `${VENDOR}/leaflet/leaflet.js`);
await copyFile('node_modules/leaflet/dist/leaflet.css', `${VENDOR}/leaflet/leaflet.css`);
for (const img of ['layers.png', 'layers-2x.png', 'marker-icon.png', 'marker-icon-2x.png', 'marker-shadow.png'])
  await copyFile(`node_modules/leaflet/dist/images/${img}`, `${VENDOR}/leaflet/images/${img}`);
await copyFile('node_modules/protomaps-leaflet/dist/protomaps-leaflet.js', `${VENDOR}/protomaps-leaflet.js`);
console.log('✓ vendor (leaflet 1.9.4, protomaps-leaflet)');

// jsPDF (gera o PDF das Estatísticas no próprio navegador; servido pelo site, nada de CDN)
await copyFile('node_modules/jspdf/dist/jspdf.umd.min.js', `${VENDOR}/jspdf.umd.min.js`);
console.log('✓ vendor (jspdf 4.2.1)');
