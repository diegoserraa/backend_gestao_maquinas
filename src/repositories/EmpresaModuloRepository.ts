import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { MODULOS_OPCIONAIS } from "../modulos/catalogo";

export class EmpresaModuloRepository {

    /**
     * Módulo opcional sem registro = HABILITADO (mantém o comportamento de sempre pra
     * empresa nunca tocada no painel — inclusive as criadas fora do fluxo do admin, como
     * fixture de teste). Só um registro explícito "ativo = false" desliga.
     */
    private async desativados(empresaId: string): Promise<Set<string>> {
        const { rows } = await pool.query(
            `SELECT modulo FROM empresa_modulos WHERE empresa_id = $1 AND ativo = false`,
            [empresaId]
        );
        return new Set(rows.map((r) => r.modulo));
    }

    async ativos(empresaId: string): Promise<Set<string>> {
        const desativados = await this.desativados(empresaId);
        return new Set(MODULOS_OPCIONAIS.filter((m) => !desativados.has(m)));
    }

    /** Todos os módulos opcionais, com o estado atual (defaultando a HABILITADO se nunca foi salvo). */
    async listar(empresaId: string): Promise<string[]> {
        const desativados = await this.desativados(empresaId);
        return MODULOS_OPCIONAIS.filter((m) => !desativados.has(m));
    }

    /** Upsert dos 3 módulos opcionais de uma vez (true pros informados, false pros demais). */
    async definir(empresaId: string, modulosAtivos: readonly string[], usuarioId: number, cliente?: PoolClient): Promise<void> {
        const executor = cliente ?? pool;

        for (const modulo of MODULOS_OPCIONAIS) {
            await executor.query(
                `
                INSERT INTO empresa_modulos (empresa_id, modulo, ativo, atualizado_por)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (empresa_id, modulo)
                DO UPDATE SET ativo = $3, atualizado_em = now(), atualizado_por = $4
                `,
                [empresaId, modulo, modulosAtivos.includes(modulo), usuarioId]
            );
        }
    }
}
