<?php
// Arquivos (PDF) enviados pelo próprio site e exclusões feitas pelos administradores de cada seção.
//
// NADA é apagado de verdade:
//   - "Excluir" manda para a Lixeira: o item some do site, mas o arquivo continua guardado no servidor.
//   - "Trocar" (enviar de novo o mesmo número) manda a versão antiga para a Lixeira.
//   - Só o Mestre vê a Lixeira e restaura. Ninguém esvazia a Lixeira pelo site.
//   - Cada envio, troca, exclusão e restauração fica no registro de acessos da área (quem, quando, IP, qual arquivo).
//
// Os PDFs enviados ficam em envios/<seção>/<código>.pdf.php (pasta criada pelo próprio PHP; o PUBLICAR não mexe nela
// e traz uma cópia para o computador). Cada arquivo começa com uma linha PHP que responde 404: o endereço direto não abre.
// O PDF só sai por api/index.php?r=arquivo&id=<n>.
// Os itens do acervo antigo (publicados pelo PUBLICAR) não são apagados: a exclusão só os esconde (linha "acervo" na tabela).
declare(strict_types=1);
if (!defined('CPRV')) { http_response_code(404); exit; }

// seção => qual login (área) cuida dela.
// tipo "bol" = boletim (ano + número); tipo "doc" = documento com título (Normas, Legislação, Trabalhos da P3).
const SECOES_ARQ = [
    'boletins' => ['area' => 'reservados', 'nome' => 'Boletins Internos', 'curto' => 'BI', 'tipo' => 'bol'],
    'reservados' => ['area' => 'reservados', 'nome' => 'Boletins Internos Reservados', 'curto' => 'BI Reservado', 'tipo' => 'bol'],
    'normas' => ['area' => 'estatisticas', 'nome' => 'Normas internas do CPRv', 'curto' => 'Norma', 'tipo' => 'doc', 'grupo' => 'normas',
                 'tipos' => ['notas-de-instrucao', 'normas-de-servico', 'notas-de-servico', 'ordens-de-servico', 'processos-operacionais']],
    'legislacao' => ['area' => 'estatisticas', 'nome' => 'Legislação de trânsito', 'curto' => 'Legislação', 'tipo' => 'doc', 'grupo' => 'legislacao',
                     'tipos' => ['resolucoes', 'deliberacoes', 'portarias', 'leis']],
    'trabalhos' => ['area' => 'estatisticas', 'nome' => 'Trabalhos acadêmicos', 'curto' => 'Trabalho acadêmico', 'tipo' => 'doc', 'grupo' => 'academicos', 'tipos' => ['']],
];
// seções abertas a toda a intranet (as outras exigem o login da área)
const SECOES_PUBLICAS = ['boletins', 'normas', 'legislacao', 'trabalhos'];
const SECOES_DOC = ['normas', 'legislacao', 'trabalhos'];
function arq_doc(string $secao): bool { return (SECOES_ARQ[$secao]['tipo'] ?? '') === 'doc'; }
const ARQ_MAX_MB = 50;
const ARQ_CABECALHO = "<?php http_response_code(404); exit; __halt_compiler();\n";
const ARQ_INDICE_CABECALHO = "<?php http_response_code(404); exit; ?>\n";

function envios_pasta(): string { return dirname(__DIR__) . '/envios'; }

/** Seção pedida (?s= ou no corpo), conferida contra a lista. */
function secao_arq($s): string {
    if (!is_string($s) || !isset(SECOES_ARQ[$s])) throw new ErroApi(400, 'Seção inválida.');
    return $s;
}

/** Administrador (ou Mestre) da área que cuida da seção. */
function exigir_gestor(string $secao): array {
    $s = exigir_admin();
    if ($s['area'] !== SECOES_ARQ[$secao]['area']) throw new ErroApi(403, 'Esta seção é administrada por outra área.');
    return $s;
}

function exigir_mestre(string $secao): array {
    $s = exigir_gestor($secao);
    if ($s['nivel'] !== 'mestre') throw new ErroApi(403, 'Só o usuário Mestre pode ver e restaurar a Lixeira.');
    return $s;
}

function arq_rotulo(string $secao, $ano, $numero, string $extra = ''): string {
    $n = ltrim((string) $numero, '0') ?: '0';
    if (arq_doc($secao)) {
        $t = function_exists('mb_strimwidth') ? mb_strimwidth($extra, 0, 90, '…', 'UTF-8') : substr($extra, 0, 90);
        return SECOES_ARQ[$secao]['curto'] . ($n !== '0' ? " nº $n" : '') . ((int) $ano ? ($n !== '0' ? "/$ano" : " ($ano)") : '') . ($t !== '' ? ": $t" : '');
    }
    return SECOES_ARQ[$secao]['curto'] . " nº $n/$ano" . ($extra !== '' ? " ($extra)" : '');
}

/** Lista do acervo publicado: [ano => [[num, data, chave, kb, extra], ...]] (boletins: chave = endereço; reservados: código). */
function arq_acervo(string $secao): array {
    static $cache = [];
    if (isset($cache[$secao])) return $cache[$secao];
    if ($secao === 'reservados') return $cache[$secao] = reservados_lista()['anos'];
    if (arq_doc($secao)) return $cache[$secao] = arq_acervo_docs(SECOES_ARQ[$secao]['grupo']);
    $arq = dirname(__DIR__) . '/acervo/boletins.json';
    $j = is_file($arq) ? json_decode((string) file_get_contents($arq), true) : null;
    return $cache[$secao] = (is_array($j) && is_array($j['anos'] ?? null)) ? $j['anos'] : [];
}

/** Documentos do acervo (índice da busca, publicado pelo PUBLICAR) no mesmo formato: [ano => [[num, '', endereço, 0, título]]]. */
function arq_acervo_docs(string $grupo): array {
    $arq = dirname(__DIR__) . '/acervo/busca/docs.json';
    $j = is_file($arq) ? json_decode((string) file_get_contents($arq), true) : null;
    $r = [];
    foreach ((is_array($j) && is_array($j['docs'] ?? null)) ? $j['docs'] : [] as $d) {
        // [grupo, tipo, órgão, ano, título, endereço, temTexto]
        if (!is_array($d) || ($d[0] ?? '') !== $grupo || !is_string($d[5] ?? null)) continue;
        $r[(string) (int) ($d[3] ?? 0)][] = ['0', '', $d[5], 0, mb_substr((string) ($d[4] ?? ''), 0, 120, 'UTF-8')];
    }
    return $r;
}

/** Documentos enviados pelo site e ativos (Normas, Legislação, Trabalhos), com os dados para montar a lista. */
function arq_docs_enviados(string $secao, callable $url): array {
    $r = [];
    foreach (q("SELECT id, ano, numero, extra, meta, tamanho, (texto IS NOT NULL AND texto <> '') AS tem
                  FROM cprv_arquivos WHERE secao = ? AND origem = 'enviado' AND excluido_em IS NULL ORDER BY ano DESC, numero DESC, id DESC", [$secao]) as $l) {
        $m = json_decode((string) ($l['meta'] ?? ''), true);
        $m = is_array($m) ? $m : [];
        $r[] = ['s' => $secao, 'grupo' => SECOES_ARQ[$secao]['grupo'], 'tipo' => (string) ($m['tipo'] ?? ''), 'orgao' => (string) ($m['orgao'] ?? ''),
                'numero' => (int) $l['numero'] ? (string) $l['numero'] : '', 'ano' => (int) $l['ano'] ? (string) $l['ano'] : '',
                'titulo' => (string) ($m['titulo'] ?? $l['extra'] ?? ''), 'autor' => (string) ($m['autor'] ?? ''), 'curso' => (string) ($m['curso'] ?? ''),
                'kb' => (int) round(((int) $l['tamanho']) / 1024), 'url' => $url((int) $l['id']), 'texto' => (bool) $l['tem']];
    }
    return $r;
}

/** Procura no acervo publicado pela chave. */
function arq_acervo_achar(string $secao, string $chave): ?array {
    foreach (arq_acervo($secao) as $ano => $itens) {
        foreach ($itens as $it) if (is_array($it) && ($it[2] ?? null) === $chave) return ['ano' => (int) $ano, 'numero' => (int) $it[0], 'data' => (string) ($it[1] ?? ''), 'extra' => (string) ($it[4] ?? '')];
    }
    return null;
}

/** Chaves do acervo que estão na Lixeira (escondidas do site). */
function arq_ocultos(string $secao): array {
    $r = [];
    foreach (q("SELECT chave FROM cprv_arquivos WHERE secao = ? AND origem = 'acervo' AND excluido_em IS NOT NULL", [$secao]) as $l) $r[$l['chave']] = true;
    return $r;
}

/** Boletins enviados pelo site e ativos, no formato da lista: [ano => [[num, data, chave, kb, extra, temTexto], ...]]. */
function arq_enviados(string $secao, callable $chave): array {
    $r = [];
    foreach (q("SELECT id, ano, numero, extra, DATE_FORMAT(data_doc, '%d/%m/%Y') AS data, tamanho, (texto IS NOT NULL AND texto <> '') AS tem
                  FROM cprv_arquivos WHERE secao = ? AND origem = 'enviado' AND excluido_em IS NULL ORDER BY ano, numero, id", [$secao]) as $l) {
        $r[(string) $l['ano']][] = [str_pad((string) $l['numero'], 3, '0', STR_PAD_LEFT), (string) ($l['data'] ?? ''), $chave((int) $l['id']),
                                    (int) round(((int) $l['tamanho']) / 1024), (string) ($l['extra'] ?? ''), (bool) $l['tem']];
    }
    return $r;
}

/** Acervo + enviados, sem o que está na Lixeira, em ordem de número. */
function arq_lista_completa(string $secao, callable $chave): array {
    $ocultos = arq_ocultos($secao);
    $anos = [];
    foreach (arq_acervo($secao) as $ano => $itens) {
        foreach ($itens as $it) if (is_array($it) && !isset($ocultos[(string) ($it[2] ?? '')])) $anos[(string) $ano][] = $it;
    }
    foreach (arq_enviados($secao, $chave) as $ano => $itens) foreach ($itens as $it) $anos[$ano][] = $it;
    foreach ($anos as &$itens) usort($itens, fn ($a, $b) => strcmp((string) $a[0], (string) $b[0]) ?: strcmp((string) ($a[4] ?? ''), (string) ($b[4] ?? '')));
    unset($itens);
    krsort($anos);
    return $anos;
}

/** Texto para a busca: só palavras sem acento, em minúsculas (o navegador já manda assim; aqui só confere). */
function arq_texto_busca($t): ?string {
    if (!is_string($t) || $t === '') return null;
    $t = strtolower(substr($t, 0, 3000000));
    $t = trim((string) preg_replace('/[^a-z0-9]+/', ' ', $t));
    return $t === '' ? null : ' ' . $t . ' ';
}

/** Ids dos enviados ativos cujo texto tem TODAS as palavras (cada uma pode ser o começo da palavra). */
function arq_buscar(string $secao, array $termos): array {
    $sql = "SELECT id FROM cprv_arquivos WHERE secao = ? AND origem = 'enviado' AND excluido_em IS NULL";
    $p = [$secao];
    foreach ($termos as $t) { $sql .= ' AND texto LIKE ?'; $p[] = '% ' . $t . '%'; }
    return array_map(fn ($l) => (int) $l['id'], q($sql . ' LIMIT 5000', $p));
}

/** Confere o arquivo recebido: só PDF de verdade (pelo conteúdo, não só pelo nome) e até ARQ_MAX_MB. Devolve os bytes. */
function arq_ler_pdf(array $f): array {
    $erro = (int) ($f['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($erro === UPLOAD_ERR_INI_SIZE || $erro === UPLOAD_ERR_FORM_SIZE) throw new ErroApi(413, 'Arquivo grande demais (máximo ' . ARQ_MAX_MB . ' MB).');
    if ($erro !== UPLOAD_ERR_OK || !is_uploaded_file((string) ($f['tmp_name'] ?? ''))) throw new ErroApi(400, 'O arquivo não chegou. Tente de novo.');
    $nome = (string) ($f['name'] ?? '');
    if (!preg_match('/\.pdf$/i', $nome)) throw new ErroApi(415, 'Só é aceito arquivo PDF.');
    $tam = (int) filesize($f['tmp_name']);
    if ($tam < 100) throw new ErroApi(400, 'O arquivo está vazio.');
    if ($tam > ARQ_MAX_MB * 1024 * 1024) throw new ErroApi(413, 'Arquivo grande demais (máximo ' . ARQ_MAX_MB . ' MB).');
    $bytes = (string) file_get_contents($f['tmp_name']);
    // assinatura de PDF no começo (alguns geradores põem poucos bytes antes) e fim de arquivo PDF
    // (o "finfo" do PHP não é usado: ele recusa PDFs válidos que têm bytes antes do %PDF-, como os do Siabin)
    if (strpos(substr($bytes, 0, 1024), '%PDF-') === false || strpos(substr($bytes, -16384), '%%EOF') === false) throw new ErroApi(415, 'O arquivo não é um PDF válido (Word, imagem ou outro tipo renomeado não é aceito).');
    return ['bytes' => $bytes, 'tamanho' => $tam, 'sha' => hash('sha256', $bytes), 'nome' => texto($nome, 200)];
}

/** Grava o PDF na pasta de envios (nunca sobrescreve nem apaga). Devolve a chave (nome do arquivo). */
function arq_gravar(string $secao, array $pdf, string $ext = 'pdf'): string {
    $raiz = envios_pasta();
    $dir = $raiz . '/' . $secao;
    foreach ([$raiz, $dir] as $d) {
        if (!is_dir($d) && !@mkdir($d, 0755) && !is_dir($d)) throw new ErroApi(500, 'Não foi possível criar a pasta dos arquivos no servidor.');
        if (!is_file($d . '/index.php')) @file_put_contents($d . '/index.php', "<?php http_response_code(404);\n");
    }
    $chave = substr($pdf['sha'], 0, 40);
    $dest = $dir . '/' . $chave . '.' . $ext . '.php';
    if (!is_file($dest)) {
        $tmp = $dest . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if (@file_put_contents($tmp, ARQ_CABECALHO . $pdf['bytes'], LOCK_EX) === false || !@rename($tmp, $dest)) {
            @unlink($tmp);
            throw new ErroApi(500, 'Não foi possível gravar o arquivo no servidor.');
        }
        @chmod($dest, 0644);
    }
    return $chave;
}

/** Cópia da tabela (sem o texto) dentro da pasta de envios: vai junto na cópia de segurança do PUBLICAR. */
function arq_indice_backup(): void {
    try {
        $linhas = q("SELECT id, secao, origem, chave, ano, numero, extra, meta, data_doc, tamanho, sha256, nome_original,
                            DATE_FORMAT(criado_em, '%Y-%m-%dT%H:%i:%sZ') AS criado_em, criado_por,
                            DATE_FORMAT(excluido_em, '%Y-%m-%dT%H:%i:%sZ') AS excluido_em, excluido_por, substituido_por
                       FROM cprv_arquivos ORDER BY id");
        $raiz = envios_pasta();
        if (!is_dir($raiz)) return;
        $tmp = $raiz . '/indice.json.php.' . bin2hex(random_bytes(4)) . '.tmp';
        if (@file_put_contents($tmp, ARQ_INDICE_CABECALHO . json_encode(['gerado_em' => gmdate('c'), 'arquivos' => $linhas], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT), LOCK_EX) !== false) {
            @rename($tmp, $raiz . '/indice.json.php');
        } else @unlink($tmp);
    } catch (Throwable $e) { error_log('[cprv] indice envios: ' . $e->getMessage()); }
}

/** Itens ativos com o mesmo ano + número + observação (para trocar). */
function arq_iguais(string $secao, int $ano, int $numero, string $extra): array {
    $r = [];
    $ocultos = arq_ocultos($secao);
    foreach (arq_acervo($secao)[(string) $ano] ?? [] as $it) {
        if (is_array($it) && (int) $it[0] === $numero && (string) ($it[4] ?? '') === $extra && !isset($ocultos[(string) $it[2]])) $r[] = ['origem' => 'acervo', 'chave' => (string) $it[2]];
    }
    foreach (q("SELECT id FROM cprv_arquivos WHERE secao = ? AND origem = 'enviado' AND excluido_em IS NULL AND ano = ? AND numero = ? AND COALESCE(extra, '') = ?", [$secao, $ano, $numero, $extra]) as $l) {
        $r[] = ['origem' => 'enviado', 'chave' => (string) $l['id']];
    }
    return $r;
}

/** Manda um item para a Lixeira. Devolve o rótulo (para o registro) ou null se não achou / já estava. */
function arq_para_lixeira(string $secao, string $origem, string $chave, string $re, ?int $novo = null): ?string {
    if ($origem === 'enviado') {
        if (!preg_match('/^\d{1,10}$/', $chave)) return null;
        $l = q1("SELECT id, ano, numero, COALESCE(extra, '') AS extra FROM cprv_arquivos WHERE id = ? AND secao = ? AND origem = 'enviado' AND excluido_em IS NULL", [(int) $chave, $secao]);
        if (!$l) return null;
        q('UPDATE cprv_arquivos SET excluido_em = NOW(), excluido_por = ?, substituido_por = ? WHERE id = ?', [$re, $novo, (int) $l['id']]);
        return arq_rotulo($secao, $l['ano'], $l['numero'], $l['extra']) . ' (enviado pelo site, registro ' . $l['id'] . ')';
    }
    if ($origem !== 'acervo' || strlen($chave) > 200) return null;
    $a = arq_acervo_achar($secao, $chave);
    if (!$a) return null;
    $l = q1("SELECT id, excluido_em FROM cprv_arquivos WHERE secao = ? AND origem = 'acervo' AND chave = ?", [$secao, $chave]);
    if ($l && $l['excluido_em'] !== null) return null;
    $data = preg_match('#^(\d{2})/(\d{2})/(\d{4})$#', $a['data'], $m) && checkdate((int) $m[2], (int) $m[1], (int) $m[3]) ? "$m[3]-$m[2]-$m[1]" : null;
    if ($l) q('UPDATE cprv_arquivos SET excluido_em = NOW(), excluido_por = ?, substituido_por = ? WHERE id = ?', [$re, $novo, (int) $l['id']]);
    else q("INSERT INTO cprv_arquivos (secao, origem, chave, ano, numero, extra, data_doc, criado_por, excluido_em, excluido_por, substituido_por)
            VALUES (?, 'acervo', ?, ?, ?, ?, ?, NULL, NOW(), ?, ?)", [$secao, $chave, $a['ano'], $a['numero'], $a['extra'] ?: null, $data, $re, $novo]);
    return arq_rotulo($secao, $a['ano'], $a['numero'], $a['extra']) . ' (acervo)';
}

/** Entrega o PDF enviado (sem cache). */
function arq_entregar(array $l): void {
    $arq = envios_pasta() . '/' . $l['secao'] . '/' . $l['chave'] . '.pdf.php';
    if (!preg_match('/^[a-f0-9]{40}$/', (string) $l['chave'])) throw new ErroApi(404, 'Arquivo não encontrado.');
    $f = is_file($arq) ? fopen($arq, 'rb') : false;
    if ($f === false) throw new ErroApi(404, 'Arquivo não encontrado.');
    if (fread($f, strlen(ARQ_CABECALHO)) !== ARQ_CABECALHO) { fclose($f); throw new ErroApi(500, 'Arquivo inválido.'); }
    $nome = arq_doc($l['secao'])
        ? (trim((string) preg_replace('/[^0-9A-Za-z]+/', '-', substr((string) $l['extra'], 0, 60)), '-') ?: 'documento') . ((int) $l['ano'] ? '-' . (int) $l['ano'] : '') . '.pdf'
        : preg_replace('/[^0-9A-Za-z]+/', '-', SECOES_ARQ[$l['secao']]['curto']) . '-' . str_pad((string) $l['numero'], 3, '0', STR_PAD_LEFT) . '-' . (int) $l['ano'] . '.pdf';
    http_response_code(200);
    header('Content-Type: application/pdf');
    header('Content-Length: ' . (filesize($arq) - strlen(ARQ_CABECALHO)));
    header('Content-Disposition: inline; filename="' . $nome . '"');
    header('Cache-Control: no-store, private');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: no-referrer');
    header('X-Robots-Tag: noindex, nofollow');
    fpassthru($f);
    fclose($f);
    exit;
}
