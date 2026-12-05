export interface IColaborador {
    id?: number;
    empresa_id?: string;
    nome: string;
    matricula?: string | null;
    cargo?: string | null;
    setor?: string | null;
    data_admissao?: Date | string | null;
    ativo?: boolean;
    /** foto de perfil — opcional e mutável (diferente da assinatura da entrega, que é imutável) */
    foto_url?: string | null;
    /** GHE (Grupo Homogêneo de Exposição) — define quais EPIs são obrigatórios pra esse colaborador */
    grupo_id?: number | null;
    grupo_nome?: string | null;
    criado_em?: Date;
}

/** Um item de importação em lote (planilha) — campos já mapeados pelo
 * "de-para" feito no front, antes de chegar aqui. */
export interface IColaboradorImportacao {
    nome: string;
    matricula?: string;
    cargo?: string;
    setor?: string;
    data_admissao?: string;
}

export interface IResultadoImportacao {
    criados: number;
    /** matrícula já existia em alguém ATIVO — pulado de propósito, nunca atualiza */
    jaExistentes: number;
    ignorados: number;
}

export interface IEpiTipo {
    id?: number;
    empresa_id?: string;
    nome: string;
    ca?: string | null;
    validade_ca?: Date | string | null;
    vida_util_dias?: number | null;
    ativo?: boolean;
    ca_notificado_em?: Date | string | null;
    /** quantidade em mãos no almoxarifado — sobe por entrada manual, desce
     * automaticamente a cada entrega (e volta se o item for cancelado) */
    estoque_atual?: number;
    /** teto mínimo opcional — abaixo disso vira alerta no Relatório; null = sem alerta configurado */
    estoque_minimo?: number | null;
    /** dedup do aviso de estoque baixo — limpo automaticamente quando uma
     * entrada recompõe o estoque acima do mínimo (ver aplicarMovimentoEstoque) */
    estoque_baixo_notificado_em?: Date | string | null;
    criado_em?: Date;
}

export type TipoMovimentoEstoqueEpi = "entrada" | "saida";

/** Foto automática do instante em que o CA de um tipo é trocado (reposição
 * de estoque com CA/validade novos) — não é lote, não acompanha estoque ao
 * vivo depois disso, só registra quanto sobrava do CA anterior naquele
 * momento, pra consulta/auditoria futura. */
export interface IEpiCaHistorico {
    id?: number;
    empresa_id?: string;
    tipo_id: number;
    tipo_nome: string;
    ca_anterior: string | null;
    validade_ca_anterior: Date | string | null;
    ca_novo: string | null;
    validade_ca_novo: Date | string | null;
    estoque_no_momento: number;
    trocado_por?: number | null;
    trocado_por_nome?: string;
    criado_em?: Date;
}

export interface IEpiEstoqueMovimento {
    id?: number;
    empresa_id?: string;
    tipo_id: number;
    tipo_movimento: TipoMovimentoEstoqueEpi;
    quantidade: number;
    motivo?: string | null;
    entrega_item_id?: number | null;
    criado_por?: number | null;
    criado_em?: Date;
}

export type MotivoEntregaEpi = "entrega_inicial" | "troca_desgaste" | "perda" | "reposicao" | "outro";

export interface IEpiEntregaItem {
    id?: number;
    entrega_id?: number;
    tipo_id: number | null;
    tipo_nome: string;
    ca_no_momento: string | null;
    quantidade: number;
    motivo: MotivoEntregaEpi;
    proxima_troca_em?: Date | string | null;
    notificado_vencimento_em?: Date | string | null;
    cancelada_em?: Date | null;
    cancelada_motivo?: string | null;
    criado_em?: Date;
}

export interface IEpiEntrega {
    id?: number;
    empresa_id?: string;
    colaborador_id: number;
    termo_texto: string;
    assinatura_url: string;
    /** foto tirada na hora da entrega (câmera frontal), ao lado da assinatura — reforça quem assinou */
    foto_identidade_url?: string | null;
    treinamento_realizado: boolean;
    entregue_por: number;
    criado_em?: Date;
    itens?: IEpiEntregaItem[];
}

/** Entrada de `POST /epi/entregas` — um ou mais itens sob uma única assinatura. */
export interface INovaEpiEntrega {
    colaborador_id: number;
    treinamento_realizado?: boolean;
    assinatura: string; // data:image/png;base64,...
    foto_identidade: string; // data:image/jpeg;base64,...
    itens: {
        tipo_id: number;
        quantidade: number;
        motivo: MotivoEntregaEpi;
    }[];
}

/** GHE (Grupo Homogêneo de Exposição) — NR-9/PGR: colaboradores com atividade
 * parecida e mesmo risco, com uma lista fixa de EPIs obrigatórios. */
export interface IEpiGrupo {
    id?: number;
    empresa_id?: string;
    nome: string;
    descricao?: string | null;
    ativo?: boolean;
    criado_em?: Date;
    /** ids dos tipos de EPI obrigatórios pra esse grupo */
    tipo_ids?: number[];
    /** nomes dos tipos obrigatórios — só preenchido na listagem/leitura, pra exibir sem round-trip extra */
    tipos_nomes?: string[];
}

export type StatusConformidadeEpi = "ok" | "vencido" | "faltando";

export interface IItemConformidade {
    tipo_id: number;
    tipo_nome: string;
    status: StatusConformidadeEpi;
}

export interface IConformidadeColaborador {
    colaborador_id: number;
    colaborador_nome: string;
    matricula: string | null;
    foto_url: string | null;
    grupo_id: number;
    grupo_nome: string;
    itens: IItemConformidade[];
    completo: boolean;
}

/** Relatório de alto nível do módulo — pensado pra responder as perguntas
 * que auditoria de NR-6/PGR e gestão costumam fazer, além do que o sino de
 * notificação já cobre (vencido agora): tendência, risco próximo e lacunas
 * de cadastro. */
export interface IEpiRelatorio {
    conformidade: {
        totalAvaliados: number;
        completos: number;
        percentual: number;
        porGrupo: { grupo_id: number; grupo_nome: string; total: number; completos: number; percentual: number }[];
    };
    vencendoEm30Dias: {
        colaborador_id: number;
        colaborador_nome: string;
        matricula: string | null;
        tipo_id: number;
        tipo_nome: string;
        proxima_troca_em: string;
        dias_restantes: number;
    }[];
    caVencidoOuVencendo: {
        tipo_id: number;
        tipo_nome: string;
        ca: string | null;
        validade_ca: string;
        status: "vencido" | "vencendo";
    }[];
    colaboradoresSemGrupo: number;
    entregasPorMes: { mes: string; total: number }[];
    itensCancelados: {
        total: number;
        recentes: { colaborador_nome: string; tipo_nome: string; cancelada_em: string; cancelada_motivo: string | null }[];
    };
    estoqueBaixo: { tipo_id: number; tipo_nome: string; estoque_atual: number; estoque_minimo: number }[];
}
