import { z } from "zod";
import { inteiroOpcional, inteiroPositivo, inteiroPositivoOpcional, textoOpcional } from "./comum";

export const inspecaoModeloItemSchema = z.object({
    ordem: z.coerce.number().int().min(0).max(999),
    pergunta: z.string().trim().min(1).max(300),
    foto_obrigatoria: z.boolean().optional(),
});

export const inspecaoModeloSchema = z.object({
    nome: z.string().trim().min(1).max(150),
    ativo: z.boolean().optional(),
    abrir_os_automatico: z.boolean().optional(),
    itens: z.array(inspecaoModeloItemSchema).min(1).max(100),
});

/**
 * Ativar/desativar o módulo "Inspeção" numa máquina. Diferente do toggle cru
 * de monitoramento (só um boolean): aqui são campos que andam juntos —
 * ativar exige escolher um modelo, por isso precisa de validação de verdade
 * em vez de um Boolean(req.body?.ativo) direto no controller.
 */
export const inspecaoAtivarSchema = z
    .object({
        ativo: z.boolean(),
        modelo_id: inteiroPositivoOpcional,
        intervalo_dias: inteiroOpcional(1, 3650),
    })
    .refine((d) => !d.ativo || !!d.modelo_id, {
        message: "Escolha um modelo de checklist",
        path: ["modelo_id"],
    });

const respostaInspecaoItem = z.object({
    pergunta: z.string().trim().min(1).max(300),
    resposta: z.enum(["ok", "nao_ok", "nao_se_aplica"]),
    observacao: textoOpcional(1000),
});

export const inspecaoCriarSchema = z.object({
    maquina_id: inteiroPositivo,
    modelo_id: inteiroPositivo,
    respostas: z.array(respostaInspecaoItem).min(1).max(200),
});

/** Mesmo corpo de monitoramento/abrirOsAlertaSchema. */
export const inspecaoAbrirOsSchema = z.object({
    solicitante_id: inteiroPositivoOpcional,
});
