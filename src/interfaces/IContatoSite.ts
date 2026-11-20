export type OrigemContatoSite = "zdm" | "mymaq";
export type IntentContatoSite = "demo" | "orcamento";

/** O que chega do formulário público do site (zdmsolutions.com.br). */
export interface INovoContatoSite {
    origem: OrigemContatoSite;
    intent?: IntentContatoSite;
    nome: string;
    empresa?: string;
    email: string;
    mensagem: string;
}

/** Linha salva — o que o painel do administrador lista. */
export interface IContatoSite extends INovoContatoSite {
    id: number;
    lido: boolean;
    criado_em: Date;
}
