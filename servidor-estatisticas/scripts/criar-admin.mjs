// Cria o PRIMEIRO administrador (os demais são cadastrados pela tela /admin/usuarios/).
// Uso: npm run criar-admin -- --usuario 123456 --nome "Cap PM Fulano de Tal" [--posto "Cap PM"] [--unidade "CPRv"]
// Opcional: --nivel consulta (para criar uma pessoa de consulta pelo terminal, ex.: testes)
// Mostra uma senha provisória UMA vez; no primeiro acesso a pessoa é obrigada a criar a senha dela.
import pg from 'pg';
import { gerarHash, senhaProvisoria } from '../src/senha.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? String(process.argv[i + 1] || '').trim() : ''; };
// RE com ou sem hífen/ponto é o mesmo usuário (igual à API): 123456-7 vira 1234567
const bruto = arg('usuario').toLowerCase();
const usuario = /^[0-9][0-9.\-]*[0-9x]$/.test(bruto) ? bruto.replace(/[.\-]/g, '') : bruto, nome = arg('nome');
const nivel = arg('nivel') || 'administrador';
if (!['administrador', 'consulta'].includes(nivel)) { console.error('Nível deve ser administrador ou consulta.'); process.exit(1); }
if (!/^[a-z0-9.-]{3,20}$/.test(usuario) || nome.length < 3) {
  console.error('Uso: npm run criar-admin -- --usuario 123456 --nome "Nome completo" [--posto "Cap PM"] [--unidade "CPRv"]');
  process.exit(1);
}
const db = new pg.Client();
await db.connect();
try {
  const provisoria = senhaProvisoria();
  await db.query(
    `INSERT INTO usuarios (usuario, nome, posto, unidade, nivel, senha_hash) VALUES ($1,$2,$3,$4,$5,$6)`,
    [usuario, nome, arg('posto') || null, arg('unidade') || null, nivel, await gerarHash(provisoria)]);
  await db.query(`INSERT INTO registro (acao, usuario, detalhe) VALUES ('cadastro', $1, $2)`, [usuario, `${nivel} criado pelo terminal do servidor`]);
  console.log(`${nivel === 'administrador' ? 'Administrador' : 'Usuário de consulta'} "${usuario}" criado.`);
  console.log(`Senha provisória (anote agora, não aparece de novo): ${provisoria}`);
  console.log('No primeiro acesso o sistema pede para criar uma senha nova.');
} catch (e) {
  console.error(e.code === '23505' ? 'Esse usuário já existe.' : e.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
