-- Itens de material/peça vinculados a uma O.S. — origem "manual" (técnico
-- digitou) ou "ia" (extraído automaticamente de foto de recibo). Não
-- substitui ordens_servico.valor_gasto (continua existindo, editável à
-- mão); a soma desses itens só SUGERE o valor ao finalizar.
CREATE TABLE IF NOT EXISTS os_materiais (
    id               BIGSERIAL PRIMARY KEY,
    ordem_servico_id INTEGER NOT NULL REFERENCES ordens_servico(id) ON DELETE CASCADE,
    empresa_id       UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    descricao        TEXT NOT NULL,
    quantidade       NUMERIC(10,2) NOT NULL DEFAULT 1,
    valor_unitario   NUMERIC(12,2) NOT NULL DEFAULT 0,
    valor_total      NUMERIC(12,2) NOT NULL DEFAULT 0,
    origem           VARCHAR(10) NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'ia')),
    criado_por       INTEGER REFERENCES usuarios(id),
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_os_materiais_os ON os_materiais (ordem_servico_id);
CREATE INDEX IF NOT EXISTS idx_os_materiais_empresa ON os_materiais (empresa_id);
