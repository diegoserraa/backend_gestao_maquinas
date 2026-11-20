import { z } from "zod";
import { textoOpcional } from "./comum";

/** Formulário público do site institucional — sem upload, JSON puro. */
export const contatoSiteSchema = z.object({
    origem: z.enum(["zdm", "mymaq"]),
    intent: z.enum(["demo", "orcamento"]).optional(),
    nome: z.string().trim().min(1, "Informe o nome").max(150),
    empresa: textoOpcional(150),
    email: z.string().trim().min(1, "Informe o e-mail").email("E-mail inválido").max(200),
    mensagem: z.string().trim().min(1, "Escreva a mensagem").max(4000),
});
