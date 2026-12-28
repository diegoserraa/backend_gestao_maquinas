-- Índices compostos pra consultas de dashboard de técnico/operador (filtram por
-- empresa_id + id_tecnico ou id_solicitante). Hoje só existe índice em empresa_id
-- e empresa_id+status; sob carga, essas consultas varrem mais linhas do que precisam.
-- Achado no teste de carga k6 em 2026-12-27.
CREATE INDEX IF NOT EXISTS idx_ordens_servico_empresa_tecnico ON ordens_servico (empresa_id, id_tecnico);
CREATE INDEX IF NOT EXISTS idx_ordens_servico_empresa_solicitante ON ordens_servico (empresa_id, id_solicitante);
