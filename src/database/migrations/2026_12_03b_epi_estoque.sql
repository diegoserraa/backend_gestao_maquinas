-- ===== EPI: estoque (versão enxuta) =====
-- Só o essencial pra responder "vou ficar sem?": quantidade atual por tipo +
-- um teto mínimo opcional (pra virar alerta), com histórico de movimentos
-- (entrada manual, saída manual, saída automática por entrega) pra dar
-- rastro de auditoria. Sem fornecedor/custo/lote por enquanto.

ALTER TABLE epi_tipos ADD COLUMN IF NOT EXISTS estoque_atual INTEGER NOT NULL DEFAULT 0;
ALTER TABLE epi_tipos ADD COLUMN IF NOT EXISTS estoque_minimo INTEGER;

CREATE TABLE IF NOT EXISTS epi_estoque_movimentos (
    id               SERIAL PRIMARY KEY,
    empresa_id       UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    tipo_id          INTEGER NOT NULL REFERENCES epi_tipos(id) ON DELETE CASCADE,
    tipo_movimento   TEXT NOT NULL CHECK (tipo_movimento IN ('entrada', 'saida')),
    quantidade       INTEGER NOT NULL CHECK (quantidade > 0),
    motivo           TEXT,
    -- preenchido só quando a saída vem de uma entrega (automática) — null
    -- quando é lançamento manual (entrada de compra, saída por perda, ou o
    -- estorno automático de uma entrega cancelada)
    entrega_item_id  INTEGER REFERENCES epi_entrega_itens(id) ON DELETE SET NULL,
    criado_por       INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
