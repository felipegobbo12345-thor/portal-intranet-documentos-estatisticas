-- Cria o banco SÓ da área restrita de Estatísticas (login, níveis de acesso, sessões e registro).
-- Rode UMA vez, como superusuário do PostgreSQL, passando a senha do usuário da aplicação:
--   Linux:   sudo -u postgres psql -v senha_app='...' -f sql/01-criar-banco.sql
--   Windows: scripts\criar-banco.ps1   (lê a senha do arquivo .env e pede a senha do "postgres")
--
-- Papéis (usuários do banco):
--   cprv_dono -> dono das tabelas; não faz login (só o administrador do servidor usa, via SET ROLE)
--   cprv_app  -> o que a aplicação usa: só lê e grava dados; não cria nem apaga tabelas;
--                no "registro" só pode INSERIR e LER (ninguém apaga nem altera o histórico pela aplicação)
\set ON_ERROR_STOP on

CREATE ROLE cprv_dono NOLOGIN;
CREATE ROLE cprv_app LOGIN PASSWORD :'senha_app' CONNECTION LIMIT 20;

CREATE DATABASE cprv_estatisticas OWNER cprv_dono ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE cprv_estatisticas FROM PUBLIC;
GRANT CONNECT ON DATABASE cprv_estatisticas TO cprv_app;

\connect cprv_estatisticas
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO cprv_dono;
GRANT USAGE ON SCHEMA public TO cprv_app;

SET ROLE cprv_dono;
\ir 02-esquema.sql
RESET ROLE;
