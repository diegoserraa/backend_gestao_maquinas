import { PoolClient } from "pg";
import { pool } from "../database/connection";

export class UsuarioModuloRepository {

    /**
     * Módulo sem registro = PERMITIDO (mesmo espírito de EmpresaModuloRepository —
     * usuário nunca restringido, ou criado fora deste fluxo, vê tudo que a empresa
     * contratou). Só um registro explícito "permitido = false" tira o acesso.
     */
    private async naoPermitidos(usuarioId: number): Promise<Set<string>> {
        const { rows } = await pool.query(
            `SELECT modulo FROM usuario_modulos WHERE usuario_id = $1 AND permitido = false`,
            [usuarioId]
        );
        return new Set(rows.map((r) => r.modulo));
    }

    /** Módulos que esse usuário pode acessar, dentre os que a empresa contratou. */
    async permitidos(usuarioId: number, modulosContratados: ReadonlySet<string>): Promise<Set<string>> {
        const naoPermitidos = await this.naoPermitidos(usuarioId);
        return new Set([...modulosContratados].filter((m) => !naoPermitidos.has(m)));
    }

    /** Todos os módulos contratados pela empresa, com o estado atual pra esse usuário (pra tela de edição). */
    async listar(usuarioId: number, modulosContratados: readonly string[]): Promise<string[]> {
        const naoPermitidos = await this.naoPermitidos(usuarioId);
        return modulosContratados.filter((m) => !naoPermitidos.has(m));
    }

    /** Upsert dos módulos contratados de uma vez (true pros informados, false pros demais). */
    async definir(
        usuarioId: number,
        modulosPermitidos: readonly string[],
        modulosContratados: readonly string[],
        atualizadoPor: number,
        cliente?: PoolClient
    ): Promise<void> {
        const executor = cliente ?? pool;

        for (const modulo of modulosContratados) {
            await executor.query(
                `
                INSERT INTO usuario_modulos (usuario_id, modulo, permitido, atualizado_por)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (usuario_id, modulo)
                DO UPDATE SET permitido = $3, atualizado_em = now(), atualizado_por = $4
                `,
                [usuarioId, modulo, modulosPermitidos.includes(modulo), atualizadoPor]
            );
        }
    }
}
