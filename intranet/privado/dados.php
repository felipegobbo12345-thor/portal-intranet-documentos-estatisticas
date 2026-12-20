<?php
// Números das estatísticas e filtro pelo que cada pessoa pode ver.
// Fonte: privado/estatisticas.json.php (números de base) + planilhas lançadas pela P3 no site (soma, privado/planilhas.php).
// O arquivo começa com uma linha PHP que encerra na hora: aberto pelo navegador, não mostra nada.
declare(strict_types=1);
if (!defined('CPRV')) { http_response_code(404); exit; }

function dados(): array {
    static $d = null;
    if ($d !== null) return $d;
    $arq = __DIR__ . '/estatisticas.json.php';
    $txt = is_file($arq) ? (string) file_get_contents($arq) : '';
    $txt = (string) preg_replace('/^<\?php[^\n]*\n/', '', $txt, 1);
    $j = json_decode($txt, true);
    if (!is_array($j)) throw new ErroApi(500, 'Os dados das estatísticas não foram encontrados no servidor.');
    validar_dados($j);
    // + o que a P3 lançou pelo site (planilhas do dia, privado/planilhas.php)
    if (function_exists('est_juntar')) $j = est_juntar($j);
    return $d = $j;
}

function validar_dados(array $d): void {
    if (!is_array($d['anos'] ?? null) || !is_array($d['unidades'] ?? null) || count($d['unidades']) !== 6 || !is_array($d['indicadores'] ?? null)) {
        throw new ErroApi(500, 'Dados das estatísticas em formato inválido.');
    }
    foreach ($d['indicadores'] as $ind) {
        foreach ($d['anos'] as $a) {
            $v = $ind['valores'][$a] ?? null;
            if (!is_array($v) || !is_array($v['bprv'] ?? null) || count($v['bprv']) !== 6) throw new ErroApi(500, "Faltam valores de \"{$ind['id']}\" em $a.");
            if (abs(array_sum($v['bprv']) - $v['cprv']) > 0.0005) throw new ErroApi(500, "Soma dos batalhões diferente do total CPRv em \"{$ind['titulo']}\" ($a).");
        }
    }
}

/** Opções para a tela de permissões do administrador. */
function opcoes(): array {
    $d = dados();
    $bprv = [];
    foreach ($d['unidades'] as $i => $sigla) $bprv[] = ['n' => $i + 1, 'sigla' => $sigla];
    return [
        'bprv' => $bprv,
        'indicadores' => array_map(fn($i) => ['id' => $i['id'], 'titulo' => $i['titulo']], $d['indicadores']),
        'anos' => array_values($d['anos']),
    ];
}

/** Confere listas vindas da tela: null = tudo; senão só valores conhecidos, sem repetição. */
function limpar_permissoes($p): array {
    if (!is_array($p)) throw new ErroApi(400, 'Permissões inválidas.');
    $o = opcoes();
    $lista = function ($v, array $validos, callable $conv) {
        if ($v === null) return null;
        if (!is_array($v)) throw new ErroApi(400, 'Permissões inválidas.');
        $r = [];
        foreach ($v as $x) { if (!is_scalar($x)) continue; $x = $conv($x); if (in_array($x, $validos, true) && !in_array($x, $r, true)) $r[] = $x; }
        return $r;
    };
    return [
        'bprv' => $lista($p['bprv'] ?? null, array_column($o['bprv'], 'n'), fn($x) => (int) $x),
        'indicadores' => $lista($p['indicadores'] ?? null, array_column($o['indicadores'], 'id'), fn($x) => (string) $x),
        'anos' => $lista($p['anos'] ?? null, $o['anos'], fn($x) => (string) $x),
    ];
}

/** Entrega só o permitido. Batalhões fora da permissão viram 0 e o total passa a ser a soma dos permitidos. */
function filtrar(array $perm): array {
    $d = dados();
    $ok = fn($lista, $v) => $lista === null || in_array($v, $lista, true);
    $bprv = array_values(array_filter([1, 2, 3, 4, 5, 6], fn($n) => $ok($perm['bprv'] ?? null, $n)));
    $anos = array_values(array_filter($d['anos'], fn($a) => $ok($perm['anos'] ?? null, (string) $a)));
    $todos = count($bprv) === 6;
    $indicadores = [];
    foreach ($d['indicadores'] as $ind) {
        if (!$ok($perm['indicadores'] ?? null, $ind['id'])) continue;
        $valores = [];
        foreach ($anos as $a) {
            $v = $ind['valores'][$a];
            $lista = [];
            foreach ($v['bprv'] as $k => $x) $lista[] = in_array($k + 1, $bprv, true) ? $x : 0;
            $valores[$a] = ['bprv' => $lista, 'cprv' => $todos ? $v['cprv'] : round(array_sum($lista), 3)];
        }
        $ind['valores'] = (object) $valores;
        $indicadores[] = $ind;
    }
    return ['atualizadoEm' => $d['atualizadoEm'] ?? '', 'anos' => $anos, 'unidades' => $d['unidades'],
            'indicadores' => $indicadores, 'bprvPermitidos' => $bprv, 'todosBatalhoes' => $todos];
}
