import { z } from "zod";

const itemSchema = z.object({
    descricao: z.string().trim().min(1).max(200),
    quantidade: z.number().positive().max(100000),
    valor_unitario: z.number().min(0).max(10_000_000),
});

export const osMateriaisConfirmarSchema = z.object({
    itens: z.array(itemSchema).min(1).max(100),
    // cada item marca se veio do rascunho da I.A. (o técnico pode ter corrigido
    // o valor, mas a origem continua "ia" pra fins de auditoria) ou foi
    // digitado do zero
    origem: z.enum(["manual", "ia"]),
});
