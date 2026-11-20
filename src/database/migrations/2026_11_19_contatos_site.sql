-- Contatos vindos do site institucional (zdmsolutions.com.br), fora do
-- sistema de gestão — sem empresa_id/usuario_id porque quem preenche não
-- está logado em nada, é visitante do site de marketing. Fica isolado de
-- propósito: lead comercial da ZDM, não dado operacional de cliente.
CREATE TABLE IF NOT EXISTS contatos_site (
    id         SERIAL PRIMARY KEY,
    origem     TEXT NOT NULL CHECK (origem IN ('zdm', 'mymaq')),
    intent     TEXT CHECK (intent IN ('demo', 'orcamento')),
    nome       TEXT NOT NULL,
    empresa    TEXT,
    email      TEXT NOT NULL,
    mensagem   TEXT NOT NULL,
    lido       BOOLEAN NOT NULL DEFAULT false,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contatos_site_criado_em ON contatos_site (criado_em DESC);
