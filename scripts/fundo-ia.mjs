// Ajustes na foto de fundo (fachada + policial + 2 viaturas). Rode: node scripts/fundo-ia.mjs
//  1. emblema da fachada trocado pelo logo da PMESP
//  2. QRA do colete com "CEL PM HUGO"
//  3. chão molhado trocado por piso de bloquete seco (como a fachada real)
//  4. barras de luz: lente contínua, metade vermelha e metade azul (como a viatura real)
//  5. gradiente escurecendo a parte de baixo
import sharp from 'sharp';
const ORIGEM = 'fontes-imagens/originais/fundo-ia.webp';
const LOGO_PM = 'fontes-imagens/originais/logo-pmesp.webp';
const DESTINO = 'fontes-imagens/exportados';

const base = await sharp(ORIGEM).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const L = base.info.width, A = base.info.height;
const data = base.data;
const px = (x, y) => (y * L + x) * 3;
const raw = (ch = 3) => ({ raw: { width: L, height: A, channels: ch } });

// ---------- 1) Emblema da fachada ----------
// apaga o emblema antigo: cada linha é preenchida ligando a parede da esquerda à da direita
const E = { x0: 871, x1: 902, y0: 310, y1: 381 };
const largE = E.x1 - E.x0;
for (let y = E.y0; y <= E.y1; y++) {
  for (let x = E.x0; x <= E.x1; x++) {
    const borda = Math.max(0, Math.min(1, (x - E.x0) / 3, (E.x1 - x) / 3, (y - E.y0) / 3, (E.y1 - y) / 3));
    const d = px(x, y), e = px(E.x0 - 2, y), r = px(E.x1 + 2, y), t = (x - E.x0) / largE;
    for (let c = 0; c < 3; c++) {
      const parede = data[e + c] * (1 - t) + data[r + c] * t;
      data[d + c] = data[d + c] + (parede - data[d + c]) * borda;
    }
  }
}
const logoW = 40;
const logo = await sharp(LOGO_PM).resize({ width: logoW, kernel: 'lanczos3' })
  .modulate({ brightness: 0.86, saturation: 0.9 }).blur(0.3).png().toBuffer();
const logoMeta = await sharp(logo).metadata();

// ---------- 2) QRA ----------
const qra = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
  <rect x="242" y="562" width="62" height="14" rx="1" fill="#0d0e10"/>
  <text x="273" y="572.6" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="8.2"
        letter-spacing="0.4" fill="#e9e9e9">CEL PM HUGO</text></svg>`);

const img = await sharp(data, raw()).composite([
  { input: logo, left: Math.round(887 - logoW / 2), top: Math.round(346 - logoMeta.height / 2) },
  { input: qra, left: 0, top: 0 },
]).removeAlpha().raw().toBuffer();

// ---------- 3) Chão: bloquete seco ----------
const HORIZ = 688; // onde o pátio começa
const mascaraChao = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
  <defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1">
    <stop offset="${(HORIZ - 6) / A}" stop-color="#000"/><stop offset="${(HORIZ + 8) / A}" stop-color="#fff"/></linearGradient></defs>
  <rect width="${L}" height="${A}" fill="url(#t)"/>
  <polygon fill="#000" points="40,640 505,640 505,700 470,748 425,762 435,941 40,941"/>
  <polygon fill="#000" points="448,470 1148,470 1148,705 1112,748 1110,786 1100,792 1003,792 990,762 726,776 722,816 578,818 563,786 492,762 455,745 448,700"/>
  <polygon fill="#000" points="1222,470 1662,470 1662,796 1585,800 1500,798 1492,772 1252,772 1246,792 1232,792 1222,760"/>
</svg>`)).blur(1.4).extractChannel(0).raw().toBuffer();

const luzChao = await sharp(img, raw()).blur(32).raw().toBuffer();
const sombras = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
  <defs><filter id="s"><feGaussianBlur stdDeviation="10"/></filter><filter id="p"><feGaussianBlur stdDeviation="3"/></filter></defs>
  <ellipse cx="845" cy="790" rx="330" ry="30" fill="#000" fill-opacity="0.65" filter="url(#s)"/>
  <ellipse cx="650" cy="814" rx="80" ry="9" fill="#000" fill-opacity="0.85" filter="url(#p)"/>
  <ellipse cx="1052" cy="788" rx="62" ry="8" fill="#000" fill-opacity="0.85" filter="url(#p)"/>
  <ellipse cx="1440" cy="792" rx="235" ry="24" fill="#000" fill-opacity="0.6" filter="url(#s)"/>
  <ellipse cx="1268" cy="790" rx="34" ry="6" fill="#000" fill-opacity="0.85" filter="url(#p)"/>
  <ellipse cx="1575" cy="797" rx="42" ry="7" fill="#000" fill-opacity="0.85" filter="url(#p)"/>
  <ellipse cx="260" cy="941" rx="230" ry="40" fill="#000" fill-opacity="0.5" filter="url(#s)"/>
</svg>`)).extractChannel(3).raw().toBuffer();

let semente = 98765;
const aleatorio = () => ((semente = (semente * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const hash = (a, b) => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const YH = 520, CX = 836, KV = 9800, KU = 10.5; // perspectiva do piso
const suave = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
for (let y = HORIZ - 8; y < A; y++) {
  const d = y - YH;
  const V = KV / d, dv = KV / (d * d); // fileiras de bloquete por pixel (vertical)
  const du = KU / d;
  for (let x = 0; x < L; x++) {
    const p = y * L + x, m = mascaraChao[p] / 255;
    if (m <= 0) continue;
    const i = p * 3;
    const U = ((x - CX) * KU) / d;
    const linha = Math.floor(V);
    const Uo = U / 2 + (linha & 1 ? 0.5 : 0);
    const col = Math.floor(Uo);
    // rejunte: escurece perto das bordas de cada bloco (some com a distância para não serrilhar)
    const fv = Math.min(V - linha, 1 - (V - linha)), fu = Math.min(Uo - col, 1 - (Uo - col)) * 2;
    const lv = (1 - suave(0.04, 0.04 + dv * 1.2, fv)) * (1 - suave(0.12, 0.5, dv));
    const lu = (1 - suave(0.06, 0.06 + du * 1.2, fu)) * (1 - suave(0.12, 0.5, du));
    const rejunte = Math.max(lv, lu) * 0.42;
    const variacao = 0.9 + hash(col, linha) * 0.2; // cada bloco com um tom levemente diferente
    // luz ambiente vinda da cena (borrada: sem os reflexos de chão molhado)
    const lr = luzChao[i], lg = luzChao[i + 1], lb = luzChao[i + 2];
    const lum = 0.3 * lr + 0.59 * lg + 0.11 * lb;
    const k = (0.62 + Math.pow(lum / 255, 0.8) * 1.3) * variacao * (1 - rejunte);
    const tinta = 0.4; // quanto da cor da luz ambiente passa para o piso
    const n = Math.max(1, lum);
    const s = 1 - (sombras[p] / 255) * 0.85;
    const ruido = (aleatorio() - 0.5) * 7;
    const novo = [
      104 * k * (1 - tinta + tinta * Math.min(1.8, lr / n)),
      98 * k * (1 - tinta + tinta * Math.min(1.8, lg / n)),
      94 * k * (1 - tinta + tinta * Math.min(1.8, lb / n)),
    ];
    for (let c = 0; c < 3; c++) {
      const v = Math.max(0, Math.min(255, novo[c] * s + ruido));
      img[i + c] = img[i + c] + (v - img[i + c]) * m;
    }
  }
}

// ---------- 4) Barras de luz ----------
const defs = `<defs>
  <linearGradient id="cor" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#9a0000"/><stop offset="0.06" stop-color="#ff1414"/><stop offset="0.5" stop-color="#ff2020"/>
    <stop offset="0.5" stop-color="#2050ff"/><stop offset="0.94" stop-color="#1238ff"/><stop offset="1" stop-color="#001a9a"/>
  </linearGradient>
  <linearGradient id="brilho" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#ffb0b0" stop-opacity="0.15"/><stop offset="0.2" stop-color="#ffd0d0" stop-opacity="0.85"/>
    <stop offset="0.48" stop-color="#ffc8c8" stop-opacity="0.7"/><stop offset="0.52" stop-color="#cfe0ff" stop-opacity="0.7"/>
    <stop offset="0.8" stop-color="#d8e6ff" stop-opacity="0.85"/><stop offset="1" stop-color="#b0c8ff" stop-opacity="0.15"/>
  </linearGradient></defs>`;
const barras = [
  { x: 617, y: 475, w: 214, h: 17 }, // SUV
  { x: 1363, y: 494, w: 199, h: 14 }, // sedã
];
const lentes = await Promise.all(barras.map((b) => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${b.w}" height="${b.h}">${defs}
    <rect width="${b.w}" height="${b.h}" rx="${b.h / 2.6}" fill="url(#cor)"/>
    <rect x="2" y="${b.h * 0.22}" width="${b.w - 4}" height="${b.h * 0.42}" rx="${b.h * 0.2}" fill="url(#brilho)"/>
  </svg>`)).png().toBuffer()));
const camadaLuz = await sharp({ create: { width: L, height: A, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(barras.map((b, k) => ({ input: lentes[k], left: b.x, top: b.y }))).raw().toBuffer();
const luzRGB = Buffer.alloc(L * A * 3);
for (let p = 0; p < L * A; p++) {
  const a = camadaLuz[p * 4 + 3] / 255;
  for (let c = 0; c < 3; c++) {
    img[p * 3 + c] = img[p * 3 + c] * (1 - a) + camadaLuz[p * 4 + c] * a;
    luzRGB[p * 3 + c] = camadaLuz[p * 4 + c] * a;
  }
}
const halo1 = await sharp(luzRGB, raw()).blur(7).raw().toBuffer();
const halo2 = await sharp(luzRGB, raw()).blur(26).raw().toBuffer();

// ---------- 5) Halo das luzes + gradiente embaixo ----------
const out = Buffer.alloc(L * A * 3);
const fundo = [14, 16, 20]; // cor de fundo do site
for (let y = 0; y < A; y++) {
  const t = Math.max(0, (y / A - 0.55) / 0.45);
  const gr = t * t * (3 - 2 * t) * 0.92;
  for (let x = 0; x < L; x++) {
    const i = (y * L + x) * 3;
    for (let c = 0; c < 3; c++) {
      const v = Math.min(255, img[i + c] + halo1[i + c] * 1.1 + halo2[i + c] * 0.9);
      out[i + c] = v + (fundo[c] - v) * gr;
    }
  }
}
const final = sharp(out, raw());
await final.clone().jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(`${DESTINO}/fundo-cprv-v3.jpg`);
await final.clone().webp({ quality: 90, effort: 6 }).toFile(`${DESTINO}/fundo-cprv-v3.webp`);
console.log('✓ fundo-cprv-v3', L, A);
