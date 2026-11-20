import { pool } from "../database/connection";
import { IContatoSite, INovoContatoSite } from "../interfaces/IContatoSite";

export class ContatoSiteRepository {

    async criar(dados: INovoContatoSite): Promise<IContatoSite> {
        const { rows } = await pool.query(
            `
            INSERT INTO contatos_site (origem, intent, nome, empresa, email, mensagem)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
            `,
            [dados.origem, dados.intent ?? null, dados.nome, dados.empresa ?? null, dados.email, dados.mensagem]
        );
        return rows[0];
    }

    // teto de 500: é lead comercial, não precisa paginação de verdade por
    // enquanto — o painel lista os mais recentes primeiro.
    async listar(): Promise<IContatoSite[]> {
        const { rows } = await pool.query(
            `SELECT * FROM contatos_site ORDER BY criado_em DESC LIMIT 500`
        );
        return rows;
    }

    async marcarComoLido(id: number, lido: boolean): Promise<IContatoSite | null> {
        const { rows } = await pool.query(
            `UPDATE contatos_site SET lido = $1 WHERE id = $2 RETURNING *`,
            [lido, id]
        );
        return rows[0] ?? null;
    }
}
