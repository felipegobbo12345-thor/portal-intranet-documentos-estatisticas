// Tratamento de realismo na foto de fundo gerada.
// Rode: node scripts/realismo.mjs [entrada] [nome-saida] [forca-gradiente 0..1]
// Imagens geradas costumam ter cara de "HDR": textura áspera, cor estourada e nitidez igual em tudo.
// Aqui a ideia é aproximar de uma foto de câmera:
//  1. suavização que preserva bordas (filtro guiado): tira a textura "crocante" da pele e das superfícies
//  2. menos contraste local e saturação mais natural; realces com queda suave (como filme/sensor)
//  3. profundidade de campo: céu e palmeiras levemente desfocados (o foco fica no policial e nas viaturas)
//  4. brilho (bloom) nas luzes, aberração cromática leve nas bordas, vinheta e granulação de sensor
import sharp from 'sharp';
const ORIGEM = process.argv[2] ?? 'fontes-imagens/originais/fundo-ia-v4.webp';
const SAIDA = process.argv[3] ?? 'fundo-cprv-v4';
const FORCA_GRADIENTE = Number(process.argv[4] ?? 0.4); // gradiente escuro de baixo para cima
const DESTINO = 'fontes-imagens/exportados';

const { data: orig, info } = await sharp(ORIGEM).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const L = info.width, A = info.height, N = L * A;
const raw = (ch = 3) => ({ raw: { width: L, height: A, channels: ch } });
const borrar = async (buf, sigma, ch = 3) => sharp(buf, raw(ch)).blur(sigma).raw().toBuffer();
const toF = (buf) => Float32Array.from(buf);

// ---------- 1) Filtro guiado (auto-guiado, por canal) ----------
// a = var/(var+eps) — em áreas lisas (var baixa) suaviza; em bordas fortes (var alta) mantém.
async function filtroGuiado(buf, sigma, eps) {
  const sq = Buffer.alloc(buf.length);
  // média de I² precisa de mais que 8 bits: guardo I²/255 e corrijo depois
  for (let i = 0; i < buf.length; i++) sq[i] = Math.round((buf[i] * buf[i]) / 255);
  const m = await borrar(buf, sigma), m2 = await borrar(sq, sigma);
  const a = new Float32Array(buf.length), b = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const v = Math.max(0, m2[i] * 255 - m[i] * m[i]);
    a[i] = v / (v + eps);
    b[i] = m[i] - a[i] * m[i];
  }
  // suaviza a e b (passo final do filtro guiado)
  const aB = Buffer.alloc(buf.length), bB = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) { aB[i] = Math.round(a[i] * 255); bB[i] = Math.max(0, Math.min(255, Math.round(b[i]))); }
  const am = await borrar(aB, sigma), bm = await borrar(bB, sigma);
  const out = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = (am[i] / 255) * buf[i] + bm[i];
  return out;
}
const liso = await filtroGuiado(orig, 2.2, 90);
const img = new Float32Array(N * 3);
for (let i = 0; i < N * 3; i++) img[i] = orig[i] * 0.3 + liso[i] * 0.7;

// ---------- 2) Menos "HDR": contraste local, cor e realces ----------
const imgB = Buffer.from(img.map((v) => Math.max(0, Math.min(255, v))));
const media = await borrar(imgB, 28);
const curvaRealce = (v) => (v < 190 ? v : 190 + (65 * (1 - Math.exp(-(v - 190) / 55)))); // queda suave nas luzes
for (let p = 0; p < N; p++) {
  const i = p * 3;
  let r = img[i], g = img[i + 1], b = img[i + 2];
  // reduz o contraste local exagerado
  r += (media[i] - r) * 0.14; g += (media[i + 1] - g) * 0.14; b += (media[i + 2] - b) * 0.14;
  // saturação: reduz mais onde está estourada (céu laranja, amarelos)
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
  const fs = 0.9 - Math.max(0, sat - 0.55) * 0.35;
  r = lum + (r - lum) * fs; g = lum + (g - lum) * fs; b = lum + (b - lum) * fs;
  // sombras um pouco abertas e levemente frias, como câmera ao entardecer
  const t = Math.max(0, 1 - lum / 90);
  r += 2 * t; g += 3 * t; b += 6 * t;
  img[i] = curvaRealce(r); img[i + 1] = curvaRealce(g); img[i + 2] = curvaRealce(b);
}

// ---------- 3) Profundidade de campo ----------
const toBuf = (f) => { const o = Buffer.alloc(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(0, Math.min(255, Math.round(f[i]))); return o; };
const atual = toBuf(img);
const desfocado = await borrar(atual, 1.8);
const mascaraFundo = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
  <defs><filter id="f"><feGaussianBlur stdDeviation="14"/></filter></defs>
  <polygon filter="url(#f)" fill="#fff" points="760,0 1920,0 1920,560 1800,560 1780,548 1560,548 1505,590 1505,500 1380,440 1000,230 760,110"/>
</svg>`)).extractChannel(3).raw().toBuffer();
for (let p = 0; p < N; p++) {
  const k = mascaraFundo[p] / 255;
  if (k > 0) for (let c = 0; c < 3; c++) img[p * 3 + c] += (desfocado[p * 3 + c] - img[p * 3 + c]) * k;
}

// ---------- 4) Bloom ----------
const luzes = Buffer.alloc(N * 3);
for (let p = 0; p < N; p++) {
  const i = p * 3, lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
  const k = Math.max(0, (lum - 200) / 55);
  for (let c = 0; c < 3; c++) luzes[i + c] = Math.min(255, img[i + c] * k);
}
const bloomPerto = await borrar(luzes, 6), bloomLonge = await borrar(luzes, 24);
for (let i = 0; i < N * 3; i++) img[i] += bloomPerto[i] * 0.22 + bloomLonge[i] * 0.28;

// ---------- 5) Aberração cromática (vermelho um pouco para fora, azul para dentro) ----------
const base = toBuf(img);
const canal = async (c, escala) => {
  const w = Math.round(L * escala), h = Math.round(A * escala);
  let s = sharp(base, raw()).extractChannel(c).resize(w, h, { kernel: 'lanczos3' });
  s = escala >= 1
    ? s.extract({ left: Math.round((w - L) / 2), top: Math.round((h - A) / 2), width: L, height: A })
    : s.extend({ top: Math.floor((A - h) / 2), bottom: Math.ceil((A - h) / 2), left: Math.floor((L - w) / 2), right: Math.ceil((L - w) / 2), extendWith: 'copy' });
  return s.raw().toBuffer();
};
const R = await canal(0, 1.0014), B = await canal(2, 0.9986);

// ---------- 6) Vinheta + granulação + gradiente embaixo ----------
const ruido = Buffer.alloc(N);
let semente = 424242;
// xorshift32: ruído sem padrão (o gerador anterior criava listras)
const aleatorio = () => { semente ^= semente << 13; semente ^= semente >>> 17; semente ^= semente << 5; return (semente >>> 0) / 4294967296; };
for (let p = 0; p < N; p++) ruido[p] = Math.round(128 + ((aleatorio() + aleatorio() + aleatorio()) / 3 - 0.5) * 120);
const grao = await sharp(ruido, raw(1)).blur(0.55).extractChannel(0).raw().toBuffer(); // grão levemente "redondo", como sensor
const out = Buffer.alloc(N * 3);
const fundo = [14, 16, 20];
for (let y = 0; y < A; y++) {
  const t = Math.max(0, (y / A - 0.45) / 0.55);
  const gr = Math.pow(t, 1.6) * FORCA_GRADIENTE;
  for (let x = 0; x < L; x++) {
    const p = y * L + x, i = p * 3;
    const dx = x / L - 0.5, dy = y / A - 0.5;
    const d2 = dx * dx + dy * dy;
    const v = 1 - Math.min(0.32, d2 * 0.75);
    // aberração só aparece de verdade longe do centro
    const ca = Math.min(1, d2 * 4);
    const rr = img[i] + (R[p] - img[i]) * ca;
    const bb = img[i + 2] + (B[p] - img[i + 2]) * ca;
    const px = [rr, img[i + 1], bb];
    const lum = (0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2]) / 255;
    const amp = 7 * (1 - lum * 0.6); // mais grão nas sombras
    const gn = ((grao[p] - 128) / 60) * amp;
    for (let c = 0; c < 3; c++) {
      const val = px[c] * v + gn;
      out[i + c] = Math.max(0, Math.min(255, val + (fundo[c] - val) * gr));
    }
  }
}
const final = sharp(out, raw()).sharpen({ sigma: 0.7, m1: 0.2, m2: 0.8 });
await final.clone().jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(`${DESTINO}/${SAIDA}.jpg`);
await final.clone().webp({ quality: 90, effort: 6 }).toFile(`${DESTINO}/${SAIDA}.webp`);
console.log('✓', SAIDA, L, A);
