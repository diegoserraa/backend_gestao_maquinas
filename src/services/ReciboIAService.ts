import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { logger } from "../config/logger";
import { IRascunhoRecibo } from "../interfaces/IosMaterial";
import { ErroHttp } from "../utils/erros";

const log = logger.child({ modulo: "recibo-ia" });

// Redimensiona antes de mandar pra API — é o que mantém o custo por recibo
// em frações de centavo (tamanho da imagem é o principal fator no preço
// de entrada). 1200px no lado maior é de sobra pra OCR de recibo impresso.
const LADO_MAXIMO_PX = 1200;

// Haiku é o modelo mais barato com visão — suficiente pra ler recibo, não
// precisa do modelo mais caro aqui.
const MODELO = process.env.RECIBO_IA_MODELO || "claude-haiku-5-5";

const EXTRAIR_ITENS_TOOL = {
    name: "registrar_itens_recibo",
    description: "Registra os itens lidos de um recibo/nota de compra.",
    input_schema: {
        type: "object" as const,
        properties: {
            loja: {
                type: ["string", "null"],
                description: "Nome da loja/fornecedor, se aparecer no recibo. null se não der pra identificar.",
            },
            itens: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        descricao: { type: "string", description: "Descrição do item exatamente como está no recibo" },
                        quantidade: { type: "number", description: "Quantidade comprada, 1 se não especificado" },
                        valor_unitario: { type: "number", description: "Valor unitário em reais (não o total da linha)" },
                        categoria: {
                            type: ["string", "null"],
                            description:
                                "Classificação GENÉRICA do tipo de peça, em minúsculas, 1-2 palavras (ex.: 'correia', 'rolamento', 'oleo lubrificante', 'parafuso', 'filtro', 'graxa', 'vedacao'). " +
                                "Use a mesma categoria pra itens do mesmo tipo mesmo que a descrição do recibo seja diferente (ex.: 'Correia V A-45' e 'Correia trapezoidal 4L450' são ambos categoria 'correia'). " +
                                "null se não der pra classificar com confiança.",
                        },
                    },
                    required: ["descricao", "quantidade", "valor_unitario", "categoria"],
                },
            },
        },
        required: ["itens"],
    },
};

export class ReciboIAService {

    private client() {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) {
            throw new ErroHttp(503, "Leitura automática de recibo não está configurada no servidor (falta ANTHROPIC_API_KEY)");
        }
        return new Anthropic({ apiKey });
    }

    async extrairDeFoto(buffer: Buffer, mimetype: string): Promise<IRascunhoRecibo> {
        const redimensionada = await sharp(buffer)
            .resize({ width: LADO_MAXIMO_PX, height: LADO_MAXIMO_PX, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();

        const anthropic = this.client();

        let resposta;
        try {
            resposta = await anthropic.messages.create({
                model: MODELO,
                max_tokens: 1024,
                tools: [EXTRAIR_ITENS_TOOL],
                tool_choice: { type: "tool", name: "registrar_itens_recibo" },
                messages: [
                    {
                        role: "user",
                        content: [
                            {
                                type: "image",
                                source: { type: "base64", media_type: "image/jpeg", data: redimensionada.toString("base64") },
                            },
                            {
                                type: "text",
                                text: "Esta é a foto de um recibo/nota de compra de peças ou materiais de manutenção industrial. Leia os itens comprados (descrição, quantidade, valor unitário) e registre usando a ferramenta disponível. Se não conseguir ler algum campo com confiança, faça a melhor estimativa a partir do que está visível.",
                            },
                        ],
                    },
                ],
            });
        } catch (erro) {
            log.error({ err: erro }, "falha ao chamar a API da Anthropic pra ler recibo");
            throw new ErroHttp(502, "Não foi possível processar a foto do recibo agora. Tente novamente ou preencha manualmente.");
        }

        const chamada = resposta.content.find((bloco) => bloco.type === "tool_use");
        if (!chamada || chamada.type !== "tool_use") {
            throw new ErroHttp(502, "A leitura do recibo não retornou um resultado válido");
        }

        const dados = chamada.input as { loja?: string | null; itens?: unknown[] };
        if (!Array.isArray(dados.itens) || dados.itens.length === 0) {
            throw new ErroHttp(400, "Não consegui identificar nenhum item nessa foto. Tente uma foto mais nítida ou preencha manualmente.");
        }

        return {
            loja: dados.loja ?? null,
            itens: dados.itens.map((item: any) => ({
                descricao: String(item.descricao ?? "").trim() || "Item não identificado",
                quantidade: Number(item.quantidade) > 0 ? Number(item.quantidade) : 1,
                valor_unitario: Number(item.valor_unitario) >= 0 ? Number(item.valor_unitario) : 0,
                categoria: item.categoria ? String(item.categoria).trim().toLowerCase() || null : null,
            })),
        };
    }
}
