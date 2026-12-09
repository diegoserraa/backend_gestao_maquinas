/** Catálogo único das configurações de empresa — espelha permissoes/catalogo.ts.
 * Cada chave aqui é o que pode existir em empresa_configuracoes; qualquer
 * outra é rejeitada. Serve tanto pra validar o PUT quanto pra devolver o
 * valor padrão quando a empresa nunca salvou nada pra aquela chave.
 *
 * A chave "pública" (a usada na URL, no banco e por quem consulta) é sempre
 * "modulo.chave" (ex.: "os.exigir_qr_iniciar") — mesma convenção de
 * permissoes/catalogo.ts, pra não ter duas formas diferentes de nomear a
 * mesma coisa no sistema. */

export type TipoConfiguracao = "boolean" | "enum" | "numero" | "ordem";

export interface ConfiguracaoDef {
    modulo: string;
    chave: string;
    rotulo: string;
    descricao: string;
    tipo: TipoConfiguracao;
    opcoes?: readonly string[];
    padrao: string;
    min?: number;
    max?: number;
}

/** Ordem crescente de gravidade — usada pra comparar "essa prioridade é
 * maior que aquela", não só pra listar as opções do enum. */
export const ORDEM_PRIORIDADE = ["BAIXA", "MEDIA", "ALTA", "CRITICA"] as const;

const DEFINICOES: readonly ConfiguracaoDef[] = [
    {
        modulo: "os",
        chave: "exigir_qr_iniciar",
        rotulo: "Exigir leitura do QR pra iniciar o atendimento",
        descricao: "O técnico só consegue iniciar o atendimento de uma O.S. escaneando o QR da máquina na hora, provando que está perto dela.",
        tipo: "boolean",
        padrao: "false",
    },
    {
        modulo: "os",
        chave: "exigir_foto_finalizar",
        rotulo: "Exigir foto ao finalizar qualquer O.S.",
        descricao: "Hoje isso já é obrigatório pra O.S. que nasceu de uma inspeção reprovada — essa opção estende a mesma exigência pra toda O.S.",
        tipo: "boolean",
        padrao: "false",
    },
    {
        modulo: "os",
        chave: "prioridade_padrao",
        rotulo: "Prioridade padrão sugerida em nova O.S.",
        descricao: "Só pré-seleciona esse valor no formulário de abertura — não bloqueia nada.",
        tipo: "enum",
        opcoes: ORDEM_PRIORIDADE,
        padrao: "MEDIA",
    },
    {
        modulo: "os",
        chave: "limite_os_por_tecnico",
        rotulo: "Limite de O.S. simultâneas por técnico",
        descricao: "Quantas O.S. (em qualquer etapa, menos finalizada/cancelada) um técnico pode ter ao mesmo tempo antes de não conseguir assumir outra.",
        tipo: "numero",
        padrao: "5",
        min: 1,
        max: 100,
    },
    {
        modulo: "os",
        chave: "exigir_ordem_prioridade",
        rotulo: "Exigir ordem de prioridade ao assumir O.S.",
        descricao: "O técnico só consegue assumir a O.S. aberta de maior prioridade — se tentar pegar uma fora de ordem, é bloqueado e orientado a falar com o gestor.",
        tipo: "boolean",
        padrao: "false",
    },
    {
        modulo: "os",
        chave: "ordem_prioridade",
        rotulo: "Ordem de atendimento por prioridade",
        descricao: "Do nível que o técnico deve atender primeiro pro último — só vale quando 'Exigir ordem de prioridade' estiver ligado.",
        tipo: "ordem",
        // do mais urgente pro menos urgente — inverso de ORDEM_PRIORIDADE
        // (que é crescente) porque aqui a leitura natural é "ordem de atendimento".
        padrao: [...ORDEM_PRIORIDADE].reverse().join(","),
    },
    {
        modulo: "os",
        chave: "sla_horas_critica",
        rotulo: "Prazo (horas) pra iniciar O.S. Crítica",
        descricao: "Se não for iniciada dentro desse prazo, o gestor é avisado.",
        tipo: "numero",
        padrao: "1",
        min: 1,
        max: 999,
    },
    {
        modulo: "os",
        chave: "sla_horas_alta",
        rotulo: "Prazo (horas) pra iniciar O.S. Alta",
        descricao: "Se não for iniciada dentro desse prazo, o gestor é avisado.",
        tipo: "numero",
        padrao: "4",
        min: 1,
        max: 999,
    },
    {
        modulo: "os",
        chave: "sla_horas_media",
        rotulo: "Prazo (horas) pra iniciar O.S. Média",
        descricao: "Se não for iniciada dentro desse prazo, o gestor é avisado.",
        tipo: "numero",
        padrao: "24",
        min: 1,
        max: 999,
    },
    {
        modulo: "os",
        chave: "sla_horas_baixa",
        rotulo: "Prazo (horas) pra iniciar O.S. Baixa",
        descricao: "Se não for iniciada dentro desse prazo, o gestor é avisado.",
        tipo: "numero",
        padrao: "72",
        min: 1,
        max: 999,
    },
    {
        modulo: "os",
        chave: "sla_intervalo_verificacao_minutos",
        rotulo: "Intervalo de verificação do SLA",
        descricao: "De quantos em quantos minutos o sistema confere se alguma O.S. estourou o prazo.",
        tipo: "numero",
        padrao: "15",
        min: 5,
        max: 1440,
    },
    {
        modulo: "os",
        chave: "preventiva_hora_execucao",
        rotulo: "Horário de geração das preventivas",
        descricao: "Hora do dia (0 a 23, horário de Brasília) em que o sistema gera automaticamente as O.S. preventivas vencidas.",
        tipo: "numero",
        padrao: "19",
        min: 0,
        max: 23,
    },
    {
        modulo: "monitoramento",
        chave: "auto_finalizar_ativo",
        rotulo: "Resolver alerta sozinho quando o sensor normalizar",
        descricao: "Se a leitura voltar ao normal e ficar assim por tempo suficiente, o alerta (e a O.S. gerada por ele, se ainda ninguém tiver começado a atender) se encerra sem precisar de um técnico.",
        tipo: "boolean",
        padrao: "false",
    },
    {
        modulo: "monitoramento",
        chave: "auto_finalizar_minutos",
        rotulo: "Minutos de normalidade pra confirmar a resolução",
        descricao: "Quanto tempo a leitura precisa ficar normal antes do sistema considerar o alerta realmente resolvido.",
        tipo: "numero",
        padrao: "15",
        min: 1,
        max: 1440,
    },
    {
        modulo: "monitoramento",
        chave: "intermitencia_limite_ocorrencias",
        rotulo: "Limite de resoluções automáticas antes de travar",
        descricao: "Se a mesma métrica resolver sozinha mais vezes que isso dentro da janela abaixo, o sistema para de fechar sozinho e exige que um humano investigue a causa raiz.",
        tipo: "numero",
        padrao: "3",
        min: 1,
        max: 50,
    },
    {
        modulo: "monitoramento",
        chave: "intermitencia_janela_horas",
        rotulo: "Janela de tempo pra considerar intermitência",
        descricao: "Período (em horas) usado pra contar quantas vezes a mesma métrica resolveu sozinha.",
        tipo: "numero",
        padrao: "24",
        min: 1,
        max: 720,
    },
] as const;

/** `chave` aqui já é a completa ("os.exigir_qr_iniciar"), pronta pra URL, banco e consulta. */
export const CATALOGO_CONFIGURACOES: readonly ConfiguracaoDef[] = DEFINICOES.map((d) => ({
    ...d,
    chave: `${d.modulo}.${d.chave}`,
}));

const PORCHAVE = new Map(CATALOGO_CONFIGURACOES.map((c) => [c.chave, c]));

export function buscarDefinicao(chaveCompleta: string): ConfiguracaoDef | undefined {
    return PORCHAVE.get(chaveCompleta);
}

export function configuracoesPorModulo(modulo: string): ConfiguracaoDef[] {
    return CATALOGO_CONFIGURACOES.filter((c) => c.modulo === modulo);
}
