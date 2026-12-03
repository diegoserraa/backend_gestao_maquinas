-- ===== EPI (controle de entrega de Equipamento de Proteção Individual) =====
-- Módulo independente, vendável separado: não depende de máquinas nem de O.S.
-- Rodar manual no Supabase (mesma convenção das migrations recentes).

CREATE TABLE IF NOT EXISTS colaboradores (
    id          SERIAL PRIMARY KEY,
    empresa_id  UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL,
    matricula   TEXT,
    cargo       TEXT,
    setor       TEXT,
    ativo       BOOLEAN NOT NULL DEFAULT true,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS epi_tipos (
    id               SERIAL PRIMARY KEY,
    empresa_id       UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome             TEXT NOT NULL,
    ca               TEXT,
    validade_ca      DATE,
    vida_util_dias   INTEGER,
    ativo            BOOLEAN NOT NULL DEFAULT true,
    ca_notificado_em DATE,   -- dedup do alerta de CA vencido
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- FICHA (cabeçalho): uma assinatura cobre todos os itens entregues junto.
-- IMUTÁVEL: nenhuma rota de UPDATE/DELETE existe em cima desta tabela.
CREATE TABLE IF NOT EXISTS epi_entregas (
    id                     SERIAL PRIMARY KEY,
    empresa_id             UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    colaborador_id         INTEGER NOT NULL REFERENCES colaboradores(id) ON DELETE RESTRICT,
    termo_texto            TEXT NOT NULL,   -- snapshot do termo de responsabilidade mostrado na hora
    assinatura_url         TEXT NOT NULL,   -- PNG no Storage, gravado só pelo EpiEntregaService
    treinamento_realizado  BOOLEAN NOT NULL DEFAULT false,
    entregue_por           INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    criado_em              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ITENS da ficha: um por tipo de EPI entregue naquele evento.
CREATE TABLE IF NOT EXISTS epi_entrega_itens (
    id                        SERIAL PRIMARY KEY,
    entrega_id                INTEGER NOT NULL REFERENCES epi_entregas(id) ON DELETE CASCADE,
    tipo_id                   INTEGER REFERENCES epi_tipos(id) ON DELETE SET NULL,
    tipo_nome                 TEXT NOT NULL,   -- snapshot: o tipo pode ser editado/apagado depois
    ca_no_momento             TEXT,            -- snapshot do CA vigente na hora
    quantidade                INTEGER NOT NULL DEFAULT 1,
    motivo                    TEXT NOT NULL CHECK (motivo IN ('entrega_inicial','troca_desgaste','perda','reposicao','outro')),
    proxima_troca_em          DATE,            -- criado_em::date + tipo.vida_util_dias, se houver
    notificado_vencimento_em  DATE,            -- dedup do alerta de troca vencida
    cancelada_em              TIMESTAMPTZ,     -- NULL = válido; preenchido = anulado por correção (item errado)
    cancelada_motivo          TEXT,
    criado_em                 TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- foto complementar opcional (colaborador com os itens em mãos), ligada à
-- FICHA inteira — reaproveita o bucket/tabela de anexos que já existe, mesma
-- técnica de inspecao_resposta_id
ALTER TABLE anexos ADD COLUMN IF NOT EXISTS epi_entrega_id INTEGER REFERENCES epi_entregas(id) ON DELETE CASCADE;

-- anexos tem DOIS CHECK constraints no banco (criados fora das migrations
-- rastreadas, não documentados em nenhum .sql deste diretório) que travam
-- origem/vínculo: chk_anexo_origem (lista fechada de valores de "origem") e
-- chk_anexo_vinculo (exige exatamente UM dos FKs preenchido). Os dois
-- precisam incluir EPI_ENTREGA/epi_entrega_id, senão o upload de foto
-- complementar falha com "violates check constraint".
ALTER TABLE anexos DROP CONSTRAINT IF EXISTS chk_anexo_origem;
ALTER TABLE anexos ADD CONSTRAINT chk_anexo_origem
    CHECK (origem = ANY (ARRAY['MAQUINA','OS_ABERTURA','OS_FECHAMENTO','INSPECAO_RESPOSTA','EPI_ENTREGA']));

ALTER TABLE anexos DROP CONSTRAINT IF EXISTS chk_anexo_vinculo;
ALTER TABLE anexos ADD CONSTRAINT chk_anexo_vinculo
    CHECK (
        (maquina_id IS NOT NULL AND ordem_servico_id IS NULL AND inspecao_resposta_id IS NULL AND epi_entrega_id IS NULL) OR
        (maquina_id IS NULL AND ordem_servico_id IS NOT NULL AND inspecao_resposta_id IS NULL AND epi_entrega_id IS NULL) OR
        (maquina_id IS NULL AND ordem_servico_id IS NULL AND inspecao_resposta_id IS NOT NULL AND epi_entrega_id IS NULL) OR
        (maquina_id IS NULL AND ordem_servico_id IS NULL AND inspecao_resposta_id IS NULL AND epi_entrega_id IS NOT NULL)
    );
