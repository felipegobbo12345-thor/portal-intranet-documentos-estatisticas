// Fundo v6: única alteração na foto fundo-ia-v6 — "COMANDO RODOVIÁRIO" no vidro da SUV vira "COMANDO MIRANDA".
// As letras de "MIRANDA" são recortadas da própria foto (M, A, N, D de "COMANDO"; I e R de "RODOVIÁRIO"),
// então a fonte, o brilho e o borrado ficam idênticos ao letreiro original. O resto da imagem não é tocado.
// Rode: node scripts/fundo-v6.mjs
import sharp from 'sharp';
const ORIGEM = 'fontes-imagens/originais/fundo-ia-v6.webp';
const DESTINO = 'fontes-imagens/exportados';

const { data: orig, info } = await sharp(ORIGEM).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const L = info.width, A = info.height;
const data = Buffer.from(orig);
const px = (x, y) => (y * L + x) * 3;
const lum = (buf, x, y) => { const i = px(x, y); return 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2]; };

// 1) apaga a 2ª linha ("RODOVIÁRIO", x 616–700, y 548–565) ligando o vidro da esquerda ao da direita
const apagar = { x0: 611, x1: 707, y0: 548, y1: 566 };
for (let y = apagar.y0; y <= apagar.y1; y++) {
  const a = px(apagar.x0, y), b = px(apagar.x1, y);
  for (let x = apagar.x0 + 1; x < apagar.x1; x++) {
    const t = (x - apagar.x0) / (apagar.x1 - apagar.x0), d = px(x, y);
    for (let c = 0; c < 3; c++) data[d + c] = Math.round(orig[a + c] * (1 - t) + orig[b + c] * t);
  }
}

// 2) letras: [x inicial, x final] na foto original e de qual linha vêm
//    linha 1 (COMANDO) letras em y 534–546; linha 2 (RODOVIÁRIO) letras em y 551–563
const L1 = { y0: 533, dy: 17 }, L2 = { y0: 550, dy: 0 };
const letras = [
  { x0: 642, x1: 655, ...L1 }, // M
  { x0: 665, x1: 668, ...L2 }, // I
  { x0: 678, x1: 687, ...L2 }, // R
  { x0: 655, x1: 666, ...L1 }, // A
  { x0: 666, x1: 676, ...L1 }, // N
  { x0: 677, x1: 687, ...L1 }, // D
  { x0: 655, x1: 666, ...L1 }, // A
];
const ALT = 15; // linhas copiadas por letra
const espaco = -1; // as margens de cada recorte já trazem 1 px de vidro; -1 deixa o espaçamento igual ao original
const largura = letras.reduce((s, l) => s + (l.x1 - l.x0 + 1), 0) + espaco * (letras.length - 1);
const centro = (621 + 698) / 2; // mesmo centro de "COMANDO"
let xDest = Math.round(centro - largura / 2);
for (const l of letras) {
  for (let sx = l.x0; sx <= l.x1; sx++, xDest++) {
    for (let k = 0; k < ALT; k++) {
      const sy = l.y0 + k, ty = l.y0 + l.dy + k;
      if (l.dy === 0 && sy < 551) continue; // linha 2: ignora o acento do "Á" que encosta no "I"
      // opacidade da letra = quanto o pixel é mais claro que o vidro
      const t = Math.max(0, Math.min(1, (lum(orig, sx, sy) - 45) / 190));
      if (t <= 0) continue;
      const s = px(sx, sy), d = px(xDest, ty);
      for (let c = 0; c < 3; c++) data[d + c] = Math.round(data[d + c] * (1 - t) + orig[s + c] * t);
    }
  }
  xDest += espaco;
}

const img = sharp(data, { raw: { width: L, height: A, channels: 3 } });
await img.clone().png().toFile(`${DESTINO}/fundo-cprv-v6.png`);
await img.clone().jpeg({ quality: 97, chromaSubsampling: '4:4:4' }).toFile(`${DESTINO}/fundo-cprv-v6.jpg`);
console.log('✓ fundo-cprv-v6', L, A, 'MIRANDA em x', Math.round(centro - largura / 2), '→', xDest);
