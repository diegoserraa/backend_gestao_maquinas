-- ===== EPI: Grupo Homogêneo de Exposição (GHE) =====
-- Conceito de NR-9/PGR: colaboradores que fazem atividade parecida e correm o
-- mesmo risco formam um grupo, e esse grupo tem uma lista fixa de EPIs
-- obrigatórios. Isso permite comparar "o que a função exige" com "o que o
-- colaborador realmente tem em mãos" (relatório de conformidade).

CREATE TABLE IF NOT EXISTS epi_grupos (
    id          SERIAL PRIMARY KEY,
    empresa_id  UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL,
    descricao   TEXT,
    ativo       BOOLEAN NOT NULL DEFAULT true,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- quais tipos de EPI são obrigatórios pra esse grupo (N:N)
CREATE TABLE IF NOT EXISTS epi_grupo_tipos (
    grupo_id  INTEGER NOT NULL REFERENCES epi_grupos(id) ON DELETE CASCADE,
    tipo_id   INTEGER NOT NULL REFERENCES epi_tipos(id) ON DELETE CASCADE,
    PRIMARY KEY (grupo_id, tipo_id)
);

-- cada colaborador pertence a NO MÁXIMO um GHE (cobre o caso comum: a função
-- dele já define o grupo de risco). Se um dia precisar de mais de um grupo
-- por colaborador, isso vira tabela de junção — por ora, simples assim.
ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS grupo_id INTEGER REFERENCES epi_grupos(id) ON DELETE SET NULL;
