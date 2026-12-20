-- Tabelas da área restrita de Estatísticas (executado por 01-criar-banco.sql, como cprv_dono).

-- Policiais cadastrados. "usuario" = RE (ou outro identificador), sempre em minúsculas.
CREATE TABLE usuarios (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario            text NOT NULL UNIQUE CHECK (usuario ~ '^[a-z0-9.-]{3,20}$'),
  nome               text NOT NULL CHECK (char_length(nome) BETWEEN 3 AND 120),
  posto              text CHECK (char_length(posto) <= 40),           -- posto/graduação
  unidade            text CHECK (char_length(unidade) <= 60),         -- ex.: 1º BPRv
  -- administrador: vê as estatísticas e cadastra/bloqueia pessoas | consulta: só vê as estatísticas
  nivel              text NOT NULL CHECK (nivel IN ('administrador', 'consulta')),
  senha_hash         text NOT NULL,                                   -- scrypt com sal; a senha nunca é gravada
  trocar_senha       boolean NOT NULL DEFAULT true,                   -- obriga a criar senha nova no próximo acesso
  ativo              boolean NOT NULL DEFAULT true,
  pendente           boolean NOT NULL DEFAULT false,                  -- pediu acesso pela tela e aguarda aprovação
  redefinir          boolean NOT NULL DEFAULT false,                  -- administrador liberou criar senha nova pelo "Solicitar acesso"
  -- o que a pessoa de nível "consulta" pode ver nas estatísticas (NULL = tudo, inclusive o que for acrescentado depois)
  perm_bprv          smallint[],                                      -- batalhões (1 a 6)
  perm_ind           text[],                                          -- indicadores (ex.: drogas, armas)
  perm_anos          text[],                                          -- anos (ex.: 2025)
  tentativas         smallint NOT NULL DEFAULT 0,                     -- senhas erradas seguidas
  bloqueado_ate      timestamptz,                                     -- bloqueio temporário após 5 erros
  criado_em          timestamptz NOT NULL DEFAULT now(),
  criado_por         bigint REFERENCES usuarios (id) ON DELETE SET NULL,
  senha_alterada_em  timestamptz,
  ultimo_acesso      timestamptz
);

-- Sessões abertas. Guarda só o "hash" do código da sessão: quem ler o banco não consegue usar as sessões.
CREATE TABLE sessoes (
  token_hash   bytea PRIMARY KEY,
  usuario_id   bigint NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  criada_em    timestamptz NOT NULL DEFAULT now(),
  ultimo_uso   timestamptz NOT NULL DEFAULT now(),
  expira_em    timestamptz NOT NULL,
  ip           inet,
  navegador    text
);
CREATE INDEX sessoes_usuario ON sessoes (usuario_id);
CREATE INDEX sessoes_expira ON sessoes (expira_em);

-- Registro (auditoria): entradas, erros de senha, bloqueios, trocas de senha e cadastros.
CREATE TABLE registro (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quando      timestamptz NOT NULL DEFAULT now(),
  usuario_id  bigint REFERENCES usuarios (id) ON DELETE SET NULL,
  usuario     text,               -- o que foi digitado (útil nas tentativas com usuário inexistente)
  acao        text NOT NULL,
  ip          inet,
  detalhe     text
);
CREATE INDEX registro_quando ON registro (quando DESC);

-- Permissões da aplicação
GRANT SELECT, INSERT, UPDATE, DELETE ON usuarios TO cprv_app;    -- administrador pode excluir (o registro guarda o histórico)
GRANT SELECT, INSERT, UPDATE, DELETE ON sessoes TO cprv_app;
GRANT SELECT, INSERT ON registro TO cprv_app;                    -- histórico não pode ser alterado nem apagado
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO cprv_app;
), -- recebe a senha provisória
  -- administrador: vê as estatísticas e cadastra/bloqueia pessoas | consulta: só vê as estatísticas
  nivel              text NOT NULL CHECK (nivel IN ('administrador', 'consulta')),
  senha_hash         text NOT NULL,                                   -- scrypt com sal; a senha nunca é gravada
  trocar_senha       boolean NOT NULL DEFAULT true,                   -- obriga a criar senha nova no próximo acesso
  ativo              boolean NOT NULL DEFAULT true,
  tentativas         smallint NOT NULL DEFAULT 0,                     -- senhas erradas seguidas
  bloqueado_ate      timestamptz,                                     -- bloqueio temporário após 5 erros
  criado_em          timestamptz NOT NULL DEFAULT now(),
  criado_por         bigint REFERENCES usuarios (id),
  senha_alterada_em  timestamptz,
  ultimo_acesso      timestamptz
);

-- Sessões abertas. Guarda só o "hash" do código da sessão: quem ler o banco não consegue usar as sessões.
CREATE TABLE sessoes (
  token_hash   bytea PRIMARY KEY,
  usuario_id   bigint NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  criada_em    timestamptz NOT NULL DEFAULT now(),
  ultimo_uso   timestamptz NOT NULL DEFAULT now(),
  expira_em    timestamptz NOT NULL,
  ip           inet,
  navegador    text
);
CREATE INDEX sessoes_usuario ON sessoes (usuario_id);
CREATE INDEX sessoes_expira ON sessoes (expira_em);

-- Registro (auditoria): entradas, erros de senha, bloqueios, trocas de senha e cadastros.
CREATE TABLE registro (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quando      timestamptz NOT NULL DEFAULT now(),
  usuario_id  bigint REFERENCES usuarios (id) ON DELETE SET NULL,
  usuario     text,               -- o que foi digitado (útil nas tentativas com usuário inexistente)
  acao        text NOT NULL,
  ip          inet,
  detalhe     text
);
CREATE INDEX registro_quando ON registro (quando DESC);

-- Permissões da aplicação
GRANT SELECT, INSERT, UPDATE ON usuarios TO cprv_app;            -- sem DELETE: pessoa sai = fica inativa
GRANT SELECT, INSERT, UPDATE, DELETE ON sessoes TO cprv_app;
GRANT SELECT, INSERT ON registro TO cprv_app;                    -- histórico não pode ser alterado nem apagado
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO cprv_app;
