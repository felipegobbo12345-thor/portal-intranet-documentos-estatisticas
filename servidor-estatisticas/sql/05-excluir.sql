-- Atualização: o administrador pode EXCLUIR pessoas (antes só desativava).
-- O histórico (registro) continua: guarda o usuário em texto e só perde a ligação com o cadastro.
-- Pode rodar mais de uma vez sem problema.
--   Linux:   sudo -u postgres psql -d cprv_estatisticas -f sql/05-excluir.sql
--   Windows: scripts\atualizar-banco.ps1
\set ON_ERROR_STOP on
SET ROLE cprv_dono;
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_criado_por_fkey;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES usuarios (id) ON DELETE SET NULL;
GRANT DELETE ON usuarios TO cprv_app;
RESET ROLE;
SELECT has_table_privilege('cprv_app', 'usuarios', 'DELETE') AS pode_excluir;
