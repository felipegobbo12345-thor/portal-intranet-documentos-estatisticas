// Fundo v5: ajustes sobre a foto gerada (fundo-ia-v4) antes do tratamento de realismo.
//  1. teto (acima das portas da frente), coluna do para-brisa e capô da SUV em branco
//  2. letreiros da SUV como na viatura real: "COMANDO / MIRANDA" no vidro, "CPRv-001 / RODOVIÁRIA" e brasão
//  3. policial gerado trocado pela foto real do CEL PM HUGO, com luz e cor ajustadas para o entardecer
// Rode: node scripts/fundo-v5.mjs  (depois o realismo: node scripts/realismo.mjs <saida> fundo-cprv-v5 1)
import sharp from 'sharp';
const ORIG = 'fontes-imagens/originais';
const SAIDA = 'fontes-imagens/exportados/_base-v5.png';

const { data, info } = await sharp(`${ORIG}/fundo-ia-v4.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const L = info.width, A = info.height;
const px = (x, y) => (y * L + x) * 3;
const raw = (ch = 3) => ({ raw: { width: L, height: A, channels: ch } });

// ---------- 1) Partes cinza da SUV que são brancas ----------
// Só clareia pixels cinza (pouca cor) dentro das áreas marcadas; vidro escuro, faixa amarela e farol ficam.
const areasBrancas = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
  <defs><filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs>
  <g filter="url(#f)" fill="#fff">
    <polygon points="940,578 1030,580 1100,586 1135,596 1160,612 1180,640 1195,668 1168,660 1150,632 1128,606 1090,598 1020,594 940,594"/>
    <polygon points="1165,664 1220,672 1265,684 1300,698 1312,716 1290,712 1250,700 1200,690 1170,684"/>
  </g></svg>`)).extractChannel(3).raw().toBuffer();
for (let p = 0; p < L * A; p++) {
  const k = areasBrancas[p] / 255;
  if (k <= 0) continue;
  const i = p * 3, r = data[i], g = data[i + 1], b = data[i + 2];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum < 45 || (mx - mn) / Math.max(1, mx) > 0.28) continue; // vidro escuro ou cor (amarelo/farol)
  // branco com a mesma sombra/reflexo do cinza original (leve tom frio como a pintura das portas)
  const v = 120 + lum * 0.62;
  const alvo = [v * 0.97, v * 0.985, v];
  for (let c = 0; c < 3; c++) data[i + c] = data[i + c] + (Math.min(250, alvo[c]) - data[i + c]) * k;
}

// ---------- 2) Letreiros ----------
// apaga o texto antigo do vidro (interpolação vertical do vidro acima/abaixo)
const vidro = { x0: 704, x1: 808, y0: 609, y1: 651 };
for (let x = vidro.x0; x <= vidro.x1; x++) {
  const a = px(x, vidro.y0), b = px(x, vidro.y1);
  for (let y = vidro.y0 + 1; y < vidro.y1; y++) {
    const t = (y - vidro.y0) / (vidro.y1 - vidro.y0), d = px(x, y);
    for (let c = 0; c < 3; c++) data[d + c] = data[a + c] * (1 - t) + data[b + c] * t;
  }
}
// apaga "CPRV-001" (interpolação horizontal da lataria à esquerda e à direita)
const lat = { x0: 614, x1: 768, y0: 688, y1: 727 };
for (let y = lat.y0; y <= lat.y1; y++) {
  const a = px(lat.x0, y), b = px(lat.x1, y);
  for (let x = lat.x0 + 1; x < lat.x1; x++) {
    const t = (x - lat.x0) / (lat.x1 - lat.x0), d = px(x, y);
    for (let c = 0; c < 3; c++) data[d + c] = data[a + c] * (1 - t) + data[b + c] * t;
  }
}
// textura de pintura sobre as áreas apagadas (evita aspecto "liso demais")
for (const r of [vidro, lat]) {
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
    const d = px(x, y), n = (Math.random() - 0.5) * 4;
    for (let c = 0; c < 3; c++) data[d + c] = Math.max(0, Math.min(255, data[d + c] + n));
  }
}
const sombra = 'fill="#000" fill-opacity="0.35" transform="translate(0.8,0.9)"';
const letreiro = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
  <defs><filter id="m"><feGaussianBlur stdDeviation="0.35"/></filter></defs>
  <g font-family="Arial" font-weight="bold" text-anchor="middle" filter="url(#m)">
    <g font-size="17.5" letter-spacing="0.2">
      <text x="757" y="627" ${sombra}>COMANDO</text><text x="757" y="646" ${sombra}>MIRANDA</text>
      <text x="757" y="627" fill="#f2f3f5">COMANDO</text><text x="757" y="646" fill="#f2f3f5">MIRANDA</text>
    </g>
    <g>
      <text x="690" y="709" font-size="23" ${sombra}>CPRv-001</text>
      <text x="690" y="727" font-size="14.5" letter-spacing="0.3" ${sombra}>RODOVIÁRIA</text>
      <text x="690" y="709" font-size="23" fill="#eef0f2">CPRv-001</text>
      <text x="690" y="727" font-size="14.5" letter-spacing="0.3" fill="#eef0f2">RODOVIÁRIA</text>
    </g>
  </g></svg>`);
const brasao = await sharp(`public/img/brasao-rodoviario.webp`).resize({ height: 22 }).modulate({ brightness: 0.85 }).png().toBuffer();
const bm = await sharp(brasao).metadata();

let img = await sharp(data, raw()).composite([
  { input: letreiro, left: 0, top: 0 },
  { input: brasao, left: Math.round(690 - bm.width / 2), top: 733 },
]).removeAlpha().raw().toBuffer();

// ---------- 3) CEL PM HUGO (foto real) ----------
// contorno do policial na foto original (253x383)
const contorno = [
  [100, 11], [122, 13], [130, 30], [134, 52], [135, 58], [128, 62], [127, 82], [122, 100], [119, 118], [126, 128],
  [152, 133], [165, 145], [180, 165], [193, 177], [200, 190], [212, 205], [222, 225], [229, 248], [226, 262],
  [205, 266], [180, 268], [176, 290], [175, 330], [170, 350], [167, 383], [10, 383], [10, 300], [6, 260], [3, 220],
  [2, 180], [6, 158], [18, 143], [40, 130], [60, 118], [58, 100], [52, 85], [53, 70], [55, 62], [48, 58], [50, 45],
  [60, 35], [80, 20],
].map((p) => p.join(',')).join(' ');
const fm = await sharp(`${ORIG}/cel-hugo.png`).metadata();
const ESC = 2.45;
const hw = Math.round(fm.width * ESC), hh = Math.round(fm.height * ESC);
const hx = 45, hy = A - hh; // corte na cintura fica na borda de baixo, como no original
// máscara desenhada já no tamanho final (contorno liso) e levemente "encolhida"
// para não trazer o céu claro da foto original na borda
const pontos = contorno.split(' ').map((p) => p.split(',').map((v) => Number(v) * ESC).join(',')).join(' ');
const mascaraBruta = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${hw}" height="${hh}">
  <polygon points="${pontos}" fill="#fff"/></svg>`)).extractChannel(3).blur(2.2).raw().toBuffer();
const alfa = Buffer.alloc(hw * hh);
for (let i = 0; i < alfa.length; i++) alfa[i] = Math.max(0, Math.min(255, (mascaraBruta[i] - 150) * 2.6));
const fotoGrande = await sharp(`${ORIG}/cel-hugo.png`).removeAlpha().resize(hw, hh, { kernel: 'lanczos3' })
  .sharpen({ sigma: 1.1, m1: 0.6, m2: 2.2 }).raw().toBuffer();

// luz do entardecer sobre a foto do dia: mais escuro, quente e com mais contraste;
// luz de contorno quente do lado direito (fachada iluminada) e bordas sem o céu claro
const hugo = Buffer.alloc(hw * hh * 4);
for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
  const p = y * hw + x, a = alfa[p];
  if (a === 0) continue;
  let r = fotoGrande[p * 3], g = fotoGrande[p * 3 + 1], b = fotoGrande[p * 3 + 2];
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const k = 0.5 + 0.28 * lum;
  r = r * k * 1.1; g = g * k * 0.96; b = b * k * 0.8;
  const borda = 1 - mascaraBruta[p] / 255; // 0 no meio, sobe perto do contorno
  const escurece = 1 - Math.min(0.45, borda * 0.9);
  r *= escurece; g *= escurece; b *= escurece;
  const xr = Math.min(hw - 1, x + 7);
  if (alfa[y * hw + xr] < 100) { r += 34 * lum + 12; g += 18 * lum + 6; b += 2; }
  hugo[p * 4] = Math.min(255, r); hugo[p * 4 + 1] = Math.min(255, g); hugo[p * 4 + 2] = Math.min(255, b);
  hugo[p * 4 + 3] = a;
}
const hugoPng = await sharp(hugo, { raw: { width: hw, height: hh, channels: 4 } }).png().toBuffer();
// sombra suave atrás do policial
const sombraA = await sharp(alfa, { raw: { width: hw, height: hh, channels: 1 } }).blur(18).extractChannel(0).raw().toBuffer();
const sombraRGBA = Buffer.alloc(hw * hh * 4);
for (let p = 0; p < hw * hh; p++) sombraRGBA[p * 4 + 3] = sombraA[p] * 0.45;
const sombraPng = await sharp(sombraRGBA, { raw: { width: hw, height: hh, channels: 4 } }).png().toBuffer();

// tira o pedaço do rosto do policial gerado que sobra ao lado da cabeça:
// copia a fachada que está logo à direita (mesma altura, mesma luz)
{
  const R = { x0: 330, x1: 395, y0: 300, y1: 472 }, desloc = 72;
  for (let y = R.y0; y <= R.y1; y++) for (let x = R.x0; x <= R.x1; x++) {
    const k = Math.min(1, (x - R.x0) / 8, (R.x1 - x) / 8 + 0.0001, (y - R.y0) / 8, (R.y1 - y) / 8);
    const d = px(x, y), o = px(x + desloc, y);
    for (let c = 0; c < 3; c++) img[d + c] = img[d + c] + (img[o + c] - img[d + c]) * Math.max(0, k);
  }
}
img = await sharp(img, raw()).composite([
  { input: sombraPng, left: hx + 14, top: hy + 8 },
  { input: hugoPng, left: hx, top: hy },
]).removeAlpha().png().toBuffer();
await sharp(img).toFile(SAIDA);
console.log('✓ base v5', { hx, hy, hw, hh });
