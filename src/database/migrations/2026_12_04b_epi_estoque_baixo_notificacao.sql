-- ===== EPI: alerta de estoque baixo (evento, não cron) =====
-- Dedup da notificação de "cruzou o mínimo" — limpo automaticamente quando
-- uma entrada recompõe o estoque acima do mínimo (ver aplicarMovimentoEstoque
-- em EpiTipoRepository), pra poder avisar de novo numa próxima queda.

ALTER TABLE epi_tipos ADD COLUMN IF NOT EXISTS estoque_baixo_notificado_em TIMESTAMPTZ;
