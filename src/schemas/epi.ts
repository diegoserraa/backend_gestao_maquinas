import { z } from "zod";
import { inteiroOpcional, inteiroPositivo, inteiroPositivoOpcional, textoOpcional } from "./comum";

export const colaboradorSchema = z.object({
    nome: z.string().trim().min(1).max(150),
    matricula: textoOpcional(50),
    cargo: textoOpcional(100),
    setor: textoOpcional(100),
    data_admissao: textoOpcional(10), // YYYY-MM-DD
    // GHE (grupo homogêneo de exposição) — null/ausente = sem grupo definido
    grupo_id: inteiroPositivoOpcional,
});

const colaboradorImportacaoItemSchema = z.object({
    // sem .min(1): linha de planilha sem nome é IGNORADA pelo service (contada em
    // "ignorados"), não rejeita o lote inteiro — diferente do cadastro manual
    nome: z.string().trim().max(150).default(""),
    matricula: textoOpcional(50),
    cargo: textoOpcional(100),
    setor: textoOpcional(100),
    data_admissao: textoOpcional(10),
});

/** Importação em lote (planilha) — teto generoso mas finito, mesmo espírito
 * de LIMITE_ETIQUETAS (evita payload absurdo travando o servidor). */
export const colaboradorImportarSchema = z.object({
    itens: z.array(colaboradorImportacaoItemSchema).min(1).max(2000),
});

export const epiTipoSchema = z.object({
    nome: z.string().trim().min(1).max(150),
    ca: textoOpcional(30),
    validade_ca: textoOpcional(10), // YYYY-MM-DD
    vida_util_dias: inteiroOpcional(1, 3650),
    // teto mínimo de estoque opcional — vira alerta no Relatório quando estoque_atual cai abaixo
    estoque_minimo: inteiroOpcional(0, 999999),
});

export const epiEstoqueMovimentoSchema = z.object({
    tipo_movimento: z.enum(["entrada", "saida"]),
    quantidade: z.coerce.number().int().min(1).max(100_000),
    motivo: textoOpcional(300),
    // só fazem sentido numa "entrada" (lote novo chegando) — o service ignora
    // esses campos se vierem numa "saida"
    novo_ca: textoOpcional(30),
    nova_validade_ca: textoOpcional(10), // YYYY-MM-DD
    // dá saída do que sobrava do CA anterior na mesma hora da troca — só
    // some sentido junto com novo_ca/nova_validade_ca
    encerrar_lote_anterior: z.coerce.boolean().optional(),
    motivo_encerramento: textoOpcional(300),
});

const ASSINATURA_PREFIXO = "data:image/png;base64,";
const FOTO_IDENTIDADE_PREFIXO = "data:image/jpeg;base64,";

const itemEntregaSchema = z.object({
    tipo_id: inteiroPositivo,
    quantidade: z.coerce.number().int().min(1).max(999).default(1),
    motivo: z.enum(["entrega_inicial", "troca_desgaste", "perda", "reposicao", "outro"]),
});

/** `assinatura` é um PNG em base64 (canvas de assinatura) — prefixo e tamanho
 * validados aqui; o limite real de corpo da requisição já é imposto pelo
 * express.json() antes mesmo de chegar neste schema. */
export const epiEntregaCriarSchema = z.object({
    colaborador_id: inteiroPositivo,
    treinamento_realizado: z.boolean().optional().default(false),
    assinatura: z
        .string()
        .startsWith(ASSINATURA_PREFIXO, { message: "Assinatura inválida" })
        .max(300_000, { message: "Assinatura grande demais" }),
    // foto tirada NA HORA da entrega (câmera frontal), ao lado da assinatura —
    // reforça a prova de quem assinou; obrigatória a partir deste schema
    // (diferente da foto de perfil do colaborador, que é opcional e mutável)
    foto_identidade: z
        .string()
        .startsWith(FOTO_IDENTIDADE_PREFIXO, { message: "Foto de identidade inválida" })
        .max(1_000_000, { message: "Foto grande demais" }),
    itens: z.array(itemEntregaSchema).min(1).max(20),
});

export const epiItemCancelarSchema = z.object({
    motivo: z.string().trim().min(1).max(300),
});

/** GHE (grupo homogêneo de exposição) — teto de 50 tipos obrigatórios por
 * grupo é generoso (nenhuma função de verdade exige tantos EPIs diferentes). */
export const epiGrupoSchema = z.object({
    nome: z.string().trim().min(1).max(150),
    descricao: textoOpcional(300),
    tipo_ids: z.array(inteiroPositivo).max(50).default([]),
});
