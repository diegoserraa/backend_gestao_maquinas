-- ===== Aviso de EPI vencendo (1 dia antes), além do já existente "venceu" =====
-- Dedup separado do que já existe (notificado_vencimento_em / ca_notificado_em),
-- que é do aviso de "já venceu" — este é um aviso diferente, antecipado.

ALTER TABLE epi_entrega_itens ADD COLUMN IF NOT EXISTS notificado_vencendo_em DATE;
ALTER TABLE epi_tipos ADD COLUMN IF NOT EXISTS ca_notificado_vencendo_em DATE;
