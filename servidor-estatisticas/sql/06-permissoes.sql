-- Atualização: o administrador escolhe o que cada pessoa de nível "consulta" pode ver
-- (batalhões, indicadores e anos). NULL = tudo. Pode rodar mais de uma vez sem problema.
--   Linux:   sudo -u postgres psql -d cprv_estatisticas -f sql/06-permissoes.sql
--   Windows: scripts\atualizar-banco.ps1
\set ON_ERROR_STOP on
SET ROLE cprv_dono;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS perm_bprv smallint[];
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS perm_ind  text[];
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS perm_anos text[];
RESET ROLE;
SELECT column_name FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name LIKE 'perm_%' ORDER BY 1;
