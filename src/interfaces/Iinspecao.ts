export interface IInspecaoModelo {
    id?: number;
    empresa_id?: string;
    nome: string;
    ativo?: boolean;
    /** Abre O.S. CORRETIVA automaticamente pra qualquer item desse checklist
     * respondido "nao_ok" — política por modelo (tipo de máquina), não por
     * pergunta (ver foto_obrigatoria em IInspecaoModeloItem, que é o oposto:
     * granularidade por item). Decisão de quem configura o modelo (gestor),
     * então o sistema honra mesmo que o técnico que respondeu o checklist
     * não tenha "inspecao.abrir_os" — mesmo espírito do cron de preventiva,
     * que também abre O.S. sem depender de permissão de quem está logado. */
    abrir_os_automatico?: boolean;
    criado_em?: Date;
    itens?: IInspecaoModeloItem[];
}

export interface IInspecaoModeloItem {
    id?: number;
    modelo_id?: number;
    ordem: number;
    pergunta: string;
    /** Exige foto quando ESSE item específico for respondido "nao_ok" —
     * configurável pergunta a pergunta, não o checklist inteiro (nem todo
     * item de segurança precisa de evidência fotográfica). Aplicado no
     * front (é lá que a foto existe antes do upload em 2 passos) — não dá
     * pra validar no corpo de POST /inspecao porque a foto só é enviada
     * DEPOIS, num endpoint de anexo separado, referenciando o id da
     * resposta já criada. */
    foto_obrigatoria?: boolean;
}

export type RespostaInspecao = "ok" | "nao_ok" | "nao_se_aplica";

export interface IInspecao {
    id?: number;
    maquina_id: number;
    modelo_id: number | null;
    modelo_nome: string;
    tecnico_id: number;
    empresa_id?: string;
    criado_em?: Date;
    respostas?: IInspecaoResposta[];
}

export interface IInspecaoResposta {
    id?: number;
    inspecao_id?: number;
    pergunta: string;
    resposta: RespostaInspecao;
    observacao: string | null;
    ordem_servico_id?: number | null;
    criado_em?: Date;
}

/** Entrada de `POST /inspecao` — uma resposta por item do modelo escolhido. */
export interface INovaInspecao {
    maquina_id: number;
    modelo_id: number;
    respostas: {
        pergunta: string;
        resposta: RespostaInspecao;
        observacao?: string;
    }[];
}
