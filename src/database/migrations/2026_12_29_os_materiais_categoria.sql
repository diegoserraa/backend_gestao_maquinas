-- Categoria genérica do item ("correia", "rolamento", "óleo lubrificante"...)
-- — resolve o problema de cada loja nomear a mesma peça diferente no
-- recibo, permitindo agrupar por categoria em relatórios em vez de
-- comparar o texto literal da descrição.
ALTER TABLE os_materiais ADD COLUMN IF NOT EXISTS categoria TEXT;

COMMENT ON TABLE os_materiais IS 'Itens de material/peça vinculados a uma O.S. — vêm de leitura de recibo por I.A. ou digitados manualmente pelo técnico ao finalizar.';
COMMENT ON COLUMN os_materiais.id IS 'Identificador interno do item.';
COMMENT ON COLUMN os_materiais.ordem_servico_id IS 'A O.S. em que esse material foi usado.';
COMMENT ON COLUMN os_materiais.empresa_id IS 'Empresa dona do registro (isolamento multi-tenant).';
COMMENT ON COLUMN os_materiais.descricao IS 'Descrição literal do item, como apareceu no recibo ou como o técnico digitou — pode variar de loja pra loja mesmo pra mesma peça física.';
COMMENT ON COLUMN os_materiais.quantidade IS 'Quantidade comprada/usada desse item.';
COMMENT ON COLUMN os_materiais.valor_unitario IS 'Valor unitário em reais.';
COMMENT ON COLUMN os_materiais.valor_total IS 'quantidade × valor_unitario, calculado no momento do salvamento (não vem do recibo).';
COMMENT ON COLUMN os_materiais.categoria IS 'Classificação genérica do tipo de peça (ex.: "correia", "rolamento", "óleo lubrificante"), sugerida pela I.A. ao ler o recibo e corrigível pelo técnico — é o campo usado pra agrupar em relatórios, não a descrição literal.';
COMMENT ON COLUMN os_materiais.origem IS '"manual" = técnico digitou do zero; "ia" = veio de leitura automática de recibo (pode ter sido corrigido depois).';
COMMENT ON COLUMN os_materiais.criado_por IS 'Usuário que registrou esse item.';
COMMENT ON COLUMN os_materiais.criado_em IS 'Data/hora em que o item foi salvo no banco.';
