-- ===== Data de admissão + suporte a importação em lote de colaboradores =====

ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS data_admissao DATE;
