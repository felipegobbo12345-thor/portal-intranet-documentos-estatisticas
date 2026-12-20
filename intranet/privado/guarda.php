<?php
// Guarda das páginas restritas (estatisticas/index.php e admin/usuarios/index.php).
// O pacote coloca no começo dessas páginas:  require __DIR__ . '/../privado/guarda.php'; cprv_guarda(...);
// Sem sessão válida: manda para a tela de entrar. Com sessão: entrega a página com os cabeçalhos de segurança.
declare(strict_types=1);
if (!defined('CPRV')) define('CPRV', true);
require_once __DIR__ . '/nucleo.php';

function cprv_guarda(?string $nivel, string $volta, ?string $area = null): void {
    // área da página (Estatísticas, BI Reservados); a de administração diz a área no endereço (?a=)
    header('Cache-Control: no-store');
    try {
        $base = rtrim((string) cfg('base'), '/');
        if ($area === null) $area = area_pedida();
        $s = sessao($area);
    } catch (Throwable $e) {
        if (!$e instanceof ErroApi) error_log('[cprv] guarda: ' . $e);
        http_response_code(503);
        header('Content-Type: text/plain; charset=utf-8');
        echo $e instanceof ErroApi ? $e->getMessage() : 'Área restrita indisponível no momento. Avise o administrador do site.';
        exit;
    }
    if (!$s || $s['trocar_senha']) {
        header('Location: ' . $base . '/entrar/?volta=' . rawurlencode($volta . ($area === 'estatisticas' ? '' : (str_contains($volta, '?') ? '&' : '?') . 'a=' . $area)), true, 302);
        exit;
    }
    // página de administração: só o administrador da área em que entrou
    $ok = $nivel === null || ($nivel === 'administrador' && (admin_estatisticas($s) || admin_reservados($s)));
    if (!$ok) {
        header('Location: ' . $base . ($area === 'reservados' ? '/documentos/secretaria/reservados/' : '/estatisticas/'), true, 302);
        exit;
    }
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
}
