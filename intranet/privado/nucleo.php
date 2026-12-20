<?php
// Núcleo da área restrita (login e estatísticas) — versão PHP + MySQL para o servidor da intranet.
// Este arquivo só define funções: aberto direto pelo navegador, não faz nada.
declare(strict_types=1);
if (!defined('CPRV')) { http_response_code(404); exit; }

final class ErroApi extends Exception {
    public int $status;
    public function __construct(int $status, string $msg) { parent::__construct($msg); $this->status = $status; }
}

// ---------- configuração ----------
function cfg(?string $chave = null) {
    static $c = null;
    if ($c === null) {
        $arq = __DIR__ . '/config.php';
        if (!is_file($arq)) throw new ErroApi(500, 'Área restrita ainda não configurada (falta privado/config.php).');
        $lido = require $arq;
        $c = array_merge([
            'db_host' => 'localhost', 'db_porta' => 3306, 'db_nome' => 'cprv', 'db_usuario' => '', 'db_senha' => '',
            'base' => '/',                 // endereço do site no servidor, ex.: /unidades/cprv/
            'cookie_seguro' => true,       // exige HTTPS; false só para testar no próprio computador
            'sessao_horas' => 8,           // tempo máximo de uma sessão
            'inativa_min' => 30,           // sai sozinho depois de X minutos parado
            'tentativas' => 5, 'bloqueio_min' => 15,
            'ip_do_proxy' => false,        // true se o servidor estiver atrás de um proxy que manda X-Real-IP / X-Forwarded-For
        ], is_array($lido) ? $lido : []);
    }
    return $chave === null ? $c : ($c[$chave] ?? null);
}

// Autenticação ISOLADA por área: entrar nas Estatísticas não abre os BI Reservados (e vice-versa).
// Cada área tem o próprio cookie e a própria sessão no banco (coluna cprv_sessoes.area).
const COOKIES = ['estatisticas' => 'cprv_sessao', 'reservados' => 'cprv_reservados'];
const NOME_AREA = ['estatisticas' => 'Estatísticas', 'reservados' => 'BI Reservados'];
// Nível de cada cadastro (na tabela da sua área):
//   mestre        -> o dono do sistema (só o RE 1234567). Gravado direto no banco; ninguém altera, desativa nem exclui.
//   administrador -> vê todos e mexe em administradores e consultas (nunca no mestre)
//   consulta      -> só vê e tira relatório
const NIVEIS = ['administrador', 'consulta'];          // o que se pode escolher no painel (mestre nunca)
const NIVEIS_VALIDOS = ['mestre', 'administrador', 'consulta'];
function gerencia(array $s): bool { return in_array($s['nivel'], ['mestre', 'administrador'], true); }
const SECOES = ['estatisticas', 'reservados']; // o que se pode pedir em "Solicitar acesso"
// Cada área tem as PRÓPRIAS tabelas (cadastro, sessões e registro): uma conta das Estatísticas não existe nos BI Reservados
// e vice-versa. A mesma pessoa pode ter as duas (até com o mesmo RE e a mesma senha), mas são registros independentes.
const TABELAS = [
    'estatisticas' => ['u' => 'cprv_usuarios', 's' => 'cprv_sessoes', 'r' => 'cprv_registro'],
    'reservados' => ['u' => 'cprv_res_usuarios', 's' => 'cprv_res_sessoes', 'r' => 'cprv_res_registro'],
];
/** Área deste pedido: definida UMA vez (roteamento da API ou guarda da página); depois não muda. */
function area_atual(?string $nova = null): string {
    static $area = null;
    if ($nova !== null) {
        if (!isset(TABELAS[$nova])) throw new ErroApi(400, 'Área inválida.');
        if ($area !== null && $area !== $nova) throw new ErroApi(400, 'Área inválida.');
        $area = $nova;
    }
    if ($area === null) throw new ErroApi(500, 'Área não definida.');
    return $area;
}
function tab_u(): string { return TABELAS[area_atual()]['u']; }
function tab_s(): string { return TABELAS[area_atual()]['s']; }
function tab_r(): string { return TABELAS[area_atual()]['r']; }

// ---------- banco (mysqli, sempre com parâmetros: nunca junta texto do usuário no SQL) ----------
function db(): mysqli {
    static $con = null;
    if ($con === null) {
        mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
        // O MySQL da intranet às vezes recusa por um instante (troca de servidor no cluster): tenta 3 vezes antes de desistir.
        for ($tentativa = 1; ; $tentativa++) {
            try {
                // espera no máximo 3 s por tentativa (sem isso, um banco travado segura a página até o servidor desistir)
                $con = mysqli_init();
                $con->options(MYSQLI_OPT_CONNECT_TIMEOUT, 3);
                $con->real_connect((string) cfg('db_host'), (string) cfg('db_usuario'), (string) cfg('db_senha'), (string) cfg('db_nome'), (int) cfg('db_porta'));
                break;
            } catch (mysqli_sql_exception $e) {
                $con = null; // não reaproveita uma conexão que falhou
                error_log("[cprv] banco (tentativa $tentativa): " . $e->getMessage());
                if ($tentativa >= 3) throw new ErroApi(503, 'O banco de dados está fora do ar. Avise o administrador do site.');
                usleep(400000);
            }
        }
        $con->set_charset('utf8mb4');
        $con->query("SET time_zone = '+00:00'"); // datas gravadas em UTC
    }
    return $con;
}

/** Executa SQL com parâmetros. SELECT devolve as linhas; o resto devolve o nº de linhas afetadas. */
function q(string $sql, array $p = []) {
    $st = db()->prepare($sql);
    if ($p) {
        $tipos = '';
        foreach ($p as $v) $tipos .= is_int($v) ? 'i' : (is_float($v) ? 'd' : 's');
        $st->bind_param($tipos, ...$p);
    }
    $st->execute();
    $r = $st->get_result();
    if ($r === false) { $n = $st->affected_rows; $st->close(); return $n; }
    $linhas = $r->fetch_all(MYSQLI_ASSOC);
    $st->close();
    return $linhas;
}
function q1(string $sql, array $p = []): ?array { $r = q($sql, $p); return $r[0] ?? null; }

// ---------- HTTP ----------
function cabecalhos_seguranca(): void {
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
}

function responder(int $status, $corpo = null): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    cabecalhos_seguranca();
    if ($corpo !== null) echo json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Área pedida pelo navegador (?a=estatisticas|reservados); sem nada, Estatísticas. */
function area_pedida(): string {
    $a = $_GET['a'] ?? 'estatisticas';
    if (!is_string($a) || !isset(COOKIES[$a])) throw new ErroApi(400, 'Área inválida.');
    return $a;
}
/** O cadastro (na tabela da área) permite entrar? */
function tem_acesso_area(array $u): bool { return in_array($u['nivel'], NIVEIS_VALIDOS, true); }

function ler_cookie(string $area): ?string {
    $t = $_COOKIE[COOKIES[$area]] ?? null;
    return is_string($t) && $t !== '' && strlen($t) <= 100 ? $t : null;
}

function gravar_cookie(string $area, string $token, int $segundos): void {
    setcookie(COOKIES[$area], $token, [
        'expires' => $segundos > 0 ? time() + $segundos : time() - 3600,
        'path' => (string) cfg('base'),
        'secure' => (bool) cfg('cookie_seguro'),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function ip_cliente(): ?string {
    $ip = '';
    if (cfg('ip_do_proxy')) {
        $ip = (string) ($_SERVER['HTTP_X_REAL_IP'] ?? '');
        if ($ip === '' && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) $ip = trim(explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
    }
    if ($ip === '') $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $ip = preg_replace('/^::ffff:/', '', $ip);
    return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : null;
}

/** Corpo JSON do pedido, com proteção contra uso a partir de outro site (CSRF): só JSON, só do mesmo endereço. */
function ler_json(int $max = 8192): array {
    if (!preg_match('#^application/json\b#i', (string) ($_SERVER['CONTENT_TYPE'] ?? ''))) throw new ErroApi(415, 'Formato inválido.');
    conferir_origem();
    $txt = file_get_contents('php://input', false, null, 0, $max + 1);
    if ($txt === false) $txt = '';
    if (strlen($txt) > $max) throw new ErroApi(413, 'Dados grandes demais.');
    if (trim($txt) === '') return [];
    $j = json_decode($txt, true);
    if (!is_array($j)) throw new ErroApi(400, 'Dados inválidos.');
    return $j;
}
/** O pedido veio deste mesmo site? (barra pedidos feitos a partir de outra página: CSRF) */
function conferir_origem(): void {
    $sfs = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? null;
    if ($sfs !== null && $sfs !== 'same-origin') throw new ErroApi(403, 'Origem não permitida.');
    $origem = $_SERVER['HTTP_ORIGIN'] ?? null;
    if ($origem !== null) {
        $o = parse_url((string) $origem);
        $host = ($o['host'] ?? '') . (isset($o['port']) ? ':' . $o['port'] : '');
        if ($host === '' || strcasecmp($host, (string) ($_SERVER['HTTP_HOST'] ?? '')) !== 0) throw new ErroApi(403, 'Origem não permitida.');
    }
}

function texto($v, int $max): string {
    if (!is_string($v)) return '';
    $t = trim((string) preg_replace('/\s+/u', ' ', $v));
    return mb_substr($t, 0, $max, 'UTF-8');
}
/** RE com ou sem hífen/ponto é o mesmo usuário: 123456-7 = 1234567 = 123.456-7 */
function norm_usuario($v): string {
    $u = mb_strtolower(texto($v, 40), 'UTF-8');
    return preg_match('/^[0-9][0-9.\-]*[0-9x]$/', $u) ? str_replace(['.', '-'], '', $u) : $u;
}

function registrar(string $acao, array $o = [], ?string $area = null): void {
    try {
        q('INSERT INTO ' . ($area !== null ? TABELAS[$area]['r'] : tab_r()) . ' (acao, usuario_id, usuario, ip, detalhe) VALUES (?, ?, ?, ?, ?)',
          [$acao, $o['usuario_id'] ?? null, $o['usuario'] ?? null, $o['ip'] ?? null, isset($o['detalhe']) ? mb_substr((string) $o['detalhe'], 0, 500) : null]);
    } catch (Throwable $e) { error_log('[cprv] registro: ' . $e->getMessage()); }
}

// ---------- senhas ----------
// Argon2id quando o PHP do servidor tiver; senão bcrypt (custo 12) sobre um resumo SHA-384 da senha
// (o bcrypt só lê 72 bytes; o resumo deixa senhas longas valendo inteiras). A senha nunca é gravada.
/** Senha provisória gerada pelo administrador: 12 caracteres sem os que se confundem (0/O, 1/l/I), com letras e números. */
function senha_provisoria(): string {
    $letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'; $nums = '23456789'; $todos = $letras . $nums;
    do {
        $s = '';
        for ($i = 0; $i < 12; $i++) $s .= $todos[random_int(0, strlen($todos) - 1)];
    } while (!preg_match('/[a-zA-Z]/', $s) || !preg_match('/[0-9]/', $s));
    return $s;
}
function gerar_hash(string $senha): string {
    $senha = normalizar_senha($senha);
    if (defined('PASSWORD_ARGON2ID')) return password_hash($senha, PASSWORD_ARGON2ID);
    return 'b$' . password_hash(base64_encode(hash('sha384', $senha, true)), PASSWORD_BCRYPT, ['cost' => 12]);
}
function conferir(string $senha, string $gravado): bool {
    $senha = normalizar_senha($senha);
    if (strncmp($gravado, 'b$', 2) === 0) return password_verify(base64_encode(hash('sha384', $senha, true)), substr($gravado, 2));
    return password_verify($senha, $gravado);
}
/** Confere contra um hash qualquer quando o usuário não existe: a resposta leva o mesmo tempo. */
function conferir_falso(string $senha): void {
    static $falso = null;
    $falso ??= gerar_hash(bin2hex(random_bytes(12)));
    conferir($senha, $falso);
}
function normalizar_senha(string $s): string {
    return class_exists('Normalizer') ? (string) Normalizer::normalize($s, Normalizer::FORM_KC) : $s;
}
/** Regras para senha nova. Devolve o motivo da recusa ou null. */
function senha_fraca($nova, string $usuario = ''): ?string {
    if (!is_string($nova) || mb_strlen($nova, 'UTF-8') < 10) return 'A senha precisa ter pelo menos 10 caracteres.';
    if (mb_strlen($nova, 'UTF-8') > 128) return 'A senha pode ter no máximo 128 caracteres.';
    if (!preg_match('/\p{L}/u', $nova) || !preg_match('/\d/', $nova)) return 'Use letras e números na senha.';
    if ($usuario !== '' && mb_stripos($nova, $usuario, 0, 'UTF-8') !== false) return 'A senha não pode conter o seu usuário.';
    if (preg_match('/^(.)\1+$/u', $nova) || preg_match('/^(0123456789|1234567890|abcdefghij)/i', $nova)) return 'Senha fácil demais. Escolha outra.';
    return null;
}
function novo_token(): string { return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '='); }
function hash_token(string $t): string { return hash('sha256', $t, true); }

// ---------- sessão ----------
function sessao(string $area): ?array {
    area_atual($area);
    $token = ler_cookie($area);
    if ($token === null) return null;
    $h = hash_token($token);
    $s = q1('SELECT s.token_hash, s.ultimo_uso, TIMESTAMPDIFF(SECOND, s.ultimo_uso, NOW()) AS parado,
                    u.id, u.usuario, u.nome, u.posto, u.unidade, u.nivel, u.trocar_senha, u.perm_bprv, u.perm_ind, u.perm_anos
               FROM ' . tab_s() . ' s JOIN ' . tab_u() . ' u ON u.id = s.usuario_id
              WHERE s.token_hash = ? AND s.expira_em > NOW() AND u.ativo = 1 AND u.pendente = 0
                AND s.ultimo_uso > NOW() - INTERVAL ? MINUTE', [$h, (int) cfg('inativa_min')]);
    if (!$s) return null;
    $s['area'] = $area;
    if ((int) $s['parado'] > 60) q('UPDATE ' . tab_s() . ' SET ultimo_uso = NOW() WHERE token_hash = ?', [$h]);
    $s['id'] = (int) $s['id'];
    $s['trocar_senha'] = (bool) $s['trocar_senha'];
    if (!tem_acesso_area($s)) return null;
    return $s;
}
// administrador só da área em que entrou (cada área tem a própria tabela de cadastro)
function admin_estatisticas(array $s): bool { return ($s['area'] ?? '') === 'estatisticas' && gerencia($s); }
function admin_reservados(array $s): bool { return ($s['area'] ?? '') === 'reservados' && gerencia($s); }
/** Administrador da área em que entrou (abre "Pessoas com acesso" só das contas dessa área). */
function exigir_admin(): array {
    $s = exigir(area_pedida());
    if (!gerencia($s)) throw new ErroApi(403, 'Seu nível de acesso não permite esta ação.');
    return $s;
}
function exigir(string $area, ?string $nivel = null): array {
    $s = sessao($area);
    if (!$s) throw new ErroApi(401, 'Sua sessão terminou. Entre novamente.');
    if ($s['trocar_senha']) throw new ErroApi(403, 'Crie sua senha nova antes de continuar.');
    if ($nivel !== null && $s['nivel'] !== $nivel) throw new ErroApi(403, 'Seu nível de acesso não permite esta ação.');
    return $s;
}

// ---------- permissões (colunas JSON: NULL = tudo, [] = nada) ----------
function lista_json(?string $v): ?array {
    if ($v === null) return null;
    $a = json_decode($v, true);
    return is_array($a) ? array_values($a) : [];
}
function json_ou_null(?array $v): ?string { return $v === null ? null : json_encode(array_values($v), JSON_UNESCAPED_UNICODE); }
