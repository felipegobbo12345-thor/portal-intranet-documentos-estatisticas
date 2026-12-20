-- Atualização: o policial pede o acesso pela tela "Solicitar acesso" (cria a própria senha) e o administrador aprova.
-- Também remove o campo de e-mail (o sistema não envia e-mail). Pode rodar mais de uma vez sem problema.
--   Linux:   sudo -u postgres psql -d cprv_estatisticas -f sql/04-pedidos.sql -f sql/05-excluir.sql
--   Windows: scripts\atualizar-banco.ps1
\set ON_ERROR_STOP on
SET ROLE cprv_dono;
ALTER TABLE usuarios DROP COLUMN IF EXISTS email;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pendente  boolean NOT NULL DEFAULT false;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS redefinir boolean NOT NULL DEFAULT false;
RESET ROLE;
SELECT column_name FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name IN ('pendente', 'redefinir', 'email') ORDER BY 1;
