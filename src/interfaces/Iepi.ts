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
