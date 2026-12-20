<?php
// API da área restrita de Estatísticas (PHP + MySQL).
// Todos os pedidos chegam aqui: api/index.php?r=<rota>
//   GET  eu | estatisticas | usuarios | registro | verificar | reservados | reservado&id=<código> | reservados-busca
//        arquivo&id=<n> | arquivos-publicos | arquivos-busca | arquivos-lixeira&s=<seção>
//        arquivos-docs | planilhas | planilhas-detalhe&id=<n> | planilhas-arquivo&id=<n>
//   POST arquivos-enviar (multipart) | arquivos-excluir | arquivos-restaurar
//   POST planilhas-enviar (multipart) | planilhas-excluir | planilhas-restaurar
//   POST entrar | solicitar | sair | senha | usuarios/<id>[/senha|excluir|aprovar|recusar|permissoes|reservados]
declare(strict_types=1);
define('CPRV', true);
require __DIR__ . '/../privado/nucleo.php';
require __DIR__ . '/../privado/dados.php';
require __DIR__ . '/../privado/reservados.php';
require __DIR__ . '/../privado/planilhas.php';
require __DIR__ . '/../privado/arquivos.php';

function rota_entrar(): void {
    $b = ler_json();
    $usuario = norm_usuario($b['usuario'] ?? '');
    $senha = is_string($b['senha'] ?? null) ? mb_substr($b['senha'], 0, 200) : '';
    $ip = ip_cliente();
    $max = (int) cfg('tentativas'); $min = (int) cfg('bloqueio_min');
    $recusa = "Usuário ou senha inválidos. Após $max erros seguidos o acesso fica bloqueado por $min minutos.";
    if ($usuario === '' || $senha === '') throw new ErroApi(401, $recusa);
    $u = q1('SELECT *, (bloqueado_ate IS NOT NULL AND bloqueado_ate > NOW()) AS bloqueado FROM ' . tab_u() . ' WHERE usuario = ?', [$usuario]);
    if (!$u || (!$u['ativo'] && !$u['pendente'])) {
        conferir_falso($senha);
        registrar('entrada recusada', ['usuario' => $usuario, 'ip' => $ip, 'detalhe' => $u ? 'inativo' : 'usuário inexistente']);
        throw new ErroApi(401, $recusa);
    }
    $id = (int) $u['id'];
    if ($u['bloqueado']) {
        conferir_falso($senha);
        registrar('entrada recusada', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => 'bloqueado']);
        throw new ErroApi(401, $recusa);
    }
    if (!conferir($senha, $u['senha_hash'])) {
        $t = (int) $u['tentativas'] + 1;
        if ($t >= $max) {
            q('UPDATE ' . tab_u() . ' SET tentativas = 0, bloqueado_ate = NOW() + INTERVAL ? MINUTE WHERE id = ?', [$min, $id]);
            registrar('bloqueio', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => "$t senhas erradas"]);
        } else {
            q('UPDATE ' . tab_u() . ' SET tentativas = ? WHERE id = ?', [$t, $id]);
            registrar('entrada recusada', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => 'senha errada']);
        }
        throw new ErroApi(401, $recusa);
    }
    if ($u['trocar_senha'] && q1('SELECT (senha_alterada_em < NOW() - INTERVAL 24 HOUR) AS vencida FROM ' . tab_u() . ' WHERE id = ?', [$id])['vencida']) {
        registrar('entrada recusada', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => 'senha provisória vencida']);
        throw new ErroApi(401, 'Sua senha provisória venceu (vale 24 horas). Peça outra ao administrador da sua área.');
    }
    if ($u['pendente']) { // senha certa, mas o pedido ainda não foi aprovado
        q('UPDATE ' . tab_u() . ' SET tentativas = 0 WHERE id = ?', [$id]);
        registrar('entrada recusada', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => 'pedido aguardando aprovação']);
        throw new ErroApi(403, 'Seu pedido de acesso ainda aguarda a aprovação de um administrador.');
    }
    $area = area_atual(); // a conta procurada é a da tabela DESTA área
    if (!tem_acesso_area($u)) {
        registrar('entrada recusada', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => 'sem nível de acesso']);
        throw new ErroApi(401, $recusa);
    }
    $token = novo_token();
    q('UPDATE ' . tab_u() . ' SET tentativas = 0, bloqueado_ate = NULL, ultimo_acesso = NOW() WHERE id = ?', [$id]);
    q('INSERT INTO ' . tab_s() . ' (token_hash, usuario_id, expira_em, ip, navegador) VALUES (?, ?, NOW() + INTERVAL ? HOUR, ?, ?)',
      [hash_token($token), $id, (int) cfg('sessao_horas'), $ip, texto($_SERVER['HTTP_USER_AGENT'] ?? '', 200)]);
    q('DELETE FROM ' . tab_s() . ' WHERE expira_em < NOW()');
    registrar('entrada', ['usuario_id' => $id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => NOME_AREA[$area]]);
    gravar_cookie($area, $token, (int) cfg('sessao_horas') * 3600);
    responder(200, ['nome' => $u['nome'], 'nivel' => $u['nivel'], 'trocarSenha' => (bool) $u['trocar_senha']]);
}

// Pedido de acesso: o próprio policial informa os dados e cria a senha; fica pendente até um administrador aprovar.
// Se marcar as duas áreas, vira um cadastro em cada tabela (mesmo RE e mesma senha, mas independentes).
function rota_solicitar(): void {
    $b = ler_json();
    $usuario = norm_usuario($b['usuario'] ?? '');
    $nome = texto($b['nome'] ?? '', 120); $posto = texto($b['posto'] ?? '', 40); $unidade = texto($b['unidade'] ?? '', 60);
    $senha = is_string($b['senha'] ?? null) ? $b['senha'] : '';
    $ip = ip_cliente();
    if (!preg_match('/^[0-9]{5,10}x?$/', $usuario)) throw new ErroApi(400, 'Informe o seu RE (só números, com ou sem hífen).');
    if (mb_strlen($nome) < 3) throw new ErroApi(400, 'Informe o seu nome completo.');
    if ($posto === '') throw new ErroApi(400, 'Informe o seu posto/graduação.');
    if ($unidade === '') throw new ErroApi(400, 'Informe a sua unidade.');
    // o que a pessoa quer acessar (só informa o administrador; quem decide o acesso é ele)
    $quer = array_values(array_intersect(SECOES, is_array($b['quer'] ?? null) ? $b['quer'] : []));
    if (!$quer) throw new ErroApi(400, 'Marque o que você precisa acessar: Estatísticas e/ou Boletins Internos Reservados.');
    if ($m = senha_fraca($senha, $usuario)) throw new ErroApi(400, $m);
    $hash = gerar_hash($senha);
    // um cadastro SEPARADO em cada área pedida (tabelas diferentes); cada um espera o administrador daquela área
    $criados = []; $ja = [];
    foreach ($quer as $a) {
        $t = TABELAS[$a]['u'];
        if (q1("SELECT id FROM $t WHERE usuario = ?", [$usuario])) { $ja[] = $a; continue; }
        if ((int) q1("SELECT COUNT(*) AS n FROM $t WHERE pendente = 1")['n'] >= 200) throw new ErroApi(429, 'Há pedidos demais aguardando aprovação. Procure o administrador.');
        try {
            q("INSERT INTO $t (usuario, nome, posto, unidade, nivel, senha_hash, trocar_senha, ativo, pendente, perm_bprv, perm_ind, perm_anos)
               VALUES (?, ?, ?, ?, 'consulta', ?, 0, 0, 1, '[]', '[]', '[]')", [$usuario, $nome, $posto, $unidade, $hash]);
        } catch (mysqli_sql_exception $e) {
            if ($e->getCode() === 1062) { $ja[] = $a; continue; }
            throw $e;
        }
        registrar('pedido de acesso', ['usuario_id' => db()->insert_id, 'usuario' => $usuario, 'ip' => $ip, 'detalhe' => "$posto $nome ($unidade)"], $a);
        $criados[] = $a;
    }
    $nomes = fn (array $l) => implode(' e ', array_map(fn ($a) => NOME_AREA[$a], $l));
    if (!$criados) throw new ErroApi(409, 'Você já tem cadastro ou pedido em ' . $nomes($ja) . '. Se esqueceu a senha, procure o administrador dessa área.');
    responder(201, ['ok' => true, 'criados' => $nomes($criados), 'ja' => $ja ? $nomes($ja) : '']);
}

function rota_estatisticas(): void {
    $s = exigir('estatisticas');
    $perm = gerencia($s) ? [] : ['bprv' => lista_json($s['perm_bprv']), 'indicadores' => lista_json($s['perm_ind']), 'anos' => lista_json($s['perm_anos'])];
    responder(200, filtrar($perm));
}

function rota_sair(): void {
    ler_json();
    $area = area_pedida(); // sai só desta área
    $token = ler_cookie($area);
    if ($token !== null) {
        $h = hash_token($token);
        $u = q1('SELECT s.usuario_id, u.usuario FROM ' . tab_s() . ' s JOIN ' . tab_u() . ' u ON u.id = s.usuario_id WHERE s.token_hash = ?', [$h]);
        q('DELETE FROM ' . tab_s() . ' WHERE token_hash = ?', [$h]);
        if ($u) registrar('saída', ['usuario_id' => (int) $u['usuario_id'], 'usuario' => $u['usuario'], 'ip' => ip_cliente(), 'detalhe' => NOME_AREA[$area]]);
    }
    gravar_cookie($area, '', 0);
    responder(200, ['ok' => true]);
}

function rota_eu(): void {
    $s = sessao(area_pedida());
    if (!$s) throw new ErroApi(401, 'Não conectado.');
    responder(200, ['usuario' => $s['usuario'], 'nome' => $s['nome'], 'posto' => $s['posto'], 'unidade' => $s['unidade'], 'nivel' => $s['nivel'], 'trocarSenha' => $s['trocar_senha'],
                    'adminEstatisticas' => admin_estatisticas($s), 'adminReservados' => admin_reservados($s), 'area' => $s['area']]);
}

function rota_senha(): void {
    $b = ler_json();
    $s = sessao(area_pedida());
    if (!$s) throw new ErroApi(401, 'Sua sessão terminou. Entre novamente.');
    $u = q1('SELECT senha_hash FROM ' . tab_u() . ' WHERE id = ?', [$s['id']]);
    $atual = is_string($b['atual'] ?? null) ? mb_substr($b['atual'], 0, 200) : '';
    if (!conferir($atual, $u['senha_hash'])) {
        registrar('troca de senha recusada', ['usuario_id' => $s['id'], 'usuario' => $s['usuario'], 'ip' => ip_cliente(), 'detalhe' => 'senha atual errada']);
        throw new ErroApi(400, 'A senha atual está errada.');
    }
    $nova = is_string($b['nova'] ?? null) ? $b['nova'] : '';
    $m = senha_fraca($nova, $s['usuario']) ?? ($nova === $atual ? 'A senha nova precisa ser diferente da atual.' : null);
    if ($m) throw new ErroApi(400, $m);
    q('UPDATE ' . tab_u() . ' SET senha_hash = ?, trocar_senha = 0, senha_alterada_em = NOW() WHERE id = ?', [gerar_hash($nova), $s['id']]);
    q('DELETE FROM ' . tab_s() . ' WHERE usuario_id = ? AND token_hash <> ?', [$s['id'], $s['token_hash']]); // derruba outras sessões
    registrar('troca de senha', ['usuario_id' => $s['id'], 'usuario' => $s['usuario'], 'ip' => ip_cliente()]);
    responder(200, ['ok' => true]);
}

// Usado pela página protegida (privado/guarda.php) e pelo modo de desenvolvimento.
function rota_verificar(): void {
    $s = sessao(area_pedida());
    if (!$s || $s['trocar_senha']) responder(401);
    $nivel = $_GET['nivel'] ?? null;
    if ($nivel !== null && !($nivel === 'administrador' && (admin_estatisticas($s) || admin_reservados($s)))) responder(403);
    responder(204);
}

// ----- Boletins Internos Reservados (confidencial) -----
const SEM_RESERVADOS = 'Você não tem autorização para os Boletins Internos Reservados. Peça a um administrador dos Boletins Reservados para liberar o seu acesso.';

function rota_reservados(): void {
    $s = exigir('reservados');
    if (!pode_reservados($s)) throw new ErroApi(403, SEM_RESERVADOS);
    // acervo publicado + enviados pelo site (código "e<n>"), sem o que está na Lixeira
    responder(200, ['anos' => arq_lista_completa('reservados', fn (int $id) => 'e' . $id), 'gestor' => gerencia($s), 'mestre' => $s['nivel'] === 'mestre']);
}

// Busca por palavra dentro do texto dos reservados. O navegador manda as palavras já sem acento e em minúsculas.
function rota_reservados_busca(): void {
    $s = exigir('reservados');
    if (!pode_reservados($s)) throw new ErroApi(403, SEM_RESERVADOS);
    $q = is_string($_GET['q'] ?? null) ? $_GET['q'] : '';
    $termos = array_values(array_unique(array_filter(explode(' ', $q), fn ($t) => preg_match('/^[a-z0-9]{3,25}$/', $t) === 1)));
    if (!$termos) throw new ErroApi(400, 'Digite uma palavra com pelo menos 3 letras.');
    if (count($termos) > 8) throw new ErroApi(400, 'Use no máximo 8 palavras.');
    $ocultos = arq_ocultos('reservados');
    $ids = array_values(array_filter(reservados_buscar($termos), fn ($id) => !isset($ocultos[$id])));
    foreach (arq_buscar('reservados', $termos) as $e) $ids[] = 'e' . $e;
    responder(200, ['ids' => $ids, 'termos' => $termos]);
}

// Abre o PDF numa aba nova. Sem sessão, manda para a tela de entrar (e volta para a lista depois).
function rota_reservado(): void {
    $s = sessao('reservados');
    if (!$s || $s['trocar_senha']) {
        header('Cache-Control: no-store');
        header('Location: ' . rtrim((string) cfg('base'), '/') . '/entrar/?volta=' . rawurlencode('/documentos/secretaria/reservados/?a=reservados'), true, 302);
        exit;
    }
    $id = is_string($_GET['id'] ?? null) ? $_GET['id'] : '';
    $quem = ['usuario_id' => $s['id'], 'usuario' => $s['usuario'], 'ip' => ip_cliente()];
    if (!pode_reservados($s)) {
        registrar('reservado recusado', $quem + ['detalhe' => 'sem autorização; código ' . substr(preg_replace('/[^a-f0-9]/', '', $id), 0, 32)]);
        throw new ErroApi(403, SEM_RESERVADOS);
    }
    if (preg_match('/^e(\d{1,10})$/', $id, $m)) { // enviado pelo site
        $l = q1("SELECT id, secao, chave, ano, numero, COALESCE(extra, '') AS extra, excluido_em FROM cprv_arquivos WHERE id = ? AND secao = 'reservados' AND origem = 'enviado'", [(int) $m[1]]);
        if (!$l || ($l['excluido_em'] !== null && $s['nivel'] !== 'mestre')) throw new ErroApi(404, 'Boletim não encontrado.');
        registrar($l['excluido_em'] !== null ? 'lixeira: arquivo aberto' : 'reservado aberto', $quem + ['detalhe' => arq_rotulo('reservados', $l['ano'], $l['numero'], $l['extra'])]);
        arq_entregar($l);
    }
    $b = reservado_achar($id);
    if (!$b) throw new ErroApi(404, 'Boletim não encontrado.');
    $naLixeira = isset(arq_ocultos('reservados')[$id]);
    if ($naLixeira && $s['nivel'] !== 'mestre') throw new ErroApi(404, 'Boletim não encontrado.');
    $num = ltrim($b['num'], '0') ?: '0';
    registrar($naLixeira ? 'lixeira: arquivo aberto' : 'reservado aberto', $quem + ['detalhe' => "BI Reservado nº $num/{$b['ano']}" . ($b['extra'] !== '' ? " ({$b['extra']})" : '')]);
    $arquivo = 'BI-Reservado-' . preg_replace('/[^0-9A-Za-z]/', '', $b['num']) . '-' . preg_replace('/[^0-9]/', '', $b['ano'])
        . ($b['extra'] !== '' ? '-anexo' : '') . '.pdf';
    reservado_enviar($id, $arquivo);
}

// ----- Arquivos enviados pelo site: envio, troca, exclusão e Lixeira (privado/arquivos.php) -----
const URL_ARQ = '/api/index.php?r=arquivo&id=';

function termos_busca(): array {
    $q = is_string($_GET['q'] ?? null) ? $_GET['q'] : '';
    $termos = array_values(array_unique(array_filter(explode(' ', $q), fn ($t) => preg_match('/^[a-z0-9]{3,25}$/', $t) === 1)));
    if (!$termos) throw new ErroApi(400, 'Digite uma palavra com pelo menos 3 letras.');
    if (count($termos) > 8) throw new ErroApi(400, 'Use no máximo 8 palavras.');
    return $termos;
}

// Boletins Internos (abertos na intranet): os enviados pelo site e os do acervo que foram para a Lixeira.
// O navegador junta isso com a lista estática do acervo.
function rota_arquivos_publicos(): void {
    responder(200, ['enviados' => arq_enviados('boletins', fn (int $id) => URL_ARQ . $id), 'ocultos' => array_keys(arq_ocultos('boletins'))]);
}
function rota_arquivos_busca(): void {
    $termos = termos_busca();
    $ids = [];
    foreach (SECOES_PUBLICAS as $sec) $ids = array_merge($ids, arq_buscar($sec, $termos));
    responder(200, ['urls' => array_map(fn ($id) => URL_ARQ . $id, $ids)]);
}
// Normas, Legislação e Trabalhos (P3, abertos na intranet): os enviados pelo site e os endereços do acervo que estão na Lixeira.
function rota_arquivos_docs(): void {
    $itens = [];
    $ocultos = [];
    foreach (SECOES_DOC as $sec) {
        $itens = array_merge($itens, arq_docs_enviados($sec, fn (int $id) => URL_ARQ . $id));
        $ocultos = array_merge($ocultos, array_keys(arq_ocultos($sec)));
    }
    responder(200, ['itens' => $itens, 'ocultos' => $ocultos]);
}

// Abre um PDF enviado pelo site. Boletim Interno comum: aberto na intranet. Na Lixeira: só o Mestre da área.
// (Os reservados enviados abrem por "reservado&id=e<n>", que exige o login da Secretaria e registra a abertura.)
function rota_arquivo(): void {
    $id = is_string($_GET['id'] ?? null) && preg_match('/^\d{1,10}$/', $_GET['id']) ? (int) $_GET['id'] : 0;
    $l = q1("SELECT id, secao, chave, ano, numero, COALESCE(extra, '') AS extra, excluido_em FROM cprv_arquivos WHERE id = ? AND origem = 'enviado'", [$id]);
    if (!$l || !isset(SECOES_ARQ[$l['secao']])) throw new ErroApi(404, 'Arquivo não encontrado.');
    $area = SECOES_ARQ[$l['secao']]['area'];
    area_atual($area);
    if (!in_array($l['secao'], SECOES_PUBLICAS, true) || $l['excluido_em'] !== null) {
        $s = sessao($area);
        $mestre = $s && !$s['trocar_senha'] && $s['nivel'] === 'mestre';
        if ($l['excluido_em'] !== null && !$mestre) throw new ErroApi(404, 'Arquivo não encontrado.');
        if (!$s || $s['trocar_senha']) throw new ErroApi(401, 'Entre com o seu login para abrir este arquivo.');
        registrar($l['excluido_em'] !== null ? 'lixeira: arquivo aberto' : 'reservado aberto',
                  ['usuario_id' => $s['id'], 'usuario' => $s['usuario'], 'ip' => ip_cliente(), 'detalhe' => arq_rotulo($l['secao'], $l['ano'], $l['numero'], $l['extra'])]);
    }
    arq_entregar($l);
}

// Envio de UM PDF por pedido (a tela manda vários, um depois do outro, e mostra o resultado de cada um).
function rota_arquivos_enviar(): void {
    conferir_origem();
    $secao = secao_arq($_POST['s'] ?? null);
    $adm = exigir_gestor($secao);
    if (arq_doc($secao)) arq_enviar_doc($secao, $adm); // Normas, Legislação, Trabalhos (termina aqui)
    $ano = (int) ($_POST['ano'] ?? 0);
    $numero = (int) ($_POST['numero'] ?? 0);
    $extra = texto($_POST['extra'] ?? '', 80);
    $maxAno = (int) gmdate('Y') + 1;
    if ($ano < 1950 || $ano > $maxAno) throw new ErroApi(400, 'Ano inválido.');
    if ($numero < 1 || $numero > 9999) throw new ErroApi(400, 'Número inválido.');
    $data = null;
    $d = is_string($_POST['data'] ?? null) ? $_POST['data'] : '';
    if ($d !== '') {
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) throw new ErroApi(400, 'Data inválida.');
        $data = $d;
    }
    $pdf = arq_ler_pdf(is_array($_FILES['arquivo'] ?? null) ? $_FILES['arquivo'] : []);
    $iguais = arq_iguais($secao, $ano, $numero, $extra);
    $rot = arq_rotulo($secao, $ano, $numero, $extra);
    if ($iguais && ($_POST['substituir'] ?? '') !== '1') responder(409, ['erro' => "$rot já existe. Marque \"trocar\" para substituir (o antigo vai para a Lixeira).", 'existe' => true]);
    $chave = arq_gravar($secao, $pdf);
    q('INSERT INTO cprv_arquivos (secao, origem, chave, ano, numero, extra, data_doc, tamanho, sha256, nome_original, texto, criado_por)
       VALUES (?, \'enviado\', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [$secao, $chave, $ano, $numero, $extra ?: null, $data, $pdf['tamanho'], $pdf['sha'], $pdf['nome'], arq_texto_busca($_POST['texto'] ?? null), $adm['usuario']]);
    $novo = (int) db()->insert_id;
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    foreach ($iguais as $i) {
        $r = arq_para_lixeira($secao, $i['origem'], $i['chave'], $adm['usuario'], $novo);
        if ($r) registrar('arquivo substituído', $quem + ['detalhe' => "$r foi para a Lixeira; no lugar entrou o registro $novo"]);
    }
    registrar('arquivo enviado', $quem + ['detalhe' => "$rot, registro $novo: \"{$pdf['nome']}\", " . max(1, (int) round($pdf['tamanho'] / 1024)) . ' KB, sha256 ' . substr($pdf['sha'], 0, 16)]);
    arq_indice_backup();
    responder(201, ['ok' => true, 'id' => $novo, 'trocou' => count($iguais)]);
}

// Envio de um documento da P3 (título, tipo, número opcional, ano). "Trocar" aqui é escolher qual item publicado ele substitui.
function arq_enviar_doc(string $secao, array $adm): void {
    $cfg = SECOES_ARQ[$secao];
    $titulo = texto($_POST['titulo'] ?? '', 300);
    if (mb_strlen($titulo, 'UTF-8') < 3) throw new ErroApi(400, 'Escreva o título (assunto) do documento.');
    $tipo = is_string($_POST['tipo'] ?? null) ? $_POST['tipo'] : '';
    if (!in_array($tipo, $cfg['tipos'], true)) throw new ErroApi(400, 'Escolha o tipo do documento.');
    $ano = (int) ($_POST['ano'] ?? 0);
    if ($ano < 1900 || $ano > (int) gmdate('Y') + 1) throw new ErroApi(400, 'Ano inválido.');
    $nr = is_string($_POST['numero'] ?? null) ? trim($_POST['numero']) : '';
    $numero = 0;
    if ($nr !== '') {
        if (!preg_match('/^\d{1,5}$/', $nr) || (int) $nr > 65535) throw new ErroApi(400, 'Número inválido (só algarismos).');
        $numero = (int) $nr;
    }
    $meta = ['tipo' => $tipo, 'titulo' => $titulo];
    foreach (['orgao' => 80, 'autor' => 150, 'curso' => 120] as $k => $max) {
        $v = texto($_POST[$k] ?? '', $max);
        if ($v !== '') $meta[$k] = $v;
    }
    $troca = null;
    $to = $_POST['troca_origem'] ?? '';
    $tc = $_POST['troca_chave'] ?? '';
    if ($to !== '' || $tc !== '') {
        if (!in_array($to, ['acervo', 'enviado'], true) || !is_string($tc) || $tc === '' || strlen($tc) > 200) throw new ErroApi(400, 'Arquivo a trocar inválido.');
        $troca = ['origem' => $to, 'chave' => $tc];
    }
    $pdf = arq_ler_pdf(is_array($_FILES['arquivo'] ?? null) ? $_FILES['arquivo'] : []);
    if (q1("SELECT id FROM cprv_arquivos WHERE secao = ? AND origem = 'enviado' AND excluido_em IS NULL AND sha256 = ?", [$secao, $pdf['sha']])) {
        responder(409, ['erro' => 'Este mesmo PDF já está publicado nesta seção.', 'existe' => true]);
    }
    $chave = arq_gravar($secao, $pdf);
    $extra = mb_substr($titulo, 0, 120, 'UTF-8');
    q('INSERT INTO cprv_arquivos (secao, origem, chave, ano, numero, extra, meta, tamanho, sha256, nome_original, texto, criado_por)
       VALUES (?, \'enviado\', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [$secao, $chave, $ano, $numero, $extra, json_encode($meta, JSON_UNESCAPED_UNICODE), $pdf['tamanho'], $pdf['sha'], $pdf['nome'], arq_texto_busca($_POST['texto'] ?? null), $adm['usuario']]);
    $novo = (int) db()->insert_id;
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    $trocou = 0;
    if ($troca) {
        $r = arq_para_lixeira($secao, $troca['origem'], $troca['chave'], $adm['usuario'], $novo);
        if ($r) { registrar('arquivo substituído', $quem + ['detalhe' => "$r foi para a Lixeira; no lugar entrou o registro $novo"]); $trocou = 1; }
    }
    registrar('arquivo enviado', $quem + ['detalhe' => arq_rotulo($secao, $ano, $numero, $extra) . ", registro $novo: \"{$pdf['nome']}\", " . max(1, (int) round($pdf['tamanho'] / 1024)) . ' KB, sha256 ' . substr($pdf['sha'], 0, 16)]);
    arq_indice_backup();
    responder(201, ['ok' => true, 'id' => $novo, 'trocou' => $trocou]);
}

// Exclui vários de uma vez (vão para a Lixeira). itens = [{origem: "acervo"|"enviado", chave}]
function rota_arquivos_excluir(): void {
    $b = ler_json(200000);
    $secao = secao_arq($b['s'] ?? null);
    $adm = exigir_gestor($secao);
    $itens = is_array($b['itens'] ?? null) ? $b['itens'] : [];
    if (!$itens) throw new ErroApi(400, 'Nenhum arquivo selecionado.');
    if (count($itens) > 1000) throw new ErroApi(400, 'Selecione no máximo 1000 de cada vez.');
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    $n = 0;
    foreach ($itens as $i) {
        if (!is_array($i) || !is_string($i['origem'] ?? null) || !is_string($i['chave'] ?? null)) continue;
        $r = arq_para_lixeira($secao, $i['origem'], $i['chave'], $adm['usuario']);
        if ($r) { registrar('arquivo excluído', $quem + ['detalhe' => "$r foi para a Lixeira"]); $n++; }
    }
    arq_indice_backup();
    responder(200, ['ok' => true, 'excluidos' => $n]);
}

// Lixeira (só o Mestre): o que foi excluído ou trocado, por quem e quando.
function rota_arquivos_lixeira(): void {
    $secao = secao_arq($_GET['s'] ?? null);
    exigir_mestre($secao);
    $linhas = q("SELECT id, origem, chave, ano, numero, COALESCE(extra, '') AS extra, DATE_FORMAT(data_doc, '%d/%m/%Y') AS data, nome_original,
                        criado_por, DATE_FORMAT(excluido_em, " . DATA_ISO . ") AS excluido_em, excluido_por, substituido_por
                   FROM cprv_arquivos WHERE secao = ? AND excluido_em IS NOT NULL ORDER BY excluido_em DESC, id DESC LIMIT 5000", [$secao]);
    foreach ($linhas as &$l) {
        $l['id'] = (int) $l['id'];
        $l['substituido_por'] = $l['substituido_por'] !== null ? (int) $l['substituido_por'] : null;
        // endereço para conferir o arquivo antes de restaurar
        $l['abrir'] = $l['origem'] === 'enviado' ? URL_ARQ . $l['id'] : (in_array($secao, SECOES_PUBLICAS, true) ? $l['chave'] : '/api/index.php?r=reservado&id=' . $l['chave'] . '&a=reservados');
    }
    unset($l);
    responder(200, ['itens' => $linhas]);
}

// Restaura da Lixeira (só o Mestre). ids = registros da Lixeira.
function rota_arquivos_restaurar(): void {
    $b = ler_json(100000);
    $secao = secao_arq($b['s'] ?? null);
    $adm = exigir_mestre($secao);
    $ids = array_values(array_filter(is_array($b['ids'] ?? null) ? $b['ids'] : [], fn ($i) => is_int($i) && $i > 0));
    if (!$ids) throw new ErroApi(400, 'Nenhum arquivo selecionado.');
    if (count($ids) > 1000) throw new ErroApi(400, 'Selecione no máximo 1000 de cada vez.');
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    $n = 0;
    foreach ($ids as $id) {
        $l = q1("SELECT id, origem, ano, numero, COALESCE(extra, '') AS extra FROM cprv_arquivos WHERE id = ? AND secao = ? AND excluido_em IS NOT NULL", [$id, $secao]);
        if (!$l) continue;
        q('UPDATE cprv_arquivos SET excluido_em = NULL, excluido_por = NULL, substituido_por = NULL WHERE id = ?', [$id]);
        registrar('arquivo restaurado', $quem + ['detalhe' => arq_rotulo($secao, $l['ano'], $l['numero'], $l['extra']) . ' (' . ($l['origem'] === 'acervo' ? 'acervo' : 'enviado pelo site, registro ' . $l['id']) . ') voltou ao site']);
        $n++;
    }
    arq_indice_backup();
    responder(200, ['ok' => true, 'restaurados' => $n]);
}

// ----- administração ("Pessoas com acesso") -----
// Cada área tem a PRÓPRIA tabela de cadastro: o administrador só vê e mexe nas contas da área em que entrou.
const DATA_ISO = "'%Y-%m-%dT%H:%i:%sZ'";

// ----- Estatísticas lançadas por planilha (P3). A soma e as regras estão em privado/planilhas.php -----
function est_ids_corpo(array $b): array {
    $ids = array_values(array_unique(array_filter(is_array($b['ids'] ?? null) ? $b['ids'] : [], fn ($i) => is_int($i) && $i > 0)));
    if (!$ids) throw new ErroApi(400, 'Nenhuma planilha selecionada.');
    if (count($ids) > 1000) throw new ErroApi(400, 'Selecione no máximo 1000 de cada vez.');
    return $ids;
}

// Lista dos lançamentos (o Mestre vê também os que estão na Lixeira) e os indicadores que a planilha pode trazer.
function rota_planilhas(): void {
    $s = est_exigir_gestor();
    $mestre = $s['nivel'] === 'mestre';
    $linhas = q("SELECT id, DATE_FORMAT(data_ref, '%Y-%m-%d') AS data, nome_original, tamanho, DATE_FORMAT(enviado_em, " . DATA_ISO . ") AS enviado_em, enviado_por,
                        DATE_FORMAT(excluido_em, " . DATA_ISO . ") AS excluido_em, excluido_por, substituido_por
                   FROM cprv_est_lancamentos " . ($mestre ? '' : 'WHERE excluido_em IS NULL ') . 'ORDER BY data_ref DESC, id DESC LIMIT 2000');
    $tot = est_totais(array_map(fn ($l) => (int) $l['id'], $linhas));
    foreach ($linhas as &$l) {
        $l['id'] = (int) $l['id'];
        $l['tamanho'] = (int) $l['tamanho'];
        $l['substituido_por'] = $l['substituido_por'] !== null ? (int) $l['substituido_por'] : null;
        $l['totais'] = (object) ($tot[$l['id']] ?? []);
    }
    unset($l);
    $d = dados();
    responder(200, ['lancamentos' => $linhas, 'indicadores' => array_values(est_indicadores()), 'unidades' => $d['unidades'], 'anos' => $d['anos'],
                    'mestre' => $mestre, 'maxMb' => EST_MAX_MB]);
}

// Números de um lançamento: [[indicador, batalhão, valor], ...]
function rota_planilhas_detalhe(): void {
    $s = est_exigir_gestor();
    $id = is_string($_GET['id'] ?? null) && preg_match('/^\d{1,10}$/', $_GET['id']) ? (int) $_GET['id'] : 0;
    $l = q1('SELECT id, excluido_em FROM cprv_est_lancamentos WHERE id = ?', [$id]);
    if (!$l || ($l['excluido_em'] !== null && $s['nivel'] !== 'mestre')) throw new ErroApi(404, 'Lançamento não encontrado.');
    $v = array_map(fn ($x) => [(string) $x['indicador'], (int) $x['bprv'], (float) $x['valor']], q('SELECT indicador, bprv, valor FROM cprv_est_valores WHERE lancamento_id = ? ORDER BY indicador, bprv', [$id]));
    responder(200, ['valores' => $v]);
}

// Baixa a planilha original de um lançamento.
function rota_planilhas_arquivo(): void {
    $s = est_exigir_gestor();
    $id = is_string($_GET['id'] ?? null) && preg_match('/^\d{1,10}$/', $_GET['id']) ? (int) $_GET['id'] : 0;
    $l = q1("SELECT id, chave, DATE_FORMAT(data_ref, '%Y-%m-%d') AS data_ref, excluido_em FROM cprv_est_lancamentos WHERE id = ?", [$id]);
    if (!$l || ($l['excluido_em'] !== null && $s['nivel'] !== 'mestre')) throw new ErroApi(404, 'Planilha não encontrada.');
    est_entregar($l);
}

// Recebe a planilha do dia: os números (lidos no navegador) + o arquivo original. Soma às estatísticas.
function rota_planilhas_enviar(): void {
    conferir_origem();
    $adm = est_exigir_gestor();
    $d = is_string($_POST['data'] ?? null) ? $_POST['data'] : '';
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) throw new ErroApi(400, 'Data do movimento inválida.');
    if ($d < '2000-01-01') throw new ErroApi(400, 'Data do movimento inválida.');
    if ($d > gmdate('Y-m-d', time() + 86400)) throw new ErroApi(400, 'A data do movimento não pode ser no futuro.');
    $txt = is_string($_POST['valores'] ?? null) && strlen($_POST['valores']) <= 200000 ? $_POST['valores'] : '';
    $vals = est_conferir_valores(json_decode($txt, true));
    $pl = est_ler_planilha(is_array($_FILES['arquivo'] ?? null) ? $_FILES['arquivo'] : []);
    $ativo = q1('SELECT id FROM cprv_est_lancamentos WHERE data_ref = ? AND excluido_em IS NULL', [$d]);
    if ($ativo && ($_POST['substituir'] ?? '') !== '1') {
        responder(409, ['erro' => 'Já existe planilha lançada para ' . est_data_br($d) . '. Marque "trocar" para substituir (a anterior sai da soma e vai para a Lixeira).', 'existe' => true]);
    }
    $chave = arq_gravar('planilhas', $pl, 'xlsx');
    $con = db();
    $con->begin_transaction();
    try {
        q('INSERT INTO cprv_est_lancamentos (data_ref, chave, nome_original, tamanho, sha256, enviado_por) VALUES (?, ?, ?, ?, ?, ?)',
          [$d, $chave, $pl['nome'], $pl['tamanho'], $pl['sha'], $adm['usuario']]);
        $novo = (int) $con->insert_id;
        foreach ($vals as $ind => $bs) foreach ($bs as $b => $v) {
            q('INSERT INTO cprv_est_valores (lancamento_id, indicador, bprv, valor) VALUES (?, ?, ?, ?)', [$novo, (string) $ind, (int) $b, (float) $v]);
        }
        if ($ativo) q('UPDATE cprv_est_lancamentos SET excluido_em = NOW(), excluido_por = ?, substituido_por = ? WHERE id = ? AND excluido_em IS NULL', [$adm['usuario'], $novo, (int) $ativo['id']]);
        $con->commit();
    } catch (Throwable $e) {
        $con->rollback();
        throw $e;
    }
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    if ($ativo) registrar('planilha substituída', $quem + ['detalhe' => 'Estatística de ' . est_data_br($d) . " (lançamento {$ativo['id']}) saiu da soma e foi para a Lixeira; no lugar entrou o lançamento $novo"]);
    registrar('planilha enviada', $quem + ['detalhe' => 'Estatística de ' . est_data_br($d) . ", lançamento $novo, \"{$pl['nome']}\": " . est_resumo($vals)]);
    est_indice_backup();
    responder(201, ['ok' => true, 'id' => $novo, 'trocou' => $ativo ? 1 : 0]);
}

// Exclui lançamentos: saem da soma na hora e vão para a Lixeira.
function rota_planilhas_excluir(): void {
    $b = ler_json(100000);
    $adm = est_exigir_gestor();
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    $n = 0;
    foreach (est_ids_corpo($b) as $id) {
        $l = q1("SELECT id, DATE_FORMAT(data_ref, '%Y-%m-%d') AS data FROM cprv_est_lancamentos WHERE id = ? AND excluido_em IS NULL", [$id]);
        if (!$l) continue;
        q('UPDATE cprv_est_lancamentos SET excluido_em = NOW(), excluido_por = ?, substituido_por = NULL WHERE id = ? AND excluido_em IS NULL', [$adm['usuario'], $id]);
        registrar('planilha excluída', $quem + ['detalhe' => 'Estatística de ' . est_data_br($l['data']) . " (lançamento $id) saiu da soma e foi para a Lixeira"]);
        $n++;
    }
    est_indice_backup();
    responder(200, ['ok' => true, 'excluidos' => $n]);
}

// Restaura da Lixeira (só o Mestre): volta a somar. Não restaura se o mesmo dia já tem outro lançamento ativo.
function rota_planilhas_restaurar(): void {
    $b = ler_json(100000);
    $adm = est_exigir_mestre();
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => ip_cliente()];
    $n = 0;
    $conflitos = [];
    foreach (est_ids_corpo($b) as $id) {
        $l = q1("SELECT id, DATE_FORMAT(data_ref, '%Y-%m-%d') AS data FROM cprv_est_lancamentos WHERE id = ? AND excluido_em IS NOT NULL", [$id]);
        if (!$l) continue;
        if (q1('SELECT id FROM cprv_est_lancamentos WHERE data_ref = ? AND excluido_em IS NULL', [$l['data']])) { $conflitos[] = est_data_br($l['data']); continue; }
        q('UPDATE cprv_est_lancamentos SET excluido_em = NULL, excluido_por = NULL, substituido_por = NULL WHERE id = ?', [$id]);
        registrar('planilha restaurada', $quem + ['detalhe' => 'Estatística de ' . est_data_br($l['data']) . " (lançamento $id) voltou a somar"]);
        $n++;
    }
    est_indice_backup();
    responder(200, ['ok' => true, 'restaurados' => $n, 'conflitos' => array_values(array_unique($conflitos))]);
}

function rota_usuarios(): void {
    $adm = exigir_admin();
    $linhas = q('SELECT id, usuario, nome, posto, unidade, nivel, ativo, pendente, trocar_senha, perm_bprv, perm_ind, perm_anos,
                        (bloqueado_ate IS NOT NULL AND bloqueado_ate > NOW()) AS bloqueado,
                        DATE_FORMAT(criado_em, ' . DATA_ISO . ') AS criado_em, DATE_FORMAT(ultimo_acesso, ' . DATA_ISO . ') AS ultimo_acesso
                   FROM ' . tab_u() . ' ORDER BY pendente DESC, ativo DESC, nome');
    $usuarios = array_map(function ($u) {
        foreach (['ativo', 'pendente', 'trocar_senha', 'bloqueado'] as $k) $u[$k] = (bool) $u[$k];
        $u['id'] = (int) $u['id'];
        foreach (['perm_bprv', 'perm_ind', 'perm_anos'] as $k) $u[$k] = lista_json($u[$k]);
        return $u;
    }, $linhas);
    $est = $adm['area'] === 'estatisticas';
    responder(200, ['usuarios' => $usuarios, 'niveis' => NIVEIS, 'opcoes' => $est ? opcoes() : null,
                    'area' => $adm['area'], 'eu' => $adm['id']]);
}

// Registro de acessos da área (cada área tem a própria tabela de registro).
function rota_registro(): void {
    exigir_admin();
    $limite = max(1, min(500, (int) ($_GET['limite'] ?? 200)));
    $linhas = q('SELECT DATE_FORMAT(r.quando, ' . DATA_ISO . ') AS quando, r.acao, COALESCE(u.usuario, r.usuario) AS usuario, r.ip, r.detalhe
                   FROM ' . tab_r() . ' r LEFT JOIN ' . tab_u() . ' u ON u.id = r.usuario_id ORDER BY r.id DESC LIMIT ?', [$limite]);
    responder(200, ['registro' => $linhas]);
}

/** Permissões enviadas pela tela (b.permissoes); sem elas, mantém as atuais. Só existem nas Estatísticas. */
function permissoes_de(array $b, array $u): array {
    if (!array_key_exists('permissoes', $b)) return ['bprv' => lista_json($u['perm_bprv']), 'indicadores' => lista_json($u['perm_ind']), 'anos' => lista_json($u['perm_anos'])];
    return limpar_permissoes($b['permissoes']);
}
function texto_perm(string $nivel, array $p): string {
    if ($nivel !== 'consulta' || area_atual() !== 'estatisticas') return $nivel;
    $partes = [];
    foreach (['bprv', 'indicadores', 'anos'] as $k) $partes[] = "$k: " . ($p[$k] === null ? 'todos' : ($p[$k] ? implode(',', $p[$k]) : 'nenhum'));
    return 'consulta; ' . implode('; ', $partes);
}
function admins_ativos(): int { return (int) q1('SELECT COUNT(*) AS n FROM ' . tab_u() . " WHERE nivel IN ('mestre', 'administrador') AND ativo = 1 AND pendente = 0")['n']; }

function rota_usuario(int $id, string $acao): void {
    $adm = exigir_admin();
    $est = $adm['area'] === 'estatisticas';
    $b = ler_json();
    $u = q1('SELECT * FROM ' . tab_u() . ' WHERE id = ?', [$id]);
    if (!$u) throw new ErroApi(404, 'Pessoa não encontrada.');
    // o mestre ninguém altera (nem desativa, exclui ou troca a senha); ele mesmo só pelos caminhos da própria conta
    if ($u['nivel'] === 'mestre' && $id !== $adm['id']) throw new ErroApi(403, 'O usuário mestre não pode ser alterado.');
    $ip = ip_cliente();
    $quem = ['usuario_id' => $adm['id'], 'usuario' => $adm['usuario'], 'ip' => $ip];
    $desc = $u['usuario'] . ' (' . ($u['posto'] ? $u['posto'] . ' ' : '') . $u['nome'];
    $ultimoAdmin = function () use ($u): void {
        if ($u['nivel'] === 'administrador' && $u['ativo'] && !$u['pendente'] && admins_ativos() <= 1)
            throw new ErroApi(400, 'É preciso manter pelo menos um administrador ativo nesta área.');
    };

    if ($acao === 'excluir') { // apaga o cadastro DESTA área (o registro de acessos continua guardando o histórico)
        if ($id === $adm['id']) throw new ErroApi(400, 'Você não pode excluir o seu próprio cadastro.');
        $ultimoAdmin();
        if (norm_usuario($b['confirmar'] ?? '') !== $u['usuario']) throw new ErroApi(400, 'Confirmação não confere: digite o usuário (RE) da pessoa para excluir.');
        q('DELETE FROM ' . tab_u() . ' WHERE id = ?', [$id]);
        registrar('exclusão', $quem + ['detalhe' => "excluiu $desc, nível {$u['nivel']})"]);
        responder(200, ['ok' => true]);
    }

    if ($acao === 'aprovar' || $acao === 'recusar') {
        if (!$u['pendente']) throw new ErroApi(400, 'Esta pessoa não tem pedido aguardando aprovação.');
        if ($acao === 'recusar') {
            q('DELETE FROM ' . tab_u() . ' WHERE id = ?', [$id]);
            registrar('pedido recusado', $quem + ['detalhe' => "recusou $desc)"]);
            responder(200, ['ok' => true]);
        }
        $nivel = $b['nivel'] ?? 'consulta';
        if (!in_array($nivel, NIVEIS, true)) throw new ErroApi(400, 'Nível de acesso inválido.');
        $p = $est ? permissoes_de($b, $u) : ['bprv' => null, 'indicadores' => null, 'anos' => null];
        q('UPDATE ' . tab_u() . ' SET pendente = 0, ativo = 1, nivel = ?, criado_por = COALESCE(criado_por, ?), perm_bprv = ?, perm_ind = ?, perm_anos = ? WHERE id = ?',
          [$nivel, $adm['id'], json_ou_null($p['bprv']), json_ou_null($p['indicadores']), json_ou_null($p['anos']), $id]);
        registrar('pedido aprovado', $quem + ['detalhe' => "aprovou {$u['usuario']} (" . texto_perm($nivel, $p) . ')']);
        responder(200, ['ok' => true]);
    }

    if ($acao === 'permissoes') { // o que a pessoa de nível "consulta" pode ver nas Estatísticas
        if (!$est) throw new ErroApi(400, 'Esta área não tem esse tipo de permissão.');
        $p = permissoes_de($b, $u);
        q('UPDATE ' . tab_u() . ' SET perm_bprv = ?, perm_ind = ?, perm_anos = ? WHERE id = ?',
          [json_ou_null($p['bprv']), json_ou_null($p['indicadores']), json_ou_null($p['anos']), $id]);
        registrar('permissões alteradas', $quem + ['detalhe' => "{$u['usuario']}: " . texto_perm($u['nivel'], $p)]);
        responder(200, ['ok' => true]);
    }

    if ($acao === 'senha') { // esqueceu a senha ou foi bloqueado: o administrador da área gera uma senha provisória
        if ($id === $adm['id']) throw new ErroApi(400, 'Para trocar a sua própria senha use "Trocar minha senha".');
        if ($u['pendente']) throw new ErroApi(400, 'Aprove ou recuse o pedido antes de gerar senha.');
        $prov = senha_provisoria();
        // vale 24 h (conferido na entrada); no 1º acesso o sistema obriga a criar a senha definitiva
        q('UPDATE ' . tab_u() . ' SET senha_hash = ?, trocar_senha = 1, redefinir = 0, tentativas = 0, bloqueado_ate = NULL, senha_alterada_em = NOW() WHERE id = ?',
          [gerar_hash($prov), $id]);
        q('DELETE FROM ' . tab_s() . ' WHERE usuario_id = ?', [$id]); // derruba quem estiver conectado com a senha antiga
        registrar('senha provisória gerada', $quem + ['detalhe' => "gerou senha provisória para {$u['usuario']}"]);
        header('Cache-Control: no-store');
        responder(200, ['ok' => true, 'senha' => $prov, 'validade_horas' => 24]); // mostrada UMA vez ao administrador; o banco só guarda o hash
    }

    // alterar nome, posto, unidade, nível ou ativo
    $novo = [
        'nome' => array_key_exists('nome', $b) ? texto($b['nome'], 120) : $u['nome'],
        'posto' => array_key_exists('posto', $b) ? (texto($b['posto'], 40) ?: null) : $u['posto'],
        'unidade' => array_key_exists('unidade', $b) ? (texto($b['unidade'], 60) ?: null) : $u['unidade'],
        'nivel' => array_key_exists('nivel', $b) ? $b['nivel'] : $u['nivel'],
        'ativo' => array_key_exists('ativo', $b) ? $b['ativo'] === true : (bool) $u['ativo'],
    ];
    if (mb_strlen((string) $novo['nome']) < 3) throw new ErroApi(400, 'Informe o nome.');
    if ($u['pendente']) throw new ErroApi(400, 'Aprove ou recuse o pedido antes de alterar o cadastro.');
    if ($id === $adm['id'] && (!$novo['ativo'] || $novo['nivel'] !== $u['nivel'])) throw new ErroApi(400, 'Você não pode desativar nem mudar o seu próprio nível.');
    if ($novo['nivel'] !== $u['nivel'] && !in_array($novo['nivel'], NIVEIS, true)) throw new ErroApi(400, 'Nível de acesso inválido.');
    if (!$novo['ativo'] || $novo['nivel'] !== 'administrador') $ultimoAdmin();
    q('UPDATE ' . tab_u() . ' SET nome = ?, posto = ?, unidade = ?, nivel = ?, ativo = ? WHERE id = ?',
      [$novo['nome'], $novo['posto'], $novo['unidade'], $novo['nivel'], $novo['ativo'] ? 1 : 0, $id]);
    if (!$novo['ativo'] || $novo['nivel'] !== $u['nivel']) q('DELETE FROM ' . tab_s() . ' WHERE usuario_id = ?', [$id]);
    $mud = [];
    foreach (['nome', 'posto', 'unidade', 'nivel'] as $k) if ((string) $novo[$k] !== (string) $u[$k]) $mud[] = "$k: {$u[$k]} → {$novo[$k]}";
    if ($novo['ativo'] !== (bool) $u['ativo']) $mud[] = 'ativo: ' . ($u['ativo'] ? 'sim' : 'não') . ' → ' . ($novo['ativo'] ? 'sim' : 'não');
    registrar('alteração de cadastro', $quem + ['detalhe' => "{$u['usuario']}: " . ($mud ? implode('; ', $mud) : 'sem mudança')]);
    responder(200, ['ok' => true]);
}

// ---------- roteamento ----------
try {
    $metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $r = is_string($_GET['r'] ?? null) ? $_GET['r'] : '';
    // área do pedido: as rotas de cada área são fixas; as comuns (entrar, sair, senha, painel...) dizem a área em ?a=
    $fixas = ['planilhas' => 'estatisticas', 'planilhas-detalhe' => 'estatisticas', 'planilhas-arquivo' => 'estatisticas', 'planilhas-enviar' => 'estatisticas',
              'planilhas-excluir' => 'estatisticas', 'planilhas-restaurar' => 'estatisticas', 'estatisticas' => 'estatisticas', 'reservados' => 'reservados', 'reservado' => 'reservados', 'reservados-busca' => 'reservados'];
    // "solicitar" grava nas duas áreas; "arquivo" descobre a área pelo próprio arquivo
    if ($r !== 'solicitar' && $r !== 'arquivo') area_atual($fixas[$r] ?? area_pedida());
    $get = ['eu' => 'rota_eu', 'estatisticas' => 'rota_estatisticas', 'usuarios' => 'rota_usuarios', 'registro' => 'rota_registro', 'verificar' => 'rota_verificar', 'reservados' => 'rota_reservados', 'reservado' => 'rota_reservado', 'reservados-busca' => 'rota_reservados_busca',
            'arquivo' => 'rota_arquivo', 'arquivos-publicos' => 'rota_arquivos_publicos', 'arquivos-busca' => 'rota_arquivos_busca', 'arquivos-docs' => 'rota_arquivos_docs',
            'planilhas' => 'rota_planilhas', 'planilhas-detalhe' => 'rota_planilhas_detalhe', 'planilhas-arquivo' => 'rota_planilhas_arquivo', 'arquivos-lixeira' => 'rota_arquivos_lixeira'];
    $post = ['entrar' => 'rota_entrar', 'solicitar' => 'rota_solicitar', 'sair' => 'rota_sair', 'senha' => 'rota_senha',
             'arquivos-enviar' => 'rota_arquivos_enviar', 'arquivos-excluir' => 'rota_arquivos_excluir', 'arquivos-restaurar' => 'rota_arquivos_restaurar',
             'planilhas-enviar' => 'rota_planilhas_enviar', 'planilhas-excluir' => 'rota_planilhas_excluir', 'planilhas-restaurar' => 'rota_planilhas_restaurar'];
    if ($metodo === 'GET' && isset($get[$r])) $get[$r]();
    if ($metodo === 'POST' && isset($post[$r])) $post[$r]();
    if ($metodo === 'POST' && preg_match('#^usuarios/(\d{1,12})(?:/(senha|excluir|aprovar|recusar|permissoes))?$#', $r, $m)) rota_usuario((int) $m[1], $m[2] ?? 'alterar');
    throw new ErroApi(404, 'Endereço não encontrado.');
} catch (ErroApi $e) {
    responder($e->status, ['erro' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('[cprv] ' . $e);
    responder(500, ['erro' => 'Erro interno. Tente de novo em instantes.']);
}
