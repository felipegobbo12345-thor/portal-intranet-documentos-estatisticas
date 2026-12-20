// Trata as imagens originais e gera as versões otimizadas usadas no site.
// Uso: npm run imagens
// Entrada: fontes-imagens/originais/   Saída: public/img/
//
// O que faz:
//  - Logos/brasão: remove o fundo branco (só o que está ligado à borda, preservando o branco interno),
//    suaviza a borda, amplia com nitidez e salva em WebP transparente.
//  - Fotos: amplia, aplica nitidez e realce leve de cor/contraste, salva em WebP.
//  - Remove metadados (EXIF/GPS) de todas as imagens.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const ORIGEM = 'fontes-imagens/originais';
const DESTINO = 'public/img';
await mkdir(DESTINO, { recursive: true });

/** Remove o fundo claro conectado às bordas (flood fill) e suaviza o contorno. */
async function removerFundo(arquivo, limite = 228, removerSombraCinza = false) {
  const { data, info } = await sharp(arquivo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const claro = (i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (r >= limite && g >= limite && b >= limite) return true;
    // sombra cinza (pouca cor) ligada ao fundo
    return removerSombraCinza && Math.max(r, g, b) - Math.min(r, g, b) < 26 && Math.min(r, g, b) > 95;
  };
  const visitado = new Uint8Array(w * h);
  const fila = [];
  for (let x = 0; x < w; x++) fila.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) fila.push(y * w, y * w + w - 1);
  while (fila.length) {
    const p = fila.pop();
    if (visitado[p]) continue;
    visitado[p] = 1;
    if (!claro(p * 4)) continue;
    data[p * 4 + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) fila.push(p - 1);
    if (x < w - 1) fila.push(p + 1);
    if (y > 0) fila.push(p - w);
    if (y < h - 1) fila.push(p + w);
  }
  // Borda: pixels claros vizinhos do fundo removido ficam semitransparentes (evita "halo" branco)
  const copia = Uint8Array.from(data);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x, i = p * 4;
      if (copia[i + 3] === 0) continue;
      const vizinhoVazio = copia[(p - 1) * 4 + 3] === 0 || copia[(p + 1) * 4 + 3] === 0 ||
        copia[(p - w) * 4 + 3] === 0 || copia[(p + w) * 4 + 3] === 0;
      if (!vizinhoVazio) continue;
      const brilho = (copia[i] + copia[i + 1] + copia[i + 2]) / 3;
      if (brilho > 170) data[i + 3] = Math.max(0, Math.min(255, (255 - brilho) * 3));
    }
  }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function logo(origem, destino, { largura, removerBranco = true, removerSombra = false, contorno = 0, realce = 1 }) {
  const base = removerBranco ? await removerFundo(`${ORIGEM}/${origem}`, 228, removerSombra) : `${ORIGEM}/${origem}`;
  let img = await sharp(await sharp(base).trim().png().toBuffer())
    .resize({ width: largura, kernel: 'lanczos3' })
    .sharpen({ sigma: 0.8 })
    .modulate({ saturation: 1.12 * realce, brightness: realce > 1 ? 1.06 : 1 })
    .linear(realce > 1 ? 1.08 : 1, realce > 1 ? -8 : 0)
    .png()
    .toBuffer();

  if (contorno > 0) {
    // contorno branco estilo "adesivo": silhueta do logo dilatada, colocada por baixo
    const m = await sharp(img).metadata();
    const pad = contorno * 2;
    const comBorda = await sharp(img).extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    const alfa = await sharp(comBorda).extractChannel('alpha').blur(contorno * 0.6).threshold(8).toBuffer();
    const silhueta = await sharp({ create: { width: m.width + pad * 2, height: m.height + pad * 2, channels: 3, background: '#ffffff' } })
      .joinChannel(await sharp(alfa).blur(0.8).toBuffer())
      .png()
      .toBuffer();
    // (trim em etapa separada: o sharp faria o trim antes do composite)
    img = await sharp(await sharp(silhueta).composite([{ input: comBorda }]).png().toBuffer()).trim().png().toBuffer();
  }

  await sharp(img).webp({ quality: 92, alphaQuality: 100, effort: 6 }).toFile(`${DESTINO}/${destino}`);
  console.log('✓', destino);
}

async function foto(origem, destino, { largura, saturacao = 1.12, brilho = 1.02 }) {
  await sharp(`${ORIGEM}/${origem}`)
    .resize({ width: largura, kernel: 'lanczos3' })
    .sharpen({ sigma: 1.1, m1: 0.6, m2: 2.5 })
    .modulate({ saturation: saturacao, brightness: brilho })
    .linear(1.06, -6) // leve aumento de contraste
    .webp({ quality: 84, effort: 6 })
    .toFile(`${DESTINO}/${destino}`);
  console.log('✓', destino);
}

await logo('brasao-rodoviario.png', 'brasao-rodoviario.webp', { largura: 720 });
await logo('logo-cprv.jpg', 'logo-cprv.webp', { largura: 900, removerSombra: true, contorno: 14, realce: 1.12 });
await logo('logo-pmesp.webp', 'logo-pmesp.webp', { largura: 480, removerBranco: false });
/**
 * Remove os rastros de luz roxos/azuis/vermelhos (longa exposição) que cruzam a base do prédio.
 * Os rastros são horizontais, então cada pixel atingido é preenchido interpolando
 * verticalmente entre o pixel limpo acima e o pixel limpo abaixo.
 */
async function limparRastros(arquivo) {
  const { data, info } = await sharp(arquivo).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const faixa = { x0: 0, x1: w - 1, y0: 308, y1: 352 }; // região dos rastros (coordenadas da foto original)
  const neon = (i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return (b > 35 && b - g > 18) || (b >= 220 && r >= 200) || (r > 170 && r - g > 110 && r - b > 40);
  };
  const m = new Uint8Array(w * h);
  for (let y = faixa.y0; y <= faixa.y1; y++) for (let x = faixa.x0; x <= faixa.x1; x++) if (neon((y * w + x) * 3)) m[y * w + x] = 1;
  // dilata a máscara para pegar o halo do brilho
  const md = Uint8Array.from(m);
  for (let y = faixa.y0; y <= faixa.y1; y++) for (let x = 1; x < w - 1; x++) {
    if (!m[y * w + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) md[(y + dy) * w + x + dx] = 1;
  }
  for (let x = 0; x < w; x++) {
    let y = faixa.y0 - 2;
    while (y <= faixa.y1 + 2) {
      if (!md[y * w + x]) { y++; continue; }
      const ini = y; while (y <= faixa.y1 + 2 && md[y * w + x]) y++;
      const a = (ini - 1) * w + x, b = y * w + x, n = y - ini + 1;
      for (let k = ini; k < y; k++) {
        const t = (k - ini + 1) / n, p = (k * w + x) * 3;
        for (let c = 0; c < 3; c++) data[p + c] = Math.round(data[a * 3 + c] * (1 - t) + data[b * 3 + c] * t);
      }
    }
  }
  // suaviza horizontalmente só os pixels preenchidos (evita listras verticais)
  for (let passada = 0; passada < 2; passada++) {
    const copia = Uint8Array.from(data);
    for (let y = faixa.y0 - 2; y <= faixa.y1 + 2; y++) for (let x = 0; x < w; x++) {
      if (!md[y * w + x]) continue;
      const soma = [0, 0, 0]; let n = 0;
      for (let dx = -5; dx <= 5; dx++) {
        const xx = x + dx; if (xx < 0 || xx >= w) continue;
        const p = (y * w + xx) * 3; soma[0] += copia[p]; soma[1] += copia[p + 1]; soma[2] += copia[p + 2]; n++;
      }
      const p = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) data[p + c] = Math.round(soma[c] / n);
    }
  }
  // neutraliza o tom rosado/roxo que sobra, puxando para a cor quente da parede
  for (let y = faixa.y0 - 2; y <= faixa.y1 + 2; y++) for (let x = 0; x < w; x++) {
    if (!md[y * w + x]) continue;
    const p = (y * w + x) * 3, r = data[p], g = data[p + 1], b = data[p + 2];
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    // e escurece: a faixa fica sob a marquise, então vira sombra natural (esconde o borrado)
    const sombra = 0.5;
    data[p] = Math.min(255, Math.round((r * 0.35 + lum * 0.65) * 1.12 * sombra));
    data[p + 1] = Math.round((g * 0.35 + lum * 0.65) * 0.9 * sombra);
    data[p + 2] = Math.round((Math.min(b, g) * 0.35 + lum * 0.65) * 0.72 * sombra);
  }
  // transição suave entre a faixa escurecida e o resto
  const copia2 = Uint8Array.from(data);
  for (let y = faixa.y0 - 4; y <= faixa.y1 + 4; y++) for (let x = 2; x < w - 2; x++) {
    let dentro = 0, total = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { total++; if (md[(y + dy) * w + x + dx]) dentro++; }
    if (dentro === 0 || dentro === total) continue;
    const p = (y * w + x) * 3, s = [0, 0, 0];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const q = ((y + dy) * w + x + dx) * 3; s[0] += copia2[q]; s[1] += copia2[q + 1]; s[2] += copia2[q + 2];
    }
    for (let c = 0; c < 3; c++) data[p + c] = Math.round(s[c] / total);
  }
  return sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}

/** Troca o vermelho por azul nos pixels avermelhados dentro de uma região (giroflex/farol). */
function vermelhoParaAzul(data, w, regiao) {
  const { x0, y0, x1, y1, cx, cy, raio } = regiao;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (raio && (x - cx) ** 2 + (y - cy) ** 2 > raio * raio) continue;
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    // núcleo branco-rosado da luz (o branco puro do farol fica como está)
    if (r > 200 && g > 140 && b > 130 && r - g > 30) { data[i] = Math.round(g * 0.8); data[i + 1] = Math.round(g * 0.92); data[i + 2] = 255; continue; }
    // somente vermelho de verdade (exclui amarelo do para-choque e laranja do céu)
    if (r > 60 && r > g * 2.2 && r > b * 1.8) {
      data[i] = Math.round(Math.min(g, b) * 0.6);
      data[i + 1] = Math.round(g * 0.5 + r * 0.3);
      data[i + 2] = Math.min(255, Math.round(r * 1.05));
    }
  }
}

/**
 * Ajustes na viatura (coordenadas do recorte de 550x400):
 *  - giroflex: metade esquerda vermelha, metade direita azul
 *  - faróis da grade: esquerdo vermelho, direito azul
 *  - placa coberta
 *  - para-brisa escurecido (película) para não aparecer ninguém dentro
 */
async function tratarViatura(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  vermelhoParaAzul(data, w, { x0: 327, y0: 8, x1: 445, y1: 62 }); // metade direita da barra + reflexo no teto
  vermelhoParaAzul(data, w, { x0: 327, y0: 138, x1: 430, y1: 162 }); // reflexo da barra no capô
  vermelhoParaAzul(data, w, { x0: 240, y0: 215, x1: 340, y1: 310, cx: 290, cy: 262, raio: 46 }); // farol direito
  const base = await sharp(data, { raw: { width: w, height: info.height, channels: 4 } }).png().toBuffer();

  const camadas = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${info.height}">
      <defs>
        <filter id="s1"><feGaussianBlur stdDeviation="1.2"/></filter>
        <filter id="s3"><feGaussianBlur stdDeviation="3"/></filter>
        <linearGradient id="vidro" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#0c151b"/><stop offset="1" stop-color="#18252e"/>
        </linearGradient>
        <linearGradient id="reflexo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="0.45" stop-color="#ffd9b0" stop-opacity="0.16"/>
          <stop offset="0.6" stop-color="#ffffff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <!-- para-brisa com película escura -->
      <polygon points="160,60 412,58 422,96 430,140 112,142 128,104 146,74" fill="url(#vidro)" fill-opacity="0.94" filter="url(#s1)"/>
      <polygon points="160,60 412,58 422,96 430,140 112,142 128,104 146,74" fill="url(#reflexo)"/>
      <!-- placa coberta (mesma cor da grade) -->
      <rect x="152" y="249" width="100" height="38" rx="4" fill="#121316" filter="url(#s1)"/>
      <!-- metade esquerda do giroflex acesa em vermelho -->
      <ellipse cx="282" cy="29" rx="34" ry="8" fill="#ff2020" fill-opacity="0.85" filter="url(#s3)"/>
      <ellipse cx="282" cy="29" rx="20" ry="3.5" fill="#ffd2d2"/>
    </svg>`,
  );
  return sharp(base).composite([{ input: camadas }]).png().toBuffer();
}

/**
 * Fundo da página inicial: fachada do CPRv + viatura (recortada do cartaz da campanha)
 * estacionada à frente, montadas como UMA imagem só:
 *  1. fachada ampliada em etapas (redução de ruído + realce de detalhe local)
 *  2. viatura com borda suave, nitidez igualada à da fachada e "luz de contorno"
 *     (a luz do ambiente vaza levemente sobre a borda, como numa foto real)
 *  3. tratamento único na imagem inteira: brilho nas luzes, cor, vinheta e granulação
 */
async function fundoDestaque() {
  const L = 1920, A = 1080;

  // ---------- 1) Fachada: ampliação em etapas ----------
  const limpa = await limparRastros(`${ORIGEM}/fachada.png`);
  const etapa1 = await sharp(limpa).median(3).resize({ width: 1360, kernel: 'lanczos3' }).sharpen({ sigma: 1.2, m1: 0.5, m2: 2 }).png().toBuffer();
  const fachada = await sharp(await sharp(etapa1).resize({ width: L, kernel: 'lanczos3' }).png().toBuffer())
    .extract({ left: 0, top: 150, width: L, height: A })
    .clahe({ width: 96, height: 96, maxSlope: 2 }) // realça detalhe local sem estourar
    .sharpen({ sigma: 0.9, m1: 0.4, m2: 1.6 })
    .modulate({ saturation: 1.14, brightness: 1.02 })
    .removeAlpha()
    .raw()
    .toBuffer();

  // ---------- 2) Viatura ----------
  const corte = { left: 320, top: 270, width: 550, height: 400 };
  const contorno = [
    [222, 16], [432, 16], [434, 44], [452, 54], [478, 80], [500, 118], [512, 134], [514, 150], [526, 178],
    [534, 230], [534, 290], [528, 330], [516, 356], [480, 364], [444, 362], [424, 336], [410, 328],
    [130, 330], [124, 352], [100, 358], [60, 356], [48, 336], [34, 316], [28, 262], [34, 220], [50, 192],
    [86, 160], [84, 128], [104, 118], [128, 118], [148, 70], [168, 52], [222, 44],
  ].map((p) => p.join(',')).join(' ');
  const mascara = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${corte.width}" height="${corte.height}">
      <defs><filter id="b"><feGaussianBlur stdDeviation="2.2"/></filter>
            <filter id="b2"><feGaussianBlur stdDeviation="14"/></filter></defs>
      <ellipse cx="280" cy="372" rx="250" ry="26" fill="#fff" fill-opacity="0.5" filter="url(#b2)"/>
      <polygon points="${contorno}" fill="#fff" filter="url(#b)"/>
    </svg>`,
  );
  const escala = 1.18;
  const lv = Math.round(corte.width * escala), av = Math.round(corte.height * escala);
  const x = 1200, y = A - av + 10;
  // (o sharp aplica resize antes do composite, por isso cada etapa gera um buffer)
  const tratada = await tratarViatura(await sharp(`${ORIGEM}/campanha-transito.webp`).extract(corte).png().toBuffer());
  const recortada = await sharp(tratada)
    .ensureAlpha()
    .composite([{ input: await sharp(mascara).resize(corte.width, corte.height).png().toBuffer(), blend: 'dest-in' }])
    .png()
    .toBuffer();
  const viatura = await sharp(recortada)
    .resize({ width: lv, kernel: 'lanczos3' })
    .blur(0.65) // iguala a nitidez da viatura à da fachada ampliada
    .modulate({ brightness: 0.94, saturation: 1.0 })
    .png()
    .toBuffer();
  // viatura posicionada numa camada do tamanho da imagem final
  const camada = await sharp({ create: { width: L, height: A, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: viatura, left: x, top: y }])
    .raw()
    .toBuffer();
  const alfaBorrado = await sharp(camada, { raw: { width: L, height: A, channels: 4 } }).extractChannel(3).blur(5).raw().toBuffer();

  // sombra no chão e reflexo das luzes (vermelho à esquerda, azul à direita)
  const efeitos = await sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}">
      <defs>
        <filter id="s"><feGaussianBlur stdDeviation="22"/></filter>
        <filter id="g"><feGaussianBlur stdDeviation="40"/></filter>
      </defs>
      <ellipse cx="${x + lv / 2}" cy="${A - 40}" rx="${lv * 0.55}" ry="46" fill="#000" fill-opacity="0.75" filter="url(#s)"/>
      <ellipse cx="${x + lv * 0.3}" cy="${A - 60}" rx="${lv * 0.38}" ry="90" fill="#ff1a1a" fill-opacity="0.28" filter="url(#g)"/>
      <ellipse cx="${x + lv * 0.7}" cy="${A - 60}" rx="${lv * 0.38}" ry="90" fill="#1a5cff" fill-opacity="0.3" filter="url(#g)"/>
      <ellipse cx="${x + lv * 0.4}" cy="${y + 30}" rx="${lv * 0.22}" ry="70" fill="#ff2a2a" fill-opacity="0.2" filter="url(#g)"/>
      <ellipse cx="${x + lv * 0.62}" cy="${y + 30}" rx="${lv * 0.22}" ry="70" fill="#2a6bff" fill-opacity="0.22" filter="url(#g)"/>
    </svg>`)).raw().toBuffer();

  const fundoBorrado = await sharp(fachada, { raw: { width: L, height: A, channels: 3 } }).blur(14).raw().toBuffer();

  // ---------- 3) Montagem pixel a pixel ----------
  const out = Buffer.alloc(L * A * 3);
  for (let p = 0, n = L * A; p < n; p++) {
    const i3 = p * 3, i4 = p * 4;
    // fachada + efeitos (sombra/reflexos) por cima
    const ea = efeitos[i4 + 3] / 255;
    let r = fachada[i3] * (1 - ea) + efeitos[i4] * ea;
    let g = fachada[i3 + 1] * (1 - ea) + efeitos[i4 + 1] * ea;
    let b = fachada[i3 + 2] * (1 - ea) + efeitos[i4 + 2] * ea;
    // viatura
    const a = camada[i4 + 3] / 255;
    if (a > 0) {
      r = r * (1 - a) + camada[i4] * a;
      g = g * (1 - a) + camada[i4 + 1] * a;
      b = b * (1 - a) + camada[i4 + 2] * a;
      // luz de contorno: perto da borda, a luz do fundo "vaza" sobre a viatura (modo screen)
      const borda = Math.min(1, a * (1 - alfaBorrado[p] / 255) * 2.2) * 0.55;
      if (borda > 0) {
        const sr = 255 - ((255 - r) * (255 - fundoBorrado[i3])) / 255;
        const sg = 255 - ((255 - g) * (255 - fundoBorrado[i3 + 1])) / 255;
        const sb = 255 - ((255 - b) * (255 - fundoBorrado[i3 + 2])) / 255;
        r += (sr - r) * borda; g += (sg - g) * borda; b += (sb - b) * borda;
      }
    }
    out[i3] = r; out[i3 + 1] = g; out[i3 + 2] = b;
  }

  // brilho (bloom): as áreas mais claras irradiam luz suave sobre a imagem toda
  const luzes = Buffer.alloc(L * A * 3);
  for (let i = 0; i < out.length; i += 3) {
    const lum = 0.3 * out[i] + 0.59 * out[i + 1] + 0.11 * out[i + 2];
    const k = Math.max(0, (lum - 185) / 70);
    luzes[i] = out[i] * k; luzes[i + 1] = out[i + 1] * k; luzes[i + 2] = out[i + 2] * k;
  }
  const bloom = await sharp(luzes, { raw: { width: L, height: A, channels: 3 } }).blur(18).raw().toBuffer();

  // tratamento final único: bloom + curva de contraste + tom de entardecer + vinheta + granulação
  let semente = 1234567;
  const aleatorio = () => ((semente = (semente * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const curva = (v) => { const t = v / 255; return 255 * (t * t * (3 - 2 * t) * 0.35 + t * 0.65); }; // S suave
  for (let yy = 0; yy < A; yy++) {
    for (let xx = 0; xx < L; xx++) {
      const i = (yy * L + xx) * 3;
      let r = out[i] + bloom[i] * 0.45, g = out[i + 1] + bloom[i + 1] * 0.45, b = out[i + 2] + bloom[i + 2] * 0.45;
      r = curva(Math.min(255, r)); g = curva(Math.min(255, g)); b = curva(Math.min(255, b));
      // tom: sombras levemente frias, luzes levemente quentes (une as duas fotos)
      const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
      r += (lum - 0.5) * 10; b -= (lum - 0.5) * 12;
      // vinheta
      const dx = (xx / L - 0.5) * 1.15, dy = (yy / A - 0.55) * 1.3;
      const v = 1 - Math.min(0.42, (dx * dx + dy * dy) * 0.55);
      // granulação fina igual em toda a imagem
      const ruido = (aleatorio() - 0.5) * 9;
      out[i] = Math.max(0, Math.min(255, r * v + ruido));
      out[i + 1] = Math.max(0, Math.min(255, g * v + ruido));
      out[i + 2] = Math.max(0, Math.min(255, b * v + ruido));
    }
  }

  await sharp(out, { raw: { width: L, height: A, channels: 3 } })
    .sharpen({ sigma: 0.6, m1: 0.3, m2: 1.2 })
    .webp({ quality: 90, effort: 6, smartSubsample: true })
    .toFile(`${DESTINO}/fundo-destaque.webp`);
  console.log('✓ fundo-destaque.webp');
}

// Fundo em uso: foto aprovada fundo-cprv-v6 (gerada por scripts/fundo-v6.mjs).
// A montagem antiga (fundoDestaque, acima) fica guardada caso queiram voltar a ela.
await sharp('fontes-imagens/exportados/fundo-cprv-v6.png')
  .webp({ quality: 90, effort: 6, smartSubsample: true })
  .toFile(`${DESTINO}/fundo-destaque.webp`);
console.log('✓ fundo-destaque.webp (v6)');

// Ícone da aba do navegador a partir do brasão
await sharp(`${DESTINO}/brasao-rodoviario.webp`)
  .resize({ width: 64, height: 64, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toFile('public/favicon.png');
console.log('✓ favicon.png');
