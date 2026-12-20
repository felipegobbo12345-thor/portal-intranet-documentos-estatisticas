// Prepara os Boletins Internos Reservados (CONFIDENCIAL) para o site, a partir da pasta da Secretaria.
// Uso: node scripts/preparar-reservados.mjs "E:\SECRETARIA\RESERVADO"
//   - lê ORIGEM\AAAA\* (nomes antigos de vários padrões: "Bol Res 001.04", "00107", "13509 (SISBAE)", "BIRCPRv-001.10",
//     "BolIntRes_CPRv-001-2021", "001.26"...), descobre o número de cada boletim;
//   - PDF: copia para boletins-reservados/AAAA/NNN-AAAA[ - extra].pdf (só se mudou);
//   - Word (.doc/.docx): anota em boletins-reservados/_converter.json para o Word converter em PDF
//     (scripts/converter-word-pdf.ps1);
//   - ignora arquivos temporários do Word (~$...), planilhas e documentos de controle; mostra tudo o que ignorou.
// Os originais NÃO são alterados. A pasta boletins-reservados/ fica fora do Git (.gitignore).
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGEM = process.argv[2];
if (!ORIGEM || !existsSync(ORIGEM)) { console.error('Informe a pasta de origem, ex.: node scripts/preparar-reservados.mjs "E:\\SECRETARIA\\RESERVADO"'); process.exit(1); }
const DESTINO = join(RAIZ, 'boletins-reservados');

const hash = async (p) => createHash('sha256').update(await readFile(p)).digest('hex');
const ignorados = [];
const converter = [];
let copiados = 0, iguais = 0;

/** Número do boletim a partir do nome antigo; null se não for um boletim. */
function numeroDe(nome, ano) {
  const yy = ano.slice(2);
  const base = nome.replace(/\.[^.]+$/, '');
  let m;
  if ((m = base.match(/^(\d{3,5})(?= \(SISBAE\)|$)/)) && m[1].length >= 4 && m[1].endsWith(yy)) return m[1].slice(0, -2); // 00107, 13509 (SISBAE)
  if ((m = base.match(/^(?:Bol Res |BIRCPRv?[- ]?|BolIntRes_CPRv-)?(\d{1,3})\b/i))) return m[1];
  return null;
}

/** Complemento que aparece na lista (ex.: "A", "e 021", "cancelamento de punição"). */
function extraDe(nome) {
  const base = nome.replace(/\.[^.]+$/, '');
  if (/anexo/i.test(base)) return 'Anexo';
  if (/^Bol Res \d+\.\d+\.([A-Z])$/i.test(base)) return base.slice(-1).toUpperCase();
  let m;
  if ((m = base.match(/^\d+ (e \d+)/))) return m[1];
  if ((m = base.match(/ - OK (.+)$/i))) return m[1];
  if (/Assinatura/i.test(base)) return 'assinatura';
  return '';
}

for (const pasta of (await readdir(ORIGEM, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
  const ano = (pasta.match(/^(19|20)\d{2}$/) || [])[0];
  if (!ano) { ignorados.push(`${pasta}\\ (pasta sem ano)`); continue; }
  const saida = join(DESTINO, ano);
  await mkdir(saida, { recursive: true });
  const usados = new Map(); // nome final -> hash
  const arquivos = (await readdir(join(ORIGEM, pasta))).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  // cópias ("Cópia de ...", "... Ok") por último: só entram se forem diferentes do original
  arquivos.sort((a, b) => (/^Cópia|Ok\.doc$/i.test(a) ? 1 : 0) - (/^Cópia|Ok\.doc$/i.test(b) ? 1 : 0));
  for (const f of arquivos) {
    const orig = join(ORIGEM, pasta, f);
    const ext = (f.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
    if (f.startsWith('~$')) continue; // temporário do Word
    if (!['pdf', 'doc', 'docx'].includes(ext) || /CONTROLE|EXTRATO|BOL G PM/i.test(f)) { ignorados.push(`${pasta}\\${f} (não é boletim reservado do CPRv)`); continue; }
    const n = numeroDe(f.replace(/^Cópia (\(\d+\) )?de /i, ''), ano);
    if (!n) { ignorados.push(`${pasta}\\${f} (número não identificado)`); continue; }
    const h = await hash(orig);
    if ([...usados.values()].includes(h)) { ignorados.push(`${pasta}\\${f} (cópia idêntica)`); continue; }
    let nomeBase = `${n.padStart(3, '0')}-${ano}`;
    let extra = extraDe(f);
    let nome = nomeBase + (extra ? ` - ${extra}` : '');
    for (let v = 2; usados.has(nome); v++) nome = nomeBase + (extra ? ` - ${extra}` : '') + ` - versão ${v}`;
    usados.set(nome, h);
    const dest = join(saida, nome + '.pdf');
    if (ext === 'pdf') {
      if (existsSync(dest) && (await stat(dest)).size === (await stat(orig)).size && (await hash(dest)) === h) { iguais++; continue; }
      await copyFile(orig, dest); copiados++;
    } else if (!existsSync(dest)) {
      converter.push({ origem: orig, destino: dest });
    } else iguais++;
  }
}

await writeFile(join(DESTINO, '_converter.json'), JSON.stringify(converter, null, 1));
console.log(`PDFs copiados: ${copiados} | já estavam iguais: ${iguais} | Word para converter: ${converter.length}`);
if (ignorados.length) { console.log(`Ignorados (${ignorados.length}):`); for (const i of ignorados) console.log('  - ' + i); }
