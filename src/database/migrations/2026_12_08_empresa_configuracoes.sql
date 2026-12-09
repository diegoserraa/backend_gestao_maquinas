-- Configurações por empresa, no mesmo espírito de usuario_permissoes: uma
-- linha por chave habilitável, em vez de um blob JSONB. "valor" sempre como
-- texto ("true"/"false" pra boolean, a própria string pro enum) — quem
-- valida o tipo é o catálogo em código (src/configuracoes/catalogo.ts), não
-- o banco.
CREATE TABLE IF NOT EXISTS empresa_configuracoes (
    id             SERIAL PRIMARY KEY,
    empresa_id     UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    chave          TEXT NOT NULL,
    valor          TEXT NOT NULL,
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    UNIQUE (empresa_id, chave)
);
