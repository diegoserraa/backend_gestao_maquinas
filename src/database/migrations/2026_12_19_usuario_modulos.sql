-- Acesso a módulo por usuário (dentro do que a empresa já contratou). Sem
-- registro = SEM RESTRIÇÃO (vê tudo que a empresa contratou, inclusive módulo
-- novo contratado depois) — mesmo espírito de empresa_modulos: só um registro
-- explícito "permitido = false" tira o acesso.
CREATE TABLE usuario_modulos (
    id SERIAL PRIMARY KEY,
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    modulo TEXT NOT NULL,
    permitido BOOLEAN NOT NULL DEFAULT true,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por INT REFERENCES usuarios(id),
    UNIQUE (usuario_id, modulo)
);
