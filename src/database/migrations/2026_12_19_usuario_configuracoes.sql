-- Preferências por USUÁRIO (não por empresa) — mesmo espírito de
-- empresa_configuracoes: uma linha por chave, valor sempre como texto, quem
-- valida o formato é o código (não o banco). Primeiro uso: quais módulos
-- aparecem no dashboard de cada gestor (um pode querer só Manutenção, outro
-- só Monitoramento + EPI) — mas a chave/valor genérica deixa espaço pra
-- outras preferências pessoais depois, sem precisar de outra migration.
CREATE TABLE IF NOT EXISTS usuario_configuracoes (
    id             SERIAL PRIMARY KEY,
    usuario_id     INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    chave          TEXT NOT NULL,
    valor          TEXT NOT NULL,
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (usuario_id, chave)
);
