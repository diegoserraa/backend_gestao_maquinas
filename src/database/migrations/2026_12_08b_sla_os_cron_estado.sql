-- SLA de atendimento (configurável por empresa em Configurações > Manutenção):
-- marca quando uma O.S. já foi avisada por estourar o prazo, pra não notificar
-- de novo a cada passada do cron.
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS sla_notificado_em TIMESTAMPTZ NULL;

-- Estado interno dos crons que passaram a rodar com horário/intervalo
-- configurável por empresa (preventiva, SLA) — não é uma config visível ao
-- gestor (isso fica em empresa_configuracoes), é só "quando rodei da última vez".
CREATE TABLE IF NOT EXISTS empresa_cron_estado (
    empresa_id     UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    job            TEXT NOT NULL,
    ultima_execucao TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (empresa_id, job)
);
