-- Checklist (modelo de inspeção) pode exigir foto quando UM ITEM ESPECÍFICO
-- for respondido "nao_ok" — configurável pergunta a pergunta, não um toggle
-- do checklist inteiro (nem todo item de segurança precisa de evidência
-- fotográfica).
ALTER TABLE inspecao_modelo_itens ADD COLUMN IF NOT EXISTS foto_obrigatoria BOOLEAN NOT NULL DEFAULT false;

-- Checklist pode abrir O.S. corretiva automaticamente pra qualquer item
-- respondido "nao_ok" — esse aqui é por MODELO inteiro (política da empresa
-- pra aquele tipo de máquina), diferente do foto_obrigatoria acima que é
-- por pergunta.
ALTER TABLE inspecao_modelos ADD COLUMN IF NOT EXISTS abrir_os_automatico BOOLEAN NOT NULL DEFAULT false;
