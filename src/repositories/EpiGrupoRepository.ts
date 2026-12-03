import { pool } from "../database/connection";
import { IEpiGrupo } from "../interfaces/Iepi";

/** GHE (Grupo Homogêneo de Exposição) + seus tipos de EPI obrigatórios. */
export class EpiGrupoRepository {

    async listar(empresaId: string): Promise<IEpiGrupo[]> {
        const { rows } = await pool.query(
            `
            SELECT g.*,
                   COALESCE(
                       (SELECT json_agg(t.nome ORDER BY t.nome)
                          FROM epi_grupo_tipos gt
                          JOIN epi_tipos t ON t.id = gt.tipo_id
                         WHERE gt.grupo_id = g.id),
                       '[]'
                   ) AS tipos_nomes,
                   COALESCE(
                       (SELECT json_agg(gt.tipo_id)
                          FROM epi_grupo_tipos gt
                         WHERE gt.grupo_id = g.id),
                       '[]'
                   ) AS tipo_ids
              FROM epi_grupos g
             WHERE g.empresa_id = $1
             ORDER BY g.ativo DESC, g.nome
            `,
            [empresaId]
        );
        return rows;
    }

    async buscarPorId(id: number, empresaId: string): Promise<IEpiGrupo | null> {
        const { rows } = await pool.query(
            `
            SELECT g.*,
                   COALESCE((SELECT json_agg(gt.tipo_id) FROM epi_grupo_tipos gt WHERE gt.grupo_id = g.id), '[]') AS tipo_ids
              FROM epi_grupos g
             WHERE g.id = $1 AND g.empresa_id = $2
            `,
            [id, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Confere que o grupo existe e pertence à empresa — usado antes de
     * associar um colaborador a ele, pra não deixar vazar id de outra empresa. */
    async existe(id: number, empresaId: string): Promise<boolean> {
        const { rows } = await pool.query(`SELECT 1 FROM epi_grupos WHERE id = $1 AND empresa_id = $2`, [id, empresaId]);
        return rows.length > 0;
    }

    /** Confere que TODOS os tipos informados pertencem à empresa — mesma
     * lógica de proteção contra vazamento entre empresas. */
    async todosTiposDaEmpresa(tipoIds: number[], empresaId: string): Promise<boolean> {
        if (tipoIds.length === 0) return true;
        const { rows } = await pool.query(
            `SELECT COUNT(*)::int n FROM epi_tipos WHERE id = ANY($1::int[]) AND empresa_id = $2`,
            [tipoIds, empresaId]
        );
        return rows[0].n === tipoIds.length;
    }

    async criar(dados: IEpiGrupo, empresaId: string): Promise<IEpiGrupo> {
        const cliente = await pool.connect();
        try {
            await cliente.query("BEGIN");
            const { rows } = await cliente.query(
                `INSERT INTO epi_grupos (empresa_id, nome, descricao) VALUES ($1, $2, $3) RETURNING *`,
                [empresaId, dados.nome, dados.descricao ?? null]
            );
            const grupo = rows[0];
            for (const tipoId of dados.tipo_ids ?? []) {
                await cliente.query(`INSERT INTO epi_grupo_tipos (grupo_id, tipo_id) VALUES ($1, $2)`, [grupo.id, tipoId]);
            }
            await cliente.query("COMMIT");
            return { ...grupo, tipo_ids: dados.tipo_ids ?? [] };
        } catch (erro) {
            await cliente.query("ROLLBACK").catch(() => undefined);
            throw erro;
        } finally {
            cliente.release();
        }
    }

    async atualizar(id: number, dados: IEpiGrupo, empresaId: string): Promise<IEpiGrupo | null> {
        const cliente = await pool.connect();
        try {
            await cliente.query("BEGIN");
            const { rows } = await cliente.query(
                `UPDATE epi_grupos SET nome = $1, descricao = $2 WHERE id = $3 AND empresa_id = $4 RETURNING *`,
                [dados.nome, dados.descricao ?? null, id, empresaId]
            );
            const grupo = rows[0];
            if (!grupo) {
                await cliente.query("ROLLBACK");
                return null;
            }
            await cliente.query(`DELETE FROM epi_grupo_tipos WHERE grupo_id = $1`, [id]);
            for (const tipoId of dados.tipo_ids ?? []) {
                await cliente.query(`INSERT INTO epi_grupo_tipos (grupo_id, tipo_id) VALUES ($1, $2)`, [id, tipoId]);
            }
            await cliente.query("COMMIT");
            return { ...grupo, tipo_ids: dados.tipo_ids ?? [] };
        } catch (erro) {
            await cliente.query("ROLLBACK").catch(() => undefined);
            throw erro;
        } finally {
            cliente.release();
        }
    }

    async alternarStatus(id: number, ativo: boolean, empresaId: string): Promise<IEpiGrupo | null> {
        const { rows } = await pool.query(
            `UPDATE epi_grupos SET ativo = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *`,
            [ativo, id, empresaId]
        );
        return rows[0] ?? null;
    }
}
