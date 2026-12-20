// Otimiza os PDFs do acervo: OCR (põe texto pesquisável nos digitalizados como imagem) + compressão.
// Uso: npm run acervo:otimizar   (depois: npm run acervo && npm run acervo:busca && npm run build)
//
// - NUNCA altera os originais (acervo-site-antigo/ nem public/acervo/): grava em acervo-otimizado/,
//   no mesmo caminho. O "npm run acervo" passa a publicar a versão otimizada quando ela existir.
// - Por padrão só processa os documentos SEM texto (digitalizados como imagem): é onde o OCR ajuda.
//   Os boletins já vêm em JPEG2000 compacto (~60 KB/página) e com texto; "--todos" tenta comprimir todos (ganho mínimo).
// - Só guarda o resultado se ganhou texto de verdade ou se ficou pelo menos 3% menor.
// - Pode parar e rodar de novo: continua de onde parou (registro em acervo-otimizado/_feitos.json).
// Precisa do ocrmypdf (pip install ocrmypdf), Tesseract com o idioma "por" e Ghostscript.
import { readFile, writeFile, mkdir, stat, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
const PDFTOTEXT = ['C:/Program Files/Git/ucrt64/bin/pdftotext.exe', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe', '/usr/bin/pdftotext'].find((p) => existsSync(p)) || 'pdftotext';
// quantos caracteres (sem espaços) de texto o PDF tem
const letras = (pdf) => new Promise((ok) => execFile(PDFTOTEXT, ['-q', '-enc', 'UTF-8', pdf, '-'], { maxBuffer: 64 * 1024 * 1024 },
  (_e, out) => ok(String(out || '').replace(/\s/g, '').length)));
import os from 'node:os';

const OTIM = 'acervo-otimizado';
const REGISTRO = `${OTIM}/_feitos.json`;
// caminhos padrão deste computador (Windows); no Linux basta ter python3, tesseract e o idioma "por" instalados
const PY_WIN = path.join(os.homedir(), 'AppData/Local/Python/pythoncore-3.15-64/python.exe');
const PYTHON = process.env.PYTHON || (existsSync(PY_WIN) ? PY_WIN : 'python3');
const TESS_WIN = 'C:/Program Files/Tesseract-OCR';
const env = { ...process.env };
// no Windows a variável pode se chamar "Path"; criar "PATH" ao lado dela confunde o processo filho
const CHAVE_PATH = Object.keys(env).find((k) => /^path$/i.test(k)) || 'PATH';
if (existsSync(TESS_WIN)) env[CHAVE_PATH] = `${TESS_WIN};${env[CHAVE_PATH] || ''}`;
const TESSDATA = path.join(os.homedir(), 'tessdata');
if (!env.TESSDATA_PREFIX && existsSync(`${TESSDATA}/por.traineddata`)) env.TESSDATA_PREFIX = TESSDATA;
const PARALELO = Number(process.env.PARALELO) || Math.max(1, Math.floor(os.cpus().length / 2));

// lista de PDFs + se já tinham texto (índice da busca)
const docs = JSON.parse(await readFile('public/acervo/busca/docs.json', 'utf8')).docs;
const TODOS = process.argv.includes('--todos');
const lista = docs.filter((d) => /\.pdf$/i.test(d[5]) && (TODOS || !d[6])).map((d) => ({ url: d[5], temTexto: !!d[6] }));
// primeiro os que não têm texto (ganham a busca), depois os demais
lista.sort((a, b) => Number(a.temTexto) - Number(b.temTexto));

await mkdir(OTIM, { recursive: true });
const feitos = existsSync(REGISTRO) ? JSON.parse(await readFile(REGISTRO, 'utf8')) : {};
let salvarPendente = Promise.resolve();
const salvar = () => (salvarPendente = salvarPendente.then(() => writeFile(REGISTRO, JSON.stringify(feitos))));

const ocr = (ent, sai) => new Promise((ok) => {
  execFile(PYTHON, ['-m', 'ocrmypdf', '-l', 'por', '--skip-text', '--optimize', '1', '--output-type', 'pdf',
    '--jobs', '1', '-q', ent, sai], { timeout: 20 * 60 * 1000, windowsHide: true, env },
  (erro, _o, se) => ok({ codigo: erro ? (erro.code ?? 1) : 0, msg: String(se || '').slice(-300) }));
});

let prox = 0, n = 0, ganho = 0, comTexto = 0, erros = 0;
const pendentes = lista.filter((d) => !feitos[d.url]);
const inicio = Date.now();
console.log(`${lista.length} PDFs; ${pendentes.length} a otimizar com ${PARALELO} processos.`);

async function trabalhador() {
  while (prox < pendentes.length) {
    const d = pendentes[prox++];
    const ent = `public${d.url}`;
    const sai = OTIM + d.url.slice('/acervo'.length);
    const tmp = `${sai}.tmp.pdf`;
    let res = 'erro';
    try {
      const antes = (await stat(ent)).size;
      await mkdir(path.dirname(sai), { recursive: true });
      const r = await ocr(ent, tmp);
      if (r.codigo === 0 && existsSync(tmp)) {
        const depois = (await stat(tmp)).size;
        const ganhouTexto = !d.temTexto && (await letras(tmp)) > 50;
        if (ganhouTexto || depois < antes * 0.97) {
          await rename(tmp, sai);
          res = ganhouTexto ? 'texto' : 'menor';
          ganho += antes - depois;
          if (ganhouTexto) comTexto++;
        } else { await rm(tmp, { force: true }); res = 'igual'; }
      } else {
        await rm(tmp, { force: true }); res = `erro ${r.codigo}`;
        if (erros++ < 3) console.log(`  erro ${r.codigo} em ${d.url}: ${r.msg.trim().split('\n').pop()}`);
      }
    } catch { await rm(tmp, { force: true }).catch(() => {}); }
    feitos[d.url] = res;
    if (++n % 25 === 0) {
      await salvar();
      const min = (Date.now() - inicio) / 60000;
      console.log(`  ${n}/${pendentes.length}  ${(ganho / 1048576).toFixed(0)} MB economizados, ${comTexto} ganharam texto  (${min.toFixed(0)} min, faltam ~${Math.round(min / n * (pendentes.length - n))} min)`);
    }
  }
}
await Promise.all(Array.from({ length: PARALELO }, trabalhador));
await salvar();
const cont = {};
for (const v of Object.values(feitos)) cont[v] = (cont[v] || 0) + 1;
console.log(`Pronto. ${(ganho / 1048576).toFixed(0)} MB economizados nesta rodada. Resultado geral:`, cont);
