-- Tabelas da área restrita de Estatísticas do site CPRv (MySQL 8/9, banco "cprv" da intranet).
-- Rodar UMA vez no phpMyAdmin: banco cprv > aba "SQL" > colar este texto > Executar.
-- Não apaga nada: só cria as 3 tabelas novas (prefixo cprv_) se ainda não existirem.
-- As tabelas wp_ do site antigo não são tocadas.

CREATE TABLE IF NOT EXISTS cprv_usuarios (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  usuario            VARCHAR(20)  NOT NULL,                 -- RE, só números (sem hífen/ponto), minúsculo
  nome               VARCHAR(120) NOT NULL,
  posto              VARCHAR(40)  NULL,                     -- posto/graduação
  unidade            VARCHAR(60)  NULL,                     -- ex.: 1º BPRv
  nivel              ENUM('mestre','administrador','consulta','nenhum') NOT NULL DEFAULT 'consulta', -- mestre (só o dono, 1234567) | administrador (mexe em administradores e consultas) | consulta (só vê) | nenhum (antigo, não usado)
  senha_hash         VARCHAR(255) NOT NULL,                 -- Argon2id/bcrypt com sal; a senha nunca é gravada
  trocar_senha       TINYINT(1)   NOT NULL DEFAULT 1,
  ativo              TINYINT(1)   NOT NULL DEFAULT 1,
  pendente           TINYINT(1)   NOT NULL DEFAULT 0,       -- pediu acesso e aguarda aprovação
  redefinir          TINYINT(1)   NOT NULL DEFAULT 0,       -- administrador liberou criar senha nova
  perm_bprv          JSON NULL,                             -- o que o nível "consulta" vê: NULL = tudo, [] = nada
  perm_ind           JSON NULL,
  perm_anos          JSON NULL,
  perm_reservado     TINYINT(1)   NOT NULL DEFAULT 0,       -- BI RESERVADOS: 0 sem acesso | 1 consulta | 2 administrador (independente das Estatísticas)
  pedido             VARCHAR(40)  NULL,                    -- o que pediu em Solicitar acesso: estatisticas,reservados
  tentativas         SMALLINT     NOT NULL DEFAULT 0,       -- senhas erradas seguidas
  bloqueado_ate      DATETIME     NULL,                     -- bloqueio de 15 min após 5 erros (UTC)
  criado_em          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  criado_por         BIGINT UNSIGNED NULL,
  senha_alterada_em  DATETIME     NULL,
  ultimo_acesso      DATETIME     NULL,
  UNIQUE KEY cprv_usuarios_usuario (usuario),
  CONSTRAINT cprv_usuarios_formato CHECK (usuario REGEXP '^[a-z0-9.-]{3,20}$'),
  CONSTRAINT cprv_usuarios_criador FOREIGN KEY (criado_por) REFERENCES cprv_usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sessões abertas: guarda só o resumo (SHA-256) do código da sessão; quem ler o banco não consegue usá-las.
CREATE TABLE IF NOT EXISTS cprv_sessoes (
  token_hash   BINARY(32)   NOT NULL PRIMARY KEY,
  usuario_id   BIGINT UNSIGNED NOT NULL,
  area         ENUM('estatisticas','reservados') NOT NULL DEFAULT 'estatisticas', -- cada área tem login próprio
  criada_em    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultimo_uso   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira_em    DATETIME     NOT NULL,
  ip           VARCHAR(45)  NULL,
  navegador    VARCHAR(200) NULL,
  KEY cprv_sessoes_usuario (usuario_id),
  KEY cprv_sessoes_expira (expira_em),
  CONSTRAINT cprv_sessoes_dono FOREIGN KEY (usuario_id) REFERENCES cprv_usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Registro (auditoria): entradas, erros de senha, bloqueios, pedidos, aprovações e alterações.
CREATE TABLE IF NOT EXISTS cprv_registro (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  quando      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  usuario_id  BIGINT UNSIGNED NULL,
  usuario     VARCHAR(40)  NULL,     -- o que foi digitado (útil quando o usuário não existe)
  acao        VARCHAR(40)  NOT NULL,
  ip          VARCHAR(45)  NULL,
  detalhe     VARCHAR(500) NULL,
  KEY cprv_registro_quando (quando),
  CONSTRAINT cprv_registro_usuario FOREIGN KEY (usuario_id) REFERENCES cprv_usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== BI Reservados (Secretaria): tabelas PRÓPRIAS, independentes das Estatísticas =====
-- Mesma estrutura das tabelas acima. A mesma pessoa pode ter conta nas duas áreas (até com o mesmo RE e senha),
-- mas são registros separados: senha, bloqueio, nível e sessões de uma área não valem na outra.
CREATE TABLE IF NOT EXISTS cprv_res_usuarios LIKE cprv_usuarios;
CREATE TABLE IF NOT EXISTS cprv_res_sessoes LIKE cprv_sessoes;
CREATE TABLE IF NOT EXISTS cprv_res_registro LIKE cprv_registro;
-- (o LIKE não copia as chaves estrangeiras; rodar uma vez:)
-- ALTER TABLE cprv_res_usuarios ADD CONSTRAINT cprv_res_usuarios_criador FOREIGN KEY (criado_por) REFERENCES cprv_res_usuarios (id) ON DELETE SET NULL;
-- ALTER TABLE cprv_res_sessoes ADD CONSTRAINT cprv_res_sessoes_dono FOREIGN KEY (usuario_id) REFERENCES cprv_res_usuarios (id) ON DELETE CASCADE;
-- ALTER TABLE cprv_res_registro ADD CONSTRAINT cprv_res_registro_usuario FOREIGN KEY (usuario_id) REFERENCES cprv_res_usuarios (id) ON DELETE SET NULL;
-- As colunas perm_reservado, pedido e area (sessões) ficaram de versões anteriores e não são mais usadas.
-- Nível "mestre" (dono do sistema, só o RE 1234567, nas duas áreas). Não se escolhe pelo painel; só por aqui:
-- UPDATE cprv_usuarios SET nivel = 'mestre' WHERE usuario = '1234567';
-- UPDATE cprv_res_usuarios SET nivel = 'mestre' WHERE usuario = '1234567';

-- ===== Arquivos (PDF) enviados pelo site e exclusões (Lixeira) =====
-- origem 'enviado': PDF enviado por um administrador (arquivo em envios/<secao>/<chave>.pdf.php).
-- origem 'acervo' : item do acervo publicado que um administrador excluiu (só é escondido; o arquivo continua).
-- excluido_em preenchido = está na Lixeira (só o Mestre vê e restaura). Nada é apagado de verdade.
CREATE TABLE IF NOT EXISTS cprv_arquivos (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  secao VARCHAR(20) NOT NULL,                 -- boletins | reservados (depois: seções da P3)
  origem ENUM('enviado','acervo') NOT NULL,
  chave VARCHAR(200) NOT NULL,                -- enviado: nome do arquivo; acervo: endereço ou código do item
  ano SMALLINT UNSIGNED NOT NULL,
  numero SMALLINT UNSIGNED NOT NULL,
  extra VARCHAR(120) NULL,
  data_doc DATE NULL,
  tamanho INT UNSIGNED NULL,
  sha256 CHAR(64) NULL,
  nome_original VARCHAR(200) NULL,
  texto MEDIUMTEXT NULL,                      -- palavras do PDF para a busca (sem acento, minúsculas)
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  criado_por VARCHAR(20) NULL,                -- RE de quem enviou
  excluido_em DATETIME NULL,
  excluido_por VARCHAR(20) NULL,              -- RE de quem excluiu/trocou
  substituido_por INT UNSIGNED NULL,          -- trocado por este registro
  KEY arq_secao (secao, origem, excluido_em),
  KEY arq_numero (secao, ano, numero),
  KEY arq_chave (secao, origem, chave(100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Arquivos da P3 (Normas, Legislação, Trabalhos): dados do documento (tipo, título, autor, curso, órgão) ----------
ALTER TABLE cprv_arquivos ADD COLUMN meta TEXT NULL AFTER extra;

-- ---------- Estatísticas lançadas por planilha (P3) ----------
-- Cada planilha do dia = 1 lançamento. Total nas Estatísticas = números de base + soma dos lançamentos ATIVOS.
-- Excluir = excluido_em preenchido (sai da soma, fica na Lixeira). Nada é apagado.
CREATE TABLE IF NOT EXISTS cprv_est_lancamentos (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  data_ref DATE NOT NULL,                     -- dia do movimento (ex.: 2026-12-15)
  chave CHAR(40) NOT NULL,                    -- planilha original em envios/planilhas/<chave>.xlsx.php
  nome_original VARCHAR(200) NULL,
  tamanho INT UNSIGNED NULL,
  sha256 CHAR(64) NULL,
  enviado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  enviado_por VARCHAR(20) NULL,               -- RE
  excluido_em DATETIME NULL,
  excluido_por VARCHAR(20) NULL,
  substituido_por INT UNSIGNED NULL,          -- trocado por este lançamento
  KEY est_data (data_ref, excluido_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cprv_est_valores (
  lancamento_id INT UNSIGNED NOT NULL,
  indicador VARCHAR(40) NOT NULL,             -- id do indicador (ex.: armas, presos)
  bprv TINYINT UNSIGNED NOT NULL,             -- 1 a 6
  valor DECIMAL(16,3) NOT NULL,
  PRIMARY KEY (lancamento_id, indicador, bprv),
  CONSTRAINT est_valores_lanc FOREIGN KEY (lancamento_id) REFERENCES cprv_est_lancamentos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
