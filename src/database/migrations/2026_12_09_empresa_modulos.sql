-- Módulos contratados por empresa (Monitoramento, Inspeção, EPI — Manutenção
-- é a base do sistema, sempre incluída, não entra aqui) + valor mensal combinado.
--
-- Semântica importante: módulo SEM registro aqui = HABILITADO. Isso preserva
-- o comportamento de sempre pra toda empresa já existente e pra qualquer
-- empresa criada fora do painel admin (ex.: fixture de teste) — ninguém perde
-- acesso por padrão. Só um registro explícito com ativo = false desliga.
CREATE TABLE IF NOT EXISTS empresa_modulos (
    empresa_id     UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    modulo         TEXT NOT NULL,
    ativo          BOOLEAN NOT NULL DEFAULT false,
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    PRIMARY KEY (empresa_id, modulo)
);

ALTER TABLE empresas ADD COLUMN IF NOT EXISTS valor_mensal NUMERIC(10,2) NULL;
