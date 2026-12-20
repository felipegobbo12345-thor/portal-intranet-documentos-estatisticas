// API da área restrita de Estatísticas do site CPRv.
// - Login com usuário e senha; o policial pede o acesso (cria a própria senha) e um administrador aprova.
// - O Nginx pergunta a esta API (/api/verificar) se a pessoa pode abrir /estatisticas/ antes de entregar a página.
// - Escuta só em 127.0.0.1: quem fala com ela é o Nginx do próprio servidor.
// Uso: npm start   (configuração no arquivo .env — veja .env.exemplo)
import http from 'node:http';
import { URL } from 'node:url';
import pg from 'pg';
import { gerarHash, conferir, conferirFalso, senhaFraca, novoToken, hashToken } from './senha.mjs';
import { filtrar, opcoes, limparPermissoes } from './dados.mjs';

const cfg = {
  host: process.env.HOST || '127.0.0.1',
  porta: Number(process.env.PORTA) || 3001,
  cookieSeguro: process.env.COOKIE_SEGURO !== '0',          // exige HTTPS; use 0 só enquanto o servidor não tiver certificado
  sessaoHoras: Number(process.env.SESSAO_HORAS) || 8,        // tempo máximo de uma sessão
  inativaMin: Number(process.env.SESSAO_INATIVA_MIN) || 30,  // sai sozinho depois de X minutos parado
  tentativas: 5, bloqueioMin: 15,
};
const COOKIE = 'cprv_sessao';
const NIVEIS = ['administrador', 'consulta'];

// Conexão: PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD (lidos do .env pelo próprio driver "pg")
const db = new pg.Pool({ max: 10, idleTimeoutMillis: 30000 });
db.on('error', (e) => console.error('[banco]', e.message));

// ---------- utilidades HTTP ----------
class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function responder(res, status, corpo, extras = {}) {
  const txt = corpo === undefined ? '' : JSON.stringify(corpo);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extras,
  });
  res.end(txt);
}

function lerCookie(req) {
  for (const par of String(req.headers.cookie || '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0 && par.slice(0, i).trim() === COOKIE) return par.slice(i + 1).trim();
  }
  return null;
}
const cookieSessao = (token, maxAge) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${cfg.cookieSeguro ? '; Secure' : ''}`;

const ipDe = (req) => {
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  return /^[0-9a-f.:]{2,45}$/i.test(ip) ? ip : null;
};

async function lerJson(req) {
  // proteção contra uso a partir de outro site (CSRF): só JSON, só do mesmo endereço
  if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) throw new Erro(415, 'Formato inválido.');
  const sfs = req.headers['sec-fetch-site'];
  if (sfs && sfs !== 'same-origin') throw new Erro(403, 'Origem não permitida.');
  const origem = req.headers.origin;
  if (origem) {
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    if (origem !== `${proto}://${req.headers.host}`) throw new Erro(403, 'Origem não permitida.');
  }
  let tam = 0; const partes = [];
  for await (const p of req) { tam += p.length; if (tam > 8192) throw new Erro(413, 'Dados grandes demais.'); partes.push(p); }
  try { const j = JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); return j && typeof j === 'object' ? j : {}; }
  catch { throw new Erro(400, 'Dados inválidos.'); }
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
// RE com ou sem hífen/ponto é o mesmo usuário: 123456-7 = 1234567 = 123.456-7
const normUsuario = (v) => { const u = texto(v, 40).toLowerCase(); return /^[0-9][0-9.\-]*[0-9x]$/.test(u) ? u.replace(/[.\-]/g, '') : u; };

async function registrar(acao, { usuarioId = null, usuario = null, ip = null, detalhe = null } = {}) {
  try {
    await db.query('INSERT INTO registro (acao, usuario_id, usuario, ip, detalhe) VALUES ($1,$2,$3,$4,$5)',
      [acao, usuarioId, usuario, ip, detalhe]);
  } catch (e) { console.error('[registro]', e.message); }
}

// ---------- sessão ----------
async function sessao(req) {
  const token = lerCookie(req);
  if (!token || token.length > 100) return null;
  const { rows } = await db.query(
    `SELECT s.token_hash, s.ultimo_uso, u.id, u.usuario, u.nome, u.posto, u.unidade, u.nivel, u.trocar_senha,
            u.perm_bprv, u.perm_ind, u.perm_anos
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = $1 AND s.expira_em > now() AND u.ativo
        AND s.ultimo_uso > now() - make_interval(mins => $2)`,
    [hashToken(token), cfg.inativaMin]);
  const s = rows[0];
  if (!s) return null;
  if (Date.now() - new Date(s.ultimo_uso).getTime() > 60000) {
    await db.query('UPDATE sessoes SET ultimo_uso = now() WHERE token_hash = $1', [s.token_hash]);
  }
  return s;
}
async function exigir(req, nivel) {
  const s = await sessao(req);
  if (!s) throw new Erro(401, 'Sua sessão terminou. Entre novamente.');
  if (s.trocar_senha) throw new Erro(403, 'Crie sua senha nova antes de continuar.');
  if (nivel && s.nivel !== nivel) throw new Erro(403, 'Seu nível de acesso não permite esta ação.');
  return s;
}

// ---------- rotas ----------
const rotas = {
  // Nginx (auth_request): 204 = pode abrir a página; 401 = manda para o login
  'GET /api/verificar': async (req, res, url) => {
    const s = await sessao(req);
    const nivel = url.searchParams.get('nivel');
    if (!s || s.trocar_senha) return responder(res, 401);
    if (nivel && s.nivel !== nivel) return responder(res, 403);
    responder(res, 204);
  },

  'POST /api/entrar': async (req, res) => {
    const b = await lerJson(req);
    const usuario = normUsuario(b.usuario), senha = typeof b.senha === 'string' ? b.senha.slice(0, 200) : '';
    const ip = ipDe(req);
    const recusar = () => { throw new Erro(401, `Usuário ou senha inválidos. Após ${cfg.tentativas} erros seguidos o acesso fica bloqueado por ${cfg.bloqueioMin} minutos.`); };
    if (!usuario || !senha) recusar();
    const { rows } = await db.query('SELECT * FROM usuarios WHERE usuario = $1', [usuario]);
    const u = rows[0];
    if (!u || (!u.ativo && !u.pendente)) { await conferirFalso(senha); await registrar('entrada recusada', { usuario, ip, detalhe: u ? 'inativo' : 'usuário inexistente' }); recusar(); }
    if (u.bloqueado_ate && new Date(u.bloqueado_ate) > new Date()) {
      await conferirFalso(senha); await registrar('entrada recusada', { usuarioId: u.id, usuario, ip, detalhe: 'bloqueado' }); recusar();
    }
    if (!(await conferir(senha, u.senha_hash))) {
      const t = u.tentativas + 1;
      if (t >= cfg.tentativas) {
        await db.query(`UPDATE usuarios SET tentativas = 0, bloqueado_ate = now() + make_interval(mins => $2) WHERE id = $1`, [u.id, cfg.bloqueioMin]);
        await registrar('bloqueio', { usuarioId: u.id, usuario, ip, detalhe: `${t} senhas erradas` });
      } else {
        await db.query('UPDATE usuarios SET tentativas = $2 WHERE id = $1', [u.id, t]);
        await registrar('entrada recusada', { usuarioId: u.id, usuario, ip, detalhe: 'senha errada' });
      }
      recusar();
    }
    if (u.pendente) { // senha certa, mas o pedido ainda não foi aprovado
      await db.query('UPDATE usuarios SET tentativas = 0 WHERE id = $1', [u.id]);
      await registrar('entrada recusada', { usuarioId: u.id, usuario, ip, detalhe: 'pedido aguardando aprovação' });
      throw new Erro(403, 'Seu pedido de acesso ainda aguarda a aprovação de um administrador das estatísticas.');
    }
    const token = novoToken();
    await db.query('UPDATE usuarios SET tentativas = 0, bloqueado_ate = NULL, ultimo_acesso = now() WHERE id = $1', [u.id]);
    await db.query(`INSERT INTO sessoes (token_hash, usuario_id, expira_em, ip, navegador)
                    VALUES ($1, $2, now() + make_interval(hours => $3), $4, $5)`,
      [hashToken(token), u.id, cfg.sessaoHoras, ip, texto(req.headers['user-agent'], 200)]);
    await db.query('DELETE FROM sessoes WHERE expira_em < now()');
    await registrar('entrada', { usuarioId: u.id, usuario, ip });
    responder(res, 200, { nome: u.nome, nivel: u.nivel, trocarSenha: u.trocar_senha },
      { 'Set-Cookie': cookieSessao(token, cfg.sessaoHoras * 3600) });
  },

  // Pedido de acesso: o próprio policial informa os dados e cria a senha; fica pendente até um administrador aprovar.
  // Também serve para criar senha nova quando o administrador liberou ("Liberar nova senha").
  'POST /api/solicitar': async (req, res) => {
    const b = await lerJson(req);
    const usuario = normUsuario(b.usuario), nome = texto(b.nome, 120), posto = texto(b.posto, 40) || null, unidade = texto(b.unidade, 60) || null;
    const senha = typeof b.senha === 'string' ? b.senha : '';
    const ip = ipDe(req);
    if (!/^[0-9]{5,10}x?$/.test(usuario)) throw new Erro(400, 'Informe o seu RE (só números, com ou sem hífen).');
    if (nome.length < 3) throw new Erro(400, 'Informe o seu nome completo.');
    if (!posto) throw new Erro(400, 'Informe o seu posto/graduação.');
    if (!unidade) throw new Erro(400, 'Informe a sua unidade.');
    const motivo = senhaFraca(senha, usuario);
    if (motivo) throw new Erro(400, motivo);
    const hash = await gerarHash(senha);
    const { rows } = await db.query('SELECT id, redefinir FROM usuarios WHERE usuario = $1', [usuario]);
    if (rows[0]) {
      if (!rows[0].redefinir) throw new Erro(409, 'Já existe um cadastro ou pedido com esse RE. Se esqueceu a senha, peça ao administrador para liberar uma senha nova.');
      // troca de senha liberada pelo administrador: grava a senha nova e volta a esperar aprovação
      await db.query(`UPDATE usuarios SET senha_hash = $2, redefinir = false, pendente = true, ativo = false, trocar_senha = false,
                        tentativas = 0, bloqueado_ate = NULL, senha_alterada_em = now() WHERE id = $1`, [rows[0].id, hash]);
      await db.query('DELETE FROM sessoes WHERE usuario_id = $1', [rows[0].id]);
      await registrar('pedido de senha nova', { usuarioId: rows[0].id, usuario, ip });
      return responder(res, 200, { ok: true, redefinicao: true });
    }
    // limite simples contra enxurrada de pedidos
    const { rows: n } = await db.query('SELECT count(*)::int AS n FROM usuarios WHERE pendente');
    if (n[0].n >= 200) throw new Erro(429, 'Há pedidos demais aguardando aprovação. Procure o administrador das estatísticas.');
    try {
      const { rows: novo } = await db.query(
        `INSERT INTO usuarios (usuario, nome, posto, unidade, nivel, senha_hash, trocar_senha, ativo, pendente, perm_bprv, perm_ind, perm_anos)
         VALUES ($1,$2,$3,$4,'consulta',$5,false,false,true,'{}','{}','{}') RETURNING id`, [usuario, nome, posto, unidade, hash]);
      await registrar('pedido de acesso', { usuarioId: novo[0].id, usuario, ip, detalhe: `${posto} ${nome} (${unidade})` });
    } catch (e) {
      if (e.code === '23505') throw new Erro(409, 'Já existe um cadastro ou pedido com esse RE.');
      if (e.code === '42703') throw new Erro(500, 'O banco ainda não foi atualizado para pedidos de acesso (sql/04-pedidos.sql).');
      throw e;
    }
    responder(res, 201, { ok: true });
  },

  // Números das estatísticas: só o que a pessoa pode ver (administrador vê tudo)
  'GET /api/estatisticas': async (req, res) => {
    const s = await exigir(req);
    const perm = s.nivel === 'administrador' ? {} : { bprv: s.perm_bprv, indicadores: s.perm_ind, anos: s.perm_anos };
    responder(res, 200, filtrar(perm));
  },

  'POST /api/sair': async (req, res) => {
    await lerJson(req);
    const token = lerCookie(req);
    if (token) {
      const { rows } = await db.query('DELETE FROM sessoes s USING usuarios u WHERE s.token_hash = $1 AND u.id = s.usuario_id RETURNING s.usuario_id, u.usuario', [hashToken(token)]);
      if (rows[0]) await registrar('saída', { usuarioId: rows[0].usuario_id, usuario: rows[0].usuario, ip: ipDe(req) });
    }
    responder(res, 200, { ok: true }, { 'Set-Cookie': cookieSessao('', 0) });
  },

  'GET /api/eu': async (req, res) => {
    const s = await sessao(req);
    if (!s) throw new Erro(401, 'Não conectado.');
    responder(res, 200, { usuario: s.usuario, nome: s.nome, posto: s.posto, unidade: s.unidade, nivel: s.nivel, trocarSenha: s.trocar_senha });
  },

  'POST /api/senha': async (req, res) => {
    const b = await lerJson(req);
    const s = await sessao(req);
    if (!s) throw new Erro(401, 'Sua sessão terminou. Entre novamente.');
    const { rows } = await db.query('SELECT senha_hash FROM usuarios WHERE id = $1', [s.id]);
    if (!(await conferir(String(b.atual || '').slice(0, 200), rows[0].senha_hash))) {
      await registrar('troca de senha recusada', { usuarioId: s.id, usuario: s.usuario, ip: ipDe(req), detalhe: 'senha atual errada' });
      throw new Erro(400, 'A senha atual está errada.');
    }
    const nova = String(b.nova || '');
    const motivo = senhaFraca(nova, s.usuario) || (nova === b.atual ? 'A senha nova precisa ser diferente da atual.' : null);
    if (motivo) throw new Erro(400, motivo);
    await db.query('UPDATE usuarios SET senha_hash = $2, trocar_senha = false, senha_alterada_em = now() WHERE id = $1', [s.id, await gerarHash(nova)]);
    await db.query('DELETE FROM sessoes WHERE usuario_id = $1 AND token_hash <> $2', [s.id, s.token_hash]); // derruba outras sessões
    await registrar('troca de senha', { usuarioId: s.id, usuario: s.usuario, ip: ipDe(req) });
    responder(res, 200, { ok: true });
  },

  // ----- administração (só nível administrador) -----
  'GET /api/usuarios': async (req, res) => {
    await exigir(req, 'administrador');
    const { rows } = await db.query(
      `SELECT id, usuario, nome, posto, unidade, nivel, ativo, pendente, redefinir, trocar_senha, perm_bprv, perm_ind, perm_anos,
              (bloqueado_ate IS NOT NULL AND bloqueado_ate > now()) AS bloqueado, criado_em, ultimo_acesso
         FROM usuarios ORDER BY pendente DESC, ativo DESC, nome`);
    responder(res, 200, { usuarios: rows, niveis: NIVEIS, opcoes: opcoes() });
  },

};

// rotas com número no caminho: /api/usuarios/:id e /api/usuarios/:id/(senha|excluir|aprovar|recusar|permissoes)
// permissões enviadas pela tela (b.permissoes); sem elas, mantém as atuais
function permissoesDe(b, u) {
  if (b.permissoes === undefined) return { bprv: u.perm_bprv, indicadores: u.perm_ind, anos: u.perm_anos };
  try { return limparPermissoes(b.permissoes); } catch { throw new Erro(400, 'Permissões inválidas.'); }
}
const textoPerm = (nivel, p) => nivel === 'administrador' ? 'vê tudo'
  : ['bprv', 'indicadores', 'anos'].map((k) => `${k}: ${p[k] === null ? 'todos' : p[k].length ? p[k].join(',') : 'nenhum'}`).join('; ');

async function rotaUsuario(req, res, id, acao) {
  const adm = await exigir(req, 'administrador');
  const b = await lerJson(req);
  const { rows } = await db.query('SELECT * FROM usuarios WHERE id = $1', [id]);
  const u = rows[0];
  if (!u) throw new Erro(404, 'Pessoa não encontrada.');
  const ip = ipDe(req);

  if (acao === 'excluir') { // apaga o cadastro de vez (o registro de acessos continua guardando o histórico)
    if (u.id === adm.id) throw new Erro(400, 'Você não pode excluir o seu próprio cadastro.');
    if (u.nivel === 'administrador' && u.ativo) {
      const { rows: r } = await db.query(`SELECT count(*)::int AS n FROM usuarios WHERE nivel = 'administrador' AND ativo`);
      if (r[0].n <= 1) throw new Erro(400, 'É preciso manter pelo menos um administrador ativo.');
    }
    if (normUsuario(b.confirmar) !== u.usuario) throw new Erro(400, 'Confirmação não confere: digite o usuário (RE) da pessoa para excluir.');
    try { await db.query('DELETE FROM usuarios WHERE id = $1', [id]); }
    catch (e) {
      if (e.code === '42501') throw new Erro(500, 'O banco ainda não permite excluir: rode a atualização do banco (sql/05-excluir.sql).');
      throw e;
    }
    await registrar('exclusão', { usuarioId: adm.id, usuario: adm.usuario, ip, detalhe: `excluiu ${u.usuario} (${u.posto ? u.posto + ' ' : ''}${u.nome}, ${u.nivel})` });
    return responder(res, 200, { ok: true });
  }

  if (acao === 'aprovar' || acao === 'recusar') {
    if (!u.pendente) throw new Erro(400, 'Esta pessoa não tem pedido aguardando aprovação.');
    if (acao === 'recusar') {
      if (u.ultimo_acesso) { // já tinha acesso e pediu senha nova: recusar = fica desativado
        await db.query('UPDATE usuarios SET pendente = false, ativo = false WHERE id = $1', [id]);
      } else {
        await db.query('DELETE FROM usuarios WHERE id = $1', [id]);
      }
      await registrar('pedido recusado', { usuarioId: adm.id, usuario: adm.usuario, ip, detalhe: `recusou ${u.usuario} (${u.posto ? u.posto + ' ' : ''}${u.nome})` });
      return responder(res, 200, { ok: true });
    }
    const nivel = b.nivel !== undefined ? b.nivel : u.nivel;
    if (!NIVEIS.includes(nivel)) throw new Erro(400, 'Nível de acesso inválido.');
    const p = permissoesDe(b, u);
    await db.query(`UPDATE usuarios SET pendente = false, ativo = true, nivel = $2, criado_por = coalesce(criado_por, $3),
                      perm_bprv = $4, perm_ind = $5, perm_anos = $6 WHERE id = $1`, [id, nivel, adm.id, p.bprv, p.indicadores, p.anos]);
    await registrar('pedido aprovado', { usuarioId: adm.id, usuario: adm.usuario, ip, detalhe: `aprovou ${u.usuario} (${nivel}; ${textoPerm(nivel, p)})` });
    return responder(res, 200, { ok: true });
  }

  if (acao === 'permissoes') { // o que a pessoa de nível "consulta" pode ver
    const p = permissoesDe(b, u);
    await db.query('UPDATE usuarios SET perm_bprv = $2, perm_ind = $3, perm_anos = $4 WHERE id = $1', [id, p.bprv, p.indicadores, p.anos]);
    await registrar('permissões alteradas', { usuarioId: adm.id, usuario: adm.usuario, ip, detalhe: `${u.usuario}: ${textoPerm(u.nivel, p)}` });
    return responder(res, 200, { ok: true });
  }

  if (acao === 'senha') { // esqueceu a senha ou foi bloqueado: libera o "Solicitar acesso" para criar uma senha nova
    if (u.id === adm.id) throw new Erro(400, 'Para trocar a sua própria senha use "Trocar minha senha".');
    await db.query('UPDATE usuarios SET redefinir = true WHERE id = $1', [id]);
    await registrar('senha nova liberada', { usuarioId: adm.id, usuario: adm.usuario, ip, detalhe: `liberou senha nova para ${u.usuario}` });
    return responder(res, 200, { ok: true });
  }

  // alterar nome, posto, unidade, nível ou ativo
  const novo = {
    nome: b.nome !== undefined ? texto(b.nome, 120) : u.nome,
    posto: b.posto !== undefined ? texto(b.posto, 40) || null : u.posto,
    unidade: b.unidade !== undefined ? texto(b.unidade, 60) || null : u.unidade,
    nivel: b.nivel !== undefined ? b.nivel : u.nivel,
    ativo: b.ativo !== undefined ? b.ativo === true : u.ativo,
  };
  if (novo.nome.length < 3) throw new Erro(400, 'Informe o nome.');
  if (u.pendente) throw new Erro(400, 'Aprove ou recuse o pedido antes de alterar o cadastro.');
  if (!NIVEIS.includes(novo.nivel)) throw new Erro(400, 'Nível de acesso inválido.');
  if (u.id === adm.id && (!novo.ativo || novo.nivel !== 'administrador')) throw new Erro(400, 'Você não pode desativar nem rebaixar o seu próprio acesso.');
  if (u.nivel === 'administrador' && u.ativo && (!novo.ativo || novo.nivel !== 'administrador')) {
    const { rows: r } = await db.query(`SELECT count(*)::int AS n FROM usuarios WHERE nivel = 'administrador' AND ativo`);
    if (r[0].n <= 1) throw new Erro(400, 'É preciso manter pelo menos um administrador ativo.');
  }
  await db.query('UPDATE usuarios SET nome=$2, posto=$3, unidade=$4, nivel=$5, ativo=$6 WHERE id=$1',
    [id, novo.nome, novo.posto, novo.unidade, novo.nivel, novo.ativo]);
  if (!novo.ativo || novo.nivel !== u.nivel) await db.query('DELETE FROM sessoes WHERE usuario_id = $1', [id]);
  const mud = ['nome', 'posto', 'unidade', 'nivel', 'ativo'].filter((k) => novo[k] !== u[k]).map((k) => `${k}: ${u[k]} → ${novo[k]}`).join('; ');
  await registrar('alteração de cadastro', { usuarioId: adm.id, usuario: adm.usuario, ip, detalhe: `${u.usuario}: ${mud || 'sem mudança'}` });
  responder(res, 200, { ok: true });
}

async function rotaRegistro(req, res, url) {
  await exigir(req, 'administrador');
  const limite = Math.min(500, Math.max(1, Number(url.searchParams.get('limite')) || 200));
  const { rows } = await db.query(
    `SELECT r.quando, r.acao, coalesce(u.usuario, r.usuario) AS usuario, host(r.ip) AS ip, r.detalhe
       FROM registro r LEFT JOIN usuarios u ON u.id = r.usuario_id ORDER BY r.quando DESC LIMIT $1`, [limite]);
  responder(res, 200, { registro: rows });
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    const chave = `${req.method} ${url.pathname}`;
    if (rotas[chave]) return await rotas[chave](req, res, url);
    if (chave === 'GET /api/registro') return await rotaRegistro(req, res, url);
    const m = url.pathname.match(/^\/api\/usuarios\/(\d{1,12})(?:\/(senha|excluir|aprovar|recusar|permissoes))?$/);
    if (m && req.method === 'POST') return await rotaUsuario(req, res, Number(m[1]), m[2] || 'alterar');
    throw new Erro(404, 'Endereço não encontrado.');
  } catch (e) {
    if (e instanceof Erro) return responder(res, e.status, { erro: e.message });
    console.error('[erro]', e);
    responder(res, 500, { erro: 'Erro interno. Tente de novo em instantes.' });
  }
});
servidor.requestTimeout = 15000;
servidor.headersTimeout = 10000;
servidor.listen(cfg.porta, cfg.host, () => console.log(`API de Estatísticas em http://${cfg.host}:${cfg.porta} (cookie seguro: ${cfg.cookieSeguro ? 'sim' : 'NÃO — só sem HTTPS'})`));

// limpeza periódica de sessões vencidas
setInterval(() => db.query('DELETE FROM sessoes WHERE expira_em < now()').catch(() => {}), 3600000).unref();
