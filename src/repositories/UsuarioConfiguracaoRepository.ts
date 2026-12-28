import { pool } from "../database/connection";

/** Preferências pessoais do usuário logado — mesmo formato de ConfiguracaoRepository, só que por usuário em vez de por empresa. */
export class UsuarioConfiguracaoRepository {

    async buscar(usuarioId: number, chave: string): Promise<string | null> {
        const { rows } = await pool.query(
            `SELECT valor FROM usuario_configuracoes WHERE usuario_id = $1 AND chave = $2`,
            [usuarioId, chave]
        );
        return rows[0]?.valor ?? null;
    }

    async definir(usuarioId: number, chave: string, valor: string): Promise<void> {
        await pool.query(
            `
            INSERT INTO usuario_configuracoes (usuario_id, chave, valor)
            VALUES ($1, $2, $3)
            ON CONFLICT (usuario_id, chave)
            DO UPDATE SET valor = $3, atualizado_em = now()
            `,
            [usuarioId, chave, valor]
        );
    }
}
