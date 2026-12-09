import { z } from "zod";

export const configuracaoValorSchema = z.object({
    valor: z.string().trim().min(1).max(50),
});
