<?php
// Boletins Internos Reservados (CONFIDENCIAL).
// Os PDFs ficam em privado/reservados/<código>.pdf.php: cada arquivo começa com uma linha PHP que responde 404 e
// para de ler o arquivo (__halt_compiler), então quem tentar abrir o endereço direto recebe "não encontrado".
// O PDF só sai por api/index.php?r=reservado&id=<código>, para quem entrou com usuário e senha e tem autorização
// (administrador ou pessoa marcada pelo administrador). Cada abertura fica no registro de acessos.
// Os arquivos são gerados pelo "PUBLICAR SITE CPRv" a partir da pasta boletins-reservados/ do computador.
declare(strict_types=1);
if (!defined('CPRV')) { http_response_code(404); exit; }

const RESERVADO_CABECALHO = "<?php http_response_code(404); exit; __halt_compiler();\n";
const RESERVADO_LISTA_CABECALHO = "<?php http_response_code(404); exit; ?>\n";

function reservados_pasta(): string { return __DIR__ . '/reservados'; }

/** A pessoa pode ver os reservados? Só quem tem acesso próprio a esta seção (consulta ou administrador dos reservados).
 *  Ser administrador das Estatísticas NÃO dá acesso aqui. */
function pode_reservados(array $s): bool {
    return ($s['area'] ?? '') === 'reservados'; // a sessão só existe para quem tem cadastro aprovado na tabela dos Reservados
}

/** Lista publicada: { anos: { "2026": [[num, data, código, kb, extra], ...] } } */
function reservados_lista(): array {
    $arq = reservados_pasta() . '/lista.json.php';
    if (!is_file($arq)) return ['anos' => []];
    $txt = (string) file_get_contents($arq);
    if (strncmp($txt, RESERVADO_LISTA_CABECALHO, strlen(RESERVADO_LISTA_CABECALHO)) !== 0) throw new ErroApi(500, 'Lista dos boletins reservados inválida.');
    $j = json_decode(substr($txt, strlen(RESERVADO_LISTA_CABECALHO)), true);
    if (!is_array($j) || !is_array($j['anos'] ?? null)) throw new ErroApi(500, 'Lista dos boletins reservados inválida.');
    return $j;
}

/** Procura o boletim pelo código (só letras a-f e números, 32 caracteres). */
function reservado_achar(string $id): ?array {
    if (!preg_match('/^[a-f0-9]{32}$/', $id)) return null;
    foreach (reservados_lista()['anos'] as $ano => $itens) {
        foreach ($itens as $it) if (is_array($it) && ($it[2] ?? null) === $id) return ['ano' => (string) $ano, 'num' => (string) $it[0], 'data' => (string) ($it[1] ?? ''), 'extra' => (string) ($it[4] ?? '')];
    }
    return null;
}

/** Códigos dos boletins cujo texto tem TODAS as palavras (cada uma pode ser o começo de uma palavra do texto: "licen" acha "licença"). */
function reservados_buscar(array $termos): array {
    $arq = reservados_pasta() . '/textos.txt.php';
    if (!is_file($arq)) return [];
    $f = fopen($arq, 'rb');
    if ($f === false) return [];
    $cab = fgets($f);
    if ($cab !== RESERVADO_LISTA_CABECALHO) { fclose($f); throw new ErroApi(500, 'Índice dos boletins reservados inválido.'); }
    $ids = [];
    while (($linha = fgets($f)) !== false) {
        $tab = strpos($linha, "\t");
        if ($tab !== 32) continue;
        foreach ($termos as $t) if (strpos($linha, ' ' . $t, $tab) === false) continue 2;
        $ids[] = substr($linha, 0, 32);
    }
    fclose($f);
    return $ids;
}

/** Entrega o PDF (sem cache no navegador nem em servidores no caminho). */
function reservado_enviar(string $id, string $nomeArquivo): void {
    $arq = reservados_pasta() . '/' . $id . '.pdf.php';
    $f = is_file($arq) ? fopen($arq, 'rb') : false;
    if ($f === false) throw new ErroApi(404, 'Boletim não encontrado.');
    $cab = fread($f, strlen(RESERVADO_CABECALHO));
    if ($cab !== RESERVADO_CABECALHO) { fclose($f); throw new ErroApi(500, 'Arquivo do boletim inválido.'); }
    $tam = filesize($arq) - strlen(RESERVADO_CABECALHO);
    http_response_code(200);
    header('Content-Type: application/pdf');
    header('Content-Length: ' . $tam);
    header('Content-Disposition: inline; filename="' . $nomeArquivo . '"');
    header('Cache-Control: no-store, private');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: no-referrer');
    header('X-Robots-Tag: noindex, nofollow');
    fpassthru($f);
    fclose($f);
    exit;
}
