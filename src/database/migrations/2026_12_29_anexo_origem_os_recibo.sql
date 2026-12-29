-- Nova origem de anexo: foto do recibo de compra (materiais da O.S., lida
-- por I.A.) — vincula por ordem_servico_id, mesmo padrão de OS_ABERTURA/
-- OS_FECHAMENTO, então chk_anexo_vinculo não muda, só chk_anexo_origem.
--
-- ATENÇÃO: essas duas CHECK constraints não vieram de nenhuma migration
-- rastreada anteriormente (foram criadas direto no banco em algum
-- momento) — então "origem inválida" ao adicionar um novo tipo de anexo
-- é sempre esse constraint batendo, não o código TypeScript.
ALTER TABLE anexos DROP CONSTRAINT IF EXISTS chk_anexo_origem;
ALTER TABLE anexos ADD CONSTRAINT chk_anexo_origem
    CHECK (origem IN ('MAQUINA', 'OS_ABERTURA', 'OS_FECHAMENTO', 'INSPECAO_RESPOSTA', 'EPI_ENTREGA', 'OS_RECIBO'));
