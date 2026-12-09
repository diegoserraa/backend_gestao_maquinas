-- ============================================================
-- Auto-resolver de alerta de monitoramento + detecção de intermitência.
-- Rodar uma vez no SQL editor do Supabase.
-- ============================================================

-- Quando a leitura voltou ao normal (passou a histerese) mas ainda não
-- ficou tempo suficiente assim pra confirmar — espelha o "fora_desde" que
-- já existe pra confirmar a entrada no alerta.
ALTER TABLE telemetria_alerta_estado ADD COLUMN IF NOT EXISTS normal_desde TIMESTAMPTZ NULL;

-- Marca que o próprio sistema resolveu o alerta (sensor confirmou
-- normalidade), não um humano clicando "resolver" — usado pra contar
-- quantas vezes isso aconteceu numa janela (detectar intermitência) e pra
-- diferenciar nos relatórios.
ALTER TABLE telemetria_alertas ADD COLUMN IF NOT EXISTS fechado_automaticamente BOOLEAN NOT NULL DEFAULT false;

-- Uma vez marcado, esse alerta específico nunca mais fecha sozinho — só um
-- humano resolve manualmente. Evita o loop "abre, normaliza, fecha sozinho,
-- piora de novo" esconder um problema real de causa raiz.
ALTER TABLE telemetria_alertas ADD COLUMN IF NOT EXISTS intermitente BOOLEAN NOT NULL DEFAULT false;
