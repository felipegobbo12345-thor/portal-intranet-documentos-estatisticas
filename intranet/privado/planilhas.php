<?php
// Estatísticas lançadas pelo próprio site (P3): o administrador sobe a planilha Excel do dia e os números SOMAM ao que já existe.
//
// Como a soma funciona (sem risco de "conta torta"):
//   - Cada planilha enviada vira um LANÇAMENTO (data do movimento + os valores por indicador e batalhão).
//   - O total mostrado nas Estatísticas = números de base (privado/estatisticas.json.php) + soma de todos os lançamentos ativos.
//   - Excluir um lançamento = ele sai da soma (os números dele são retirados na hora). Trocar = o novo entra e o antigo sai.
//   - Nada é apagado de verdade: o lançamento excluído vai para a Lixeira (só o Mestre vê e restaura) e a planilha original
//     fica guardada no servidor (envios/planilhas/), com cópia no PUBLICAR.
//   - Só um lançamento ativo por dia: mandar de novo o mesmo dia exige marcar "trocar" (não soma duas vezes por engano).
//
// A planilha é lida no navegador (public/js/admin-p3.js); aqui chegam os números já separados + o arquivo original,
// e o servidor confere tudo de novo (indicador conhecido, batalhão 1 a 6, número válido, data, login e área).
declare(strict_types=1);
if (!defined('CPRV')) { http_response_code(404); exit; }

const EST_MAX_MB = 10;
const EST_MAX_VALOR = 1000000000;

/** Administrador (ou Mestre) da P3. */
function est_exigir_gestor(): array {
    $s = exigir_admin();
    if ($s['area'] !== 'estatisticas') throw new ErroApi(403, 'As estatísticas são administradas pela P3.');
    return $s;
}
function est_exigir_mestre(): array {
    $s = est_exigir_gestor();
    if ($s['nivel'] !== 'mestre') throw new ErroApi(403, 'Só o usuário Mestre pode ver e restaurar a Lixeira.');
    return $s;
}

function est_data_br(string $iso): string {
    return preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $iso, $m) ? "$m[3]/$m[2]/$m[1]" : $iso;
}

/** Soma dos lançamentos ativos: [ano => [indicador => [bprv(1..6) => valor]]] e a data do último movimento. */
function est_somas(): array {
    $r = [];
    foreach (q("SELECT YEAR(l.data_ref) AS ano, v.indicador, v.bprv, SUM(v.valor) AS total
                  FROM cprv_est_valores v JOIN cprv_est_lancamentos l ON l.id = v.lancamento_id
                 WHERE l.excluido_em IS NULL GROUP BY YEAR(l.data_ref), v.indicador, v.bprv") as $l) {
        $r[(string) $l['ano']][(string) $l['indicador']][(int) $l['bprv']] = (float) $l['total'];
    }
    $u = q1('SELECT MAX(data_ref) AS d FROM cprv_est_lancamentos WHERE excluido_em IS NULL');
    return ['anos' => $r, 'ultima' => $u['d'] ?? null];
}

/** Junta os números de base com os lançamentos (chamado por dados()). */
function est_juntar(array $d): array {
    try {
        $s = est_somas();
    } catch (mysqli_sql_exception $e) {
        if ($e->getCode() !== 1146) throw $e; // 1146 = tabela ainda não criada: mostra só os números de base
        return $d;
    }
    if (!$s['anos']) return $d;
    foreach (array_keys($s['anos']) as $ano) if (!in_array($ano, $d['anos'], true)) $d['anos'][] = $ano;
    sort($d['anos']);
    foreach ($d['indicadores'] as &$ind) {
        foreach ($d['anos'] as $ano) {
            $v = $ind['valores'][$ano] ?? ['bprv' => [0, 0, 0, 0, 0, 0], 'cprv' => 0];
            foreach ($s['anos'][$ano][$ind['id']] ?? [] as $b => $x) {
                if ($b < 1 || $b > 6) continue;
                $v['bprv'][$b - 1] = round($v['bprv'][$b - 1] + $x, 3);
                $v['cprv'] = round($v['cprv'] + $x, 3);
            }
            $ind['valores'][$ano] = $v;
        }
    }
    unset($ind);
    if ($s['ultima']) {
        $base = preg_match('#^(\d{2})/(\d{2})/(\d{4})$#', (string) ($d['atualizadoEm'] ?? ''), $m) ? "$m[3]-$m[2]-$m[1]" : '';
        if ((string) $s['ultima'] > $base) $d['atualizadoEm'] = est_data_br((string) $s['ultima']);
    }
    return $d;
}

/** Indicadores que a planilha pode trazer (os mesmos da tela de Estatísticas). */
function est_indicadores(): array {
    $r = [];
    foreach (dados()['indicadores'] as $i) $r[$i['id']] = ['id' => $i['id'], 'titulo' => $i['titulo'], 'unidade' => $i['unidade'] ?? '', 'tipo' => $i['tipo'] ?? ''];
    return $r;
}

/** Confere a planilha recebida: .xlsx de verdade (é um ZIP: começa com "PK"), até EST_MAX_MB. */
function est_ler_planilha(array $f): array {
    $erro = (int) ($f['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($erro === UPLOAD_ERR_INI_SIZE || $erro === UPLOAD_ERR_FORM_SIZE) throw new ErroApi(413, 'Planilha grande demais (máximo ' . EST_MAX_MB . ' MB).');
    if ($erro !== UPLOAD_ERR_OK || !is_uploaded_file((string) ($f['tmp_name'] ?? ''))) throw new ErroApi(400, 'A planilha não chegou. Tente de novo.');
    $nome = (string) ($f['name'] ?? '');
    if (!preg_match('/\.xlsx$/i', $nome)) throw new ErroApi(415, 'Só é aceita planilha do Excel (.xlsx).');
    $tam = (int) filesize($f['tmp_name']);
    if ($tam < 100) throw new ErroApi(400, 'A planilha está vazia.');
    if ($tam > EST_MAX_MB * 1024 * 1024) throw new ErroApi(413, 'Planilha grande demais (máximo ' . EST_MAX_MB . ' MB).');
    $bytes = (string) file_get_contents($f['tmp_name']);
    if (substr($bytes, 0, 4) !== "PK\x03\x04" || strpos($bytes, 'xl/') === false) throw new ErroApi(415, 'O arquivo não é uma planilha .xlsx válida.');
    return ['bytes' => $bytes, 'tamanho' => $tam, 'sha' => hash('sha256', $bytes), 'nome' => texto($nome, 200)];
}

/** Confere os números lidos da planilha: [[indicador, batalhão 1..6, valor], ...] → [indicador => [bprv => valor]]. */
function est_conferir_valores($lista): array {
    if (!is_array($lista) || !$lista) throw new ErroApi(400, 'A planilha não trouxe nenhum número reconhecido.');
    if (count($lista) > 2000) throw new ErroApi(400, 'Números demais na planilha.');
    $inds = est_indicadores();
    $r = [];
    foreach ($lista as $x) {
        if (!is_array($x) || count($x) !== 3 || !is_string($x[0]) || !is_int($x[1]) || !(is_int($x[2]) || is_float($x[2]))) throw new ErroApi(400, 'Números da planilha em formato inválido.');
        [$ind, $b, $v] = $x;
        if (!isset($inds[$ind])) throw new ErroApi(400, "Indicador desconhecido: $ind.");
        if ($b < 1 || $b > 6) throw new ErroApi(400, 'Batalhão inválido (só do 1º ao 6º BPRv).');
        if (!is_finite((float) $v) || $v < 0 || $v > EST_MAX_VALOR) throw new ErroApi(400, "Valor inválido em \"{$inds[$ind]['titulo']}\" (só números de zero para cima).");
        if (isset($r[$ind][$b])) throw new ErroApi(400, "\"{$inds[$ind]['titulo']}\" do {$b}º BPRv aparece duas vezes na planilha.");
        $r[$ind][$b] = round((float) $v, 3);
    }
    return $r;
}

/** Resumo curto para o registro: "armas 3; presos 12; ..." (total CPRv de cada indicador). */
function est_resumo(array $valores): string {
    $p = [];
    foreach ($valores as $ind => $bs) {
        $t = round(array_sum($bs), 3);
        if ($t != 0) $p[] = $ind . ' ' . rtrim(rtrim(number_format($t, 3, ',', ''), '0'), ',');
    }
    return $p ? implode('; ', $p) : 'tudo zero';
}

/** Cópia dos lançamentos (com os números) dentro da pasta de envios: vai junto na cópia de segurança do PUBLICAR. */
function est_indice_backup(): void {
    try {
        $dir = envios_pasta() . '/planilhas';
        if (!is_dir($dir)) return;
        $lanc = q("SELECT id, data_ref, chave, nome_original, tamanho, sha256, DATE_FORMAT(enviado_em, '%Y-%m-%dT%H:%i:%sZ') AS enviado_em, enviado_por,
                          DATE_FORMAT(excluido_em, '%Y-%m-%dT%H:%i:%sZ') AS excluido_em, excluido_por, substituido_por FROM cprv_est_lancamentos ORDER BY id");
        $vals = q('SELECT lancamento_id, indicador, bprv, valor FROM cprv_est_valores ORDER BY lancamento_id, indicador, bprv');
        $tmp = $dir . '/indice.json.php.' . bin2hex(random_bytes(4)) . '.tmp';
        $json = json_encode(['gerado_em' => gmdate('c'), 'lancamentos' => $lanc, 'valores' => $vals], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        if (@file_put_contents($tmp, ARQ_INDICE_CABECALHO . $json, LOCK_EX) !== false) @rename($tmp, $dir . '/indice.json.php');
        else @unlink($tmp);
    } catch (Throwable $e) { error_log('[cprv] indice planilhas: ' . $e->getMessage()); }
}

/** Totais de um lançamento por indicador (para a lista). */
function est_totais(array $ids): array {
    if (!$ids) return [];
    $r = [];
    $marc = implode(',', array_fill(0, count($ids), '?'));
    foreach (q("SELECT lancamento_id, indicador, SUM(valor) AS t FROM cprv_est_valores WHERE lancamento_id IN ($marc) GROUP BY lancamento_id, indicador", $ids) as $l) {
        $r[(int) $l['lancamento_id']][(string) $l['indicador']] = (float) $l['t'];
    }
    return $r;
}

/** Entrega a planilha original (só para os administradores da P3). */
function est_entregar(array $l): void {
    $arq = envios_pasta() . '/planilhas/' . $l['chave'] . '.xlsx.php';
    if (!preg_match('/^[a-f0-9]{40}$/', (string) $l['chave'])) throw new ErroApi(404, 'Planilha não encontrada.');
    $f = is_file($arq) ? fopen($arq, 'rb') : false;
    if ($f === false) throw new ErroApi(404, 'Planilha não encontrada.');
    if (fread($f, strlen(ARQ_CABECALHO)) !== ARQ_CABECALHO) { fclose($f); throw new ErroApi(500, 'Arquivo inválido.'); }
    http_response_code(200);
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header('Content-Length: ' . (filesize($arq) - strlen(ARQ_CABECALHO)));
    header('Content-Disposition: attachment; filename="estatistica-' . str_replace('-', '', (string) $l['data_ref']) . '-lancamento-' . (int) $l['id'] . '.xlsx"');
    header('Cache-Control: no-store, private');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    fpassthru($f);
    fclose($f);
    exit;
}
