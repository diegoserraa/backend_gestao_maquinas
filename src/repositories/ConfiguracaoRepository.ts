import { pool } from "../database/connection";

export interface IConfiguracaoLinha {
    chave: string;
    valor: string;
}

export class ConfiguracaoRepository {

    async listar(empresaId: string): Promise<IConfiguracaoLinha[]> {
        const { rows } = await pool.query(
            `SELECT chave, valor FROM empresa_configuracoes WHERE empresa_id = $1`,
            [empresaId]
        );
        return rows;
    }

    async definir(empresaId: string, chave: string, valor: string, usuarioId: number): Promise<void> {
        await pool.query(
            `
            INSERT INTO empresa_configuracoes (empresa_id, chave, valor, atualizado_por)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (empresa_id, chave)
            DO UPDATE SET valor = $3, atualizado_em = now(), atualizado_por = $4
            `,
            [empresaId, chave, valor, usuarioId]
        );
    }
}
