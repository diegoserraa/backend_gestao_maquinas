import { z } from "zod";
import { inteiroOpcional, inteiroPositivo, inteiroPositivoOpcional, semValor, textoOpcional } from "./comum";

// vem de multipart (upload da imagem), então tudo chega como texto
export const maquinaSchema = z.object({
    nome: z.string().trim().min(1).max(150),
    modelo: z.string().trim().min(1).max(100),
    fabricante: textoOpcional(100),
    ano: inteiroOpcional(1900, 2100),
    setor_id: inteiroPositivo,
    status: textoOpcional(30),
    intervalo_manutencao_dias: inteiroOpcional(0, 3650),
    ultima_manutencao: z.preprocess(
        semValor,
        z.string().regex(/^\d{4}-\d{2}-\d{2}/, "use o formato AAAA-MM-DD").optional()
    ),
});

/** "Vincular máquina do cliente" — cadastro enxuto pra quem contratou
 * Monitoramento e/ou Inspeção avulso (sem Manutenção) e já gerencia o
 * próprio parque em outro sistema (ver MaquinaService.criarVinculoExterno).
 * JSON puro (sem upload), por isso bem mais curto que maquinaSchema.
 * "modulo" decide o que a máquina nasce fazendo: monitorada (padrão,
 * compatível com o comportamento anterior) ou com Inspeção já ativa — nesse
 * caso exige modelo de checklist, igual `inspecaoAtivarSchema`. */
export const vinculoExternoSchema = z
    .object({
        nome: z.string().trim().min(1).max(150),
        setor_id: inteiroPositivo,
        referencia_externa: textoOpcional(150),
        sistema_origem: textoOpcional(100),
        observacao: textoOpcional(500),
        modulo: z.enum(["monitoramento", "inspecao"]).optional().default("monitoramento"),
        inspecao_modelo_id: inteiroPositivoOpcional,
        inspecao_intervalo_dias: inteiroOpcional(1, 3650),
    })
    .refine((d) => d.modulo !== "inspecao" || !!d.inspecao_modelo_id, {
        message: "Escolha um modelo de checklist",
        path: ["inspecao_modelo_id"],
    });
