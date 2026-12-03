-- ===== Foto do colaborador (carteirinha digital de EPI) =====
-- Pedido do usuário: o crachá sem foto não dá pra conferir visualmente quem
-- é quem. Foto é OPCIONAL e mutável (diferente da assinatura da entrega,
-- que é imutável) — o colaborador pode trocar a foto quando quiser.

ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS foto_url TEXT;
