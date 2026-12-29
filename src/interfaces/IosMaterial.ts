export type OrigemMaterial = "manual" | "ia";

export interface IOsMaterial {
    id: number;
    ordem_servico_id: number;
    empresa_id: string;
    descricao: string;
    quantidade: number;
    valor_unitario: number;
    valor_total: number;
    // classificação genérica do tipo de peça (ex.: "correia", "rolamento") —
    // agrupa em relatórios mesmo quando a descrição literal muda de loja pra
    // loja; null quando não deu pra classificar (sempre opcional)
    categoria: string | null;
    origem: OrigemMaterial;
    criado_por: number | null;
    criado_em: string;
}

export interface IOsMaterialNovo {
    descricao: string;
    quantidade: number;
    valor_unitario: number;
    categoria?: string | null;
    origem: OrigemMaterial;
}

/** O que a I.A. devolve ao ler a foto do recibo — rascunho, nada é gravado
 * ainda nesse ponto (o técnico confirma ou corrige antes de salvar). */
export interface IRascunhoRecibo {
    loja: string | null;
    itens: {
        descricao: string;
        quantidade: number;
        valor_unitario: number;
        categoria: string | null;
    }[];
}
