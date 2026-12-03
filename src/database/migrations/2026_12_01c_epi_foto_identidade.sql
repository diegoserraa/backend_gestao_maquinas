-- ===== Foto de identidade no momento da entrega (ao lado da assinatura) =====
-- Reforça a prova de quem assinou: diferente da foto de PERFIL do colaborador
-- (cadastro, mutável), esta é tirada NA HORA da entrega e nunca muda depois —
-- mesmo tratamento de imutabilidade da assinatura (sem rota de editar/
-- excluir, upload direto pelo EpiEntregaService, nunca pela tabela de anexos).
-- Nullable no banco só por compatibilidade com fichas já criadas antes desta
-- coluna existir; a partir de agora o schema (zod) exige o campo sempre.

ALTER TABLE epi_entregas ADD COLUMN IF NOT EXISTS foto_identidade_url TEXT;
