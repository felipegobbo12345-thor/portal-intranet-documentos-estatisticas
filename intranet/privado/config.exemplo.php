<?php
// MODELO da configuração da área restrita.
// No servidor: copie para "config.php" (na mesma pasta privado/) e preencha a senha do banco VOCÊ MESMO.
// Este arquivo é PHP de propósito: aberto pelo navegador, não mostra nada (o servidor da PM é Nginx e não lê .htaccess).
// Nunca salve a senha em arquivo .txt, .json, .ini ou .env dentro da pasta do site: esses arquivos podem ser baixados.
if (!defined('CPRV')) { http_response_code(404); exit; }

return [
    'db_host'    => 'db.exemplo.local', // servidor MySQL da intranet (o mesmo do phpMyAdmin)
    'db_porta'   => 3306,
    'db_nome'    => 'cprv',
    'db_usuario' => 'usuario_banco',   // ideal: um usuário só para o site, pedido à TI (SELECT/INSERT/UPDATE/DELETE nas tabelas cprv_*)
    'db_senha'   => '',           // <- digite aqui a senha do banco

    'base'          => '/unidades/cprv/', // endereço do site no servidor (teste: /unidades/cprv/novo/)
    'cookie_seguro' => true,              // exige HTTPS (o www9.intranet usa HTTPS)
    'sessao_horas'  => 8,
    'inativa_min'   => 30,
    'tentativas'    => 5,
    'bloqueio_min'  => 15,
    'ip_do_proxy'   => false,
];
