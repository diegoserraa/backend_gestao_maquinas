import Anthropic from "@anthropic-ai/sdk";
import { logger } from "../config/logger";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { MaquinaRepository } from "../repositories/MaquinaRepository";
import { OsMaterialRepository } from "../repositories/OsMaterialRepository";
import { ErroHttp } from "../utils/erros";

const log = logger.child({ modulo: "sugestao-ia" });

// Sintetizar histórico + resultado de busca na web numa recomendação
// coerente pede mais raciocínio do que só ler um recibo (ReciboIAService),
// por isso o padrão aqui é um Haiku — ainda o mais barato, mas dá pra trocar
// por um Sonnet via env se a qualidade da sugestão não for boa o bastante.
const MODELO = process.env.SUGESTAO_IA_MODELO || "claude-haiku-5-5";

const HISTORICO_LIMITE = 5;
const BUSCAS_WEB_MAXIMAS = 3;
const MATERIAIS_RECORRENTES_LIMITE = 5;

// cada causa/passo carrega a própria origem (em vez de um segundo campo
// solto tipo "baseado_no_historico") pra dar pro técnico um filtro
// Histórico/Web/Tudo na tela sem precisar de uma segunda chamada à API —
// o modelo já classifica tudo numa única resposta.
const ORIGEM_ENUM = ["historico", "web", "materiais", "geral"] as const;

const ITEM_COM_ORIGEM = {
    type: "object" as const,
    properties: {
        texto: { type: "string" },
        origem: {
            type: "string",
            enum: ORIGEM_ENUM,
            description:
                "De onde veio essa informação: 'historico' (O.S. anteriores dessa máquina), 'web' (pesquisa na internet), 'materiais' (padrão de troca de peça recorrente informado no prompt), 'geral' (raciocínio próprio, sem fonte específica).",
        },
    },
    required: ["texto", "origem"],
};

const REGISTRAR_SUGESTAO_TOOL = {
    name: "registrar_sugestao",
    description: "Registra a sugestão de diagnóstico e reparo pro técnico que vai atender a O.S.",
    input_schema: {
        type: "object" as const,
        properties: {
            causas_provaveis: {
                type: "array",
                items: ITEM_COM_ORIGEM,
                description: "Causas prováveis do problema descrito, da mais pra menos provável. Objetivo, sem rodeio.",
            },
            passos_recomendados: {
                type: "array",
                items: ITEM_COM_ORIGEM,
                description: "Passos práticos, em ordem, que o técnico deve seguir pra diagnosticar e resolver.",
            },
            pecas_possiveis: {
                type: "array",
                items: { type: "string" },
                description: "Peças/insumos que provavelmente serão necessários. Array vazio se não der pra saber ainda.",
            },
            observacao_seguranca: {
                type: ["string", "null"],
                description: "Alerta de segurança relevante pra esse reparo (ex.: travar/bloquear energia antes de abrir o painel). null se não houver nada específico.",
            },
        },
        required: ["causas_provaveis", "passos_recomendados", "pecas_possiveis"],
    },
};

export type OrigemSugestao = (typeof ORIGEM_ENUM)[number];

export interface ItemSugestao {
    texto: string;
    origem: OrigemSugestao;
}

export interface SugestaoIA {
    causas_provaveis: ItemSugestao[];
    passos_recomendados: ItemSugestao[];
    pecas_possiveis: string[];
    observacao_seguranca: string | null;
    fontes: { titulo: string; url: string }[];
    materiais_recorrentes: { descricao: string; vezes: number }[];
}

// o modelo às vezes "cita a si mesmo" e devolve o texto já entre aspas
// literais (ex.: `"\"Bloquear a energia...\""`) — tira esse par redundante
// pra não aparecer aspas sobrando no meio da frase na tela.
function semAspasSobrando(texto: string): string {
    const t = texto.trim();
    return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).trim() : t;
}

function formatarData(data?: string | Date | null): string {
    if (!data) return "data desconhecida";
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return "data desconhecida";
    return d.toLocaleDateString("pt-BR");
}

export class SugestaoIAService {
    private osRepo = new OrdemServicoRepository();
    private maquinaRepo = new MaquinaRepository();
    private materialRepo = new OsMaterialRepository();

    private client() {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) {
            throw new ErroHttp(503, "Sugestão por IA não está configurada no servidor (falta ANTHROPIC_API_KEY)");
        }
        return new Anthropic({ apiKey });
    }

    async gerar(osId: number, empresaId: string): Promise<SugestaoIA> {
        const os = await this.osRepo.buscarPorId(osId, empresaId);
        if (!os) {
            throw new ErroHttp(404, "O.S. não encontrada");
        }

        const maquina = await this.maquinaRepo.buscarPorId(os.maquina_id, empresaId);
        if (!maquina) {
            throw new ErroHttp(404, "Máquina da O.S. não encontrada");
        }

        const [historico, materiaisRecorrentes] = await Promise.all([
            this.osRepo.historicoFinalizadasPorMaquina(os.maquina_id, empresaId, osId, HISTORICO_LIMITE),
            this.materialRepo.materiaisRecorrentesPorMaquina(os.maquina_id, empresaId, osId, MATERIAIS_RECORRENTES_LIMITE),
        ]);

        const blocoHistorico = historico.length
            ? historico
                  .map(
                      (h) =>
                          `- [${formatarData(h.data_resolucao)}] Problema: "${h.descricao}" — Resolução aplicada: "${h.resolucao}"`
                  )
                  .join("\n")
            : "(sem O.S. finalizada anterior registrada nessa máquina)";

        const blocoMateriais = materiaisRecorrentes.length
            ? materiaisRecorrentes.map((m) => `- "${m.descricao}" trocado ${m.vezes}x nas últimas manutenções`).join("\n")
            : "(nenhuma peça trocada mais de uma vez nas O.S. anteriores dessa máquina)";

        const prompt = `
Você está ajudando um técnico de manutenção industrial a diagnosticar e resolver um problema numa máquina. Seja objetivo e prático — quem vai ler é um técnico de chão de fábrica, não um engenheiro.

MÁQUINA: ${maquina.nome} — fabricante "${maquina.fabricante}", modelo "${maquina.modelo}"

PROBLEMA ATUAL (O.S. #${os.id}, tipo ${os.tipo_manutencao ?? "não informado"}, prioridade ${os.prioridade ?? "não informada"}):
"${os.descricao}"

HISTÓRICO DESSA MESMA MÁQUINA (O.S. finalizadas mais recentes primeiro):
${blocoHistorico}

PEÇAS TROCADAS MAIS DE UMA VEZ NESSA MÁQUINA (sinal de causa raiz não resolvida, não desgaste normal):
${blocoMateriais}

Se for útil, pesquise na web (manuais técnicos, boletins do fabricante, fóruns de manutenção industrial) por causas comuns desse tipo de falha nesse modelo de equipamento.

Pra cada causa provável e cada passo recomendado, marque a origem ("historico" se veio do histórico de O.S. acima, "web" se veio da pesquisa, "materiais" se veio do padrão de peça recorrente acima, "geral" se foi só seu raciocínio). Se uma peça da lista de recorrentes for relevante, sugira algo concreto (ex.: trocar de marca/fornecedor, revisar a causa raiz) em vez de só repetir a troca. Depois registre a sugestão usando a ferramenta "registrar_sugestao".
        `.trim();

        const anthropic = this.client();

        let resposta;
        try {
            resposta = await anthropic.messages.create({
                model: MODELO,
                max_tokens: 2048,
                tools: [
                    {
                        type: "web_search_20260318",
                        name: "web_search",
                        max_uses: BUSCAS_WEB_MAXIMAS,
                    },
                    REGISTRAR_SUGESTAO_TOOL,
                ],
                messages: [{ role: "user", content: prompt }],
            });
        } catch (erro) {
            log.error({ err: erro, osId }, "falha ao chamar a API da Anthropic pra gerar sugestão");
            throw new ErroHttp(502, "Não foi possível gerar a sugestão agora. Tente novamente em instantes.");
        }

        const chamada = resposta.content.find(
            (bloco): bloco is Anthropic.ToolUseBlock => bloco.type === "tool_use" && (bloco as any).name === "registrar_sugestao"
        );
        if (!chamada) {
            throw new ErroHttp(502, "A IA não retornou uma sugestão válida. Tente novamente.");
        }

        const dados = chamada.input as {
            causas_provaveis?: unknown[];
            passos_recomendados?: unknown[];
            pecas_possiveis?: unknown[];
            observacao_seguranca?: string | null;
        };

        // fontes citadas — coleta todo resultado de busca na web que a API
        // trouxe nessa resposta, pra mostrar a origem da sugestão (confiança)
        const fontes: { titulo: string; url: string }[] = [];
        for (const bloco of resposta.content) {
            if (bloco.type !== "web_search_tool_result") continue;
            const conteudo = (bloco as any).content;
            if (!Array.isArray(conteudo)) continue; // erro de busca — sem resultado, ignora
            for (const resultado of conteudo) {
                if (resultado?.type === "web_search_result" && resultado.url) {
                    fontes.push({ titulo: resultado.title || resultado.url, url: resultado.url });
                }
            }
        }

        function normalizarItemComOrigem(v: unknown): ItemSugestao {
            if (v && typeof v === "object" && "texto" in v) {
                const obj = v as { texto?: unknown; origem?: unknown };
                const origem = ORIGEM_ENUM.includes(obj.origem as OrigemSugestao) ? (obj.origem as OrigemSugestao) : "geral";
                return { texto: semAspasSobrando(String(obj.texto ?? "")), origem };
            }
            // fallback defensivo — se o modelo devolver string solta em vez do objeto esperado
            return { texto: semAspasSobrando(String(v)), origem: "geral" };
        }

        return {
            causas_provaveis: Array.isArray(dados.causas_provaveis) ? dados.causas_provaveis.map(normalizarItemComOrigem) : [],
            passos_recomendados: Array.isArray(dados.passos_recomendados) ? dados.passos_recomendados.map(normalizarItemComOrigem) : [],
            pecas_possiveis: Array.isArray(dados.pecas_possiveis) ? dados.pecas_possiveis.map((v) => semAspasSobrando(String(v))) : [],
            observacao_seguranca: dados.observacao_seguranca ? semAspasSobrando(String(dados.observacao_seguranca)) : null,
            materiais_recorrentes: materiaisRecorrentes.map((m) => ({ descricao: m.descricao, vezes: m.vezes })),
            fontes,
        };
    }
}
