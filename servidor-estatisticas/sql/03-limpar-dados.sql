-- APAGA TODAS as pessoas cadastradas, sessões e o registro de acessos (o banco volta vazio, como recém-criado).
-- Uso: só para tirar dados de teste antes de começar a usar de verdade. NÃO rode depois que estiver em uso.
--   Linux:   sudo -u postgres psql -d cprv_estatisticas -f sql/03-limpar-dados.sql
--   Windows: scripts\limpar-banco.ps1
\set ON_ERROR_STOP on
SET ROLE cprv_dono;
TRUNCATE registro, sessoes, usuarios RESTART IDENTITY;
RESET ROLE;
SELECT (SELECT count(*) FROM usuarios) AS pessoas, (SELECT count(*) FROM registro) AS registros;
