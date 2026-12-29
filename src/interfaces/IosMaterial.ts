export type OrigemMaterial = "manual" | "ia";

export interface IOsMaterial {
    id: number;
    ordem_servico_id: number;
    empresa_id: string;
    descricao: string;
    quantidade: number;
    valor_unitario: number;
    valor_total: number;
    origem: OrigemMaterial;
    criado_por: number | null;
    criado_em: string;
}

export interface IOsMaterialNovo {
    descricao: string;
    quantidade: number;
    valor_unitario: number;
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
    }[];
}
