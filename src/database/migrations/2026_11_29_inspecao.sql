-- ===== Inspeção (checklist de segurança, estilo NR-12) =====
-- Módulo independente, mesmo padrão do monitoramento_ativo: não cria
-- cadastro novo de máquina, só liga em cima do que já existe. Rodar manual
-- no Supabase (dev pediu pra não aplicar automaticamente desta vez).

CREATE TABLE IF NOT EXISTS inspecao_modelos (
    id          SERIAL PRIMARY KEY,
    empresa_id  UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL,
    ativo       BOOLEAN NOT NULL DEFAULT true,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inspecao_modelo_itens (
    id          SERIAL PRIMARY KEY,
    modelo_id   INTEGER NOT NULL REFERENCES inspecao_modelos(id) ON DELETE CASCADE,
    ordem       INTEGER NOT NULL DEFAULT 0,
    pergunta    TEXT NOT NULL,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE maquinas ADD COLUMN IF NOT EXISTS inspecao_ativo BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE maquinas ADD COLUMN IF NOT EXISTS inspecao_modelo_id INTEGER REFERENCES inspecao_modelos(id) ON DELETE SET NULL;

-- periodicidade + lembrete automático, mesmo padrão de
-- intervalo_manutencao_dias/ultima_manutencao/proxima_manutencao que já
-- existe pra preventiva — intervalo fica opcional (NULL = sem lembrete)
ALTER TABLE maquinas ADD COLUMN IF NOT EXISTS inspecao_intervalo_dias INTEGER;
ALTER TABLE maquinas ADD COLUMN IF NOT EXISTS ultima_inspecao_em DATE;
ALTER TABLE maquinas ADD COLUMN IF NOT EXISTS proxima_inspecao_em DATE;
-- marca quando o lembrete já foi avisado, pra não notificar todo dia
-- enquanto a máquina continuar vencida (reseta a cada inspeção nova feita)
ALTER TABLE maquinas ADD COLUMN IF NOT EXISTS inspecao_ultima_notificacao_em DATE;

CREATE TABLE IF NOT EXISTS inspecoes (
    id           SERIAL PRIMARY KEY,
    maquina_id   INTEGER NOT NULL REFERENCES maquinas(id) ON DELETE CASCADE,
    modelo_id    INTEGER REFERENCES inspecao_modelos(id) ON DELETE SET NULL,
    modelo_nome  TEXT NOT NULL,       -- snapshot: o modelo pode ser editado/apagado depois
    tecnico_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    empresa_id   UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inspecao_respostas (
    id               SERIAL PRIMARY KEY,
    inspecao_id      INTEGER NOT NULL REFERENCES inspecoes(id) ON DELETE CASCADE,
    pergunta         TEXT NOT NULL,   -- snapshot: o item do modelo pode mudar depois
    resposta         TEXT NOT NULL CHECK (resposta IN ('ok','nao_ok','nao_se_aplica')),
    observacao       TEXT,
    ordem_servico_id INTEGER REFERENCES ordens_servico(id) ON DELETE SET NULL,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- foto por item de inspeção reaproveitando o bucket/tabela de anexos que já
-- existe (sem CHECK constraint de banco em anexos.origem — só validação em
-- código/zod, então a nova origem não exige mais nada aqui)
ALTER TABLE anexos ADD COLUMN IF NOT EXISTS inspecao_resposta_id INTEGER REFERENCES inspecao_respostas(id) ON DELETE CASCADE;
