-- Boletins Internos Reservados: acesso separado das Estatísticas (rodar UMA vez no phpMyAdmin, banco cprv, aba SQL).
-- Não apaga nada. Cada seção tem os próprios administradores:
--   nivel          (Estatísticas):   administrador | consulta | nenhum
--   perm_reservado (BI Reservados):  0 sem acesso | 1 consulta | 2 administrador
ALTER TABLE cprv_usuarios
  ADD COLUMN perm_reservado TINYINT(1) NOT NULL DEFAULT 0 AFTER perm_anos;
ALTER TABLE cprv_usuarios
  MODIFY nivel ENUM('administrador','consulta','nenhum') NOT NULL;
-- Primeiro administrador dos Reservados (troque 0000000 pelo RE):
-- UPDATE cprv_usuarios SET perm_reservado = 2 WHERE usuario = '0000000';
-- Pedido de acesso: o que a pessoa pediu (estatisticas, reservados)
ALTER TABLE cprv_usuarios
  ADD COLUMN pedido VARCHAR(40) NULL AFTER perm_reservado;
-- Login ISOLADO por área: a sessão vale só para a área em que a pessoa entrou (Estatísticas ou BI Reservados)
ALTER TABLE cprv_sessoes
  ADD COLUMN area ENUM('estatisticas','reservados') NOT NULL DEFAULT 'estatisticas' AFTER usuario_id;
