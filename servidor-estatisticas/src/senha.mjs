// Senhas: guardadas com scrypt (algoritmo lento e que usa muita memória, feito para dificultar ataques
// de força bruta) + sal aleatório por pessoa. Só usa o módulo "crypto" do próprio Node.
import { scrypt, randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';

const N = 2 ** 16, R = 8, P = 1, TAM = 32;
const MAXMEM = 256 * 1024 * 1024;

const derivar = (senha, sal, n = N, r = R, p = P) =>
  new Promise((ok, erro) => scrypt(senha.normalize('NFKC'), sal, TAM, { N: n, r, p, maxmem: MAXMEM }, (e, k) => (e ? erro(e) : ok(k))));

/** Formato gravado: scrypt$N$r$p$sal(base64)$hash(base64) */
export async function gerarHash(senha) {
  const sal = randomBytes(16);
  const k = await derivar(senha, sal);
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${k.toString('base64')}`;
}

export async function conferir(senha, gravado) {
  const [alg, n, r, p, sal, hash] = String(gravado).split('$');
  if (alg !== 'scrypt' || !hash) return false;
  const esperado = Buffer.from(hash, 'base64');
  const k = await derivar(senha, Buffer.from(sal, 'base64'), Number(n), Number(r), Number(p));
  return k.length === esperado.length && timingSafeEqual(k, esperado);
}

// Hash "falso" para conferir quando o usuário não existe: a resposta leva o mesmo tempo
// e ninguém descobre quais usuários existem medindo a demora.
let falso;
export async function conferirFalso(senha) {
  falso ??= await gerarHash(randomBytes(12).toString('hex'));
  await conferir(senha, falso);
  return false;
}

/** Regras para senha nova. Devolve o motivo da recusa ou null. */
export function senhaFraca(nova, usuario) {
  if (typeof nova !== 'string' || nova.length < 10) return 'A senha precisa ter pelo menos 10 caracteres.';
  if (nova.length > 128) return 'A senha pode ter no máximo 128 caracteres.';
  if (!/[A-Za-zÀ-ÿ]/.test(nova) || !/\d/.test(nova)) return 'Use letras e números na senha.';
  if (usuario && nova.toLowerCase().includes(usuario.toLowerCase())) return 'A senha não pode conter o seu usuário.';
  if (/^(.)\1+$/.test(nova) || /^(0123456789|1234567890|abcdefghij)/i.test(nova)) return 'Senha fácil demais. Escolha outra.';
  return null;
}

// Senha provisória que o administrador entrega ao policial (sem letras/números parecidos: 0/O, 1/l/I).
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz', NUMEROS = '23456789';
export function senhaProvisoria() {
  const todos = LETRAS + NUMEROS;
  const c = [LETRAS[randomInt(LETRAS.length)], NUMEROS[randomInt(NUMEROS.length)]];
  while (c.length < 12) c.push(todos[randomInt(todos.length)]);
  for (let i = c.length - 1; i > 0; i--) { const j = randomInt(i + 1); [c[i], c[j]] = [c[j], c[i]]; }
  return c.join('');
}

export const novoToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t) => createHash('sha256').update(String(t)).digest();
