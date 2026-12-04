-- ===== EPI: histórico de troca de CA =====
-- CA (Certificado de Aprovação) é por modelo/fabricante, não muda a cada
-- compra — mas quando muda (renovação do fabricante, troca de marca), quem
-- ainda tem estoque do CA anterior perde o rastro assim que o campo
-- epi_tipos.ca é sobrescrito. Esta tabela é só uma foto automática desse
-- instante (não é lote: não acompanha o estoque remanescente ao vivo depois
-- disso, só registra "nessa troca, sobrava X unidades do CA anterior").

CREATE TABLE IF NOT EXISTS epi_ca_historico (
    id                   SERIAL PRIMARY KEY,
    empresa_id           UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    tipo_id              INTEGER NOT NULL REFERENCES epi_tipos(id) ON DELETE CASCADE,
    tipo_nome            TEXT NOT NULL, -- snapshot: o tipo pode ser renomeado depois
    ca_anterior          TEXT,
    validade_ca_anterior DATE,
    ca_novo              TEXT,
    validade_ca_novo     DATE,
    -- estoque_atual de ANTES de aplicar a entrada que disparou a troca —
    -- quanto já estava no almoxarifado (presumivelmente do CA anterior)
    estoque_no_momento   INTEGER NOT NULL,
    trocado_por          INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    criado_em            TIMESTAMPTZ NOT NULL DEFAULT now()
);
