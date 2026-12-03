import { pool } from "../database/connection";
import { IEpiTipo } from "../interfaces/Iepi";

export class EpiTipoRepository {

    async listar(empresaId: string): Promise<IEpiTipo[]> {
        const { rows } = await pool.query(
            `SELECT * FROM epi_tipos WHERE empresa_id = $1 ORDER BY ativo DESC, nome`,
            [empresaId]
        );
        return rows;
    }

    async buscarPorId(id: number, empresaId: string): Promise<IEpiTipo | null> {
        const { rows } = await pool.query(
            `SELECT * FROM epi_tipos WHERE id = $1 AND empresa_id = $2`,
            [id, empresaId]
        );
        return rows[0] ?? null;
    }

    async criar(dados: IEpiTipo, empresaId: string): Promise<IEpiTipo> {
        const { rows } = await pool.query(
            `
            INSERT INTO epi_tipos (empresa_id, nome, ca, validade_ca, vida_util_dias)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
            `,
            [empresaId, dados.nome, dados.ca ?? null, dados.validade_ca ?? null, dados.vida_util_dias ?? null]
        );
        return rows[0];
    }

    async atualizar(id: number, dados: IEpiTipo, empresaId: string): Promise<IEpiTipo | null> {
        const { rows } = await pool.query(
            `
            UPDATE epi_tipos
            SET nome = $1, ca = $2, validade_ca = $3, vida_util_dias = $4
            WHERE id = $5 AND empresa_id = $6
            RETURNING *
            `,
            [dados.nome, dados.ca ?? null, dados.validade_ca ?? null, dados.vida_util_dias ?? null, id, empresaId]
        );
        return rows[0] ?? null;
    }

    async alternarStatus(id: number, ativo: boolean, empresaId: string): Promise<IEpiTipo | null> {
        const { rows } = await pool.query(
            `UPDATE epi_tipos SET ativo = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *`,
            [ativo, id, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Tipos cujo CA já venceu e ainda não foram notificados (ou foram antes
     * da validade atual — permite reavisar se alguém trocar o CA por um novo
     * já vencido). Varre todas as empresas, igual buscarMaquinasComInspecaoVencida. */
    async buscarTiposComCaVencido(): Promise<(IEpiTipo & { empresa_id: string })[]> {
        const { rows } = await pool.query(
            `
            SELECT t.* FROM epi_tipos t
            WHERE t.ativo
              AND t.validade_ca IS NOT NULL
              AND t.validade_ca <= CURRENT_DATE
              AND (t.ca_notificado_em IS NULL OR t.ca_notificado_em < t.validade_ca)
              AND t.empresa_id IN (SELECT id FROM empresas WHERE ativo)
            `
        );
        return rows;
    }

    async marcarCaNotificado(id: number, empresaId: string): Promise<void> {
        await pool.query(
            `UPDATE epi_tipos SET ca_notificado_em = CURRENT_DATE WHERE id = $1 AND empresa_id = $2`,
            [id, empresaId]
        );
    }

    /** Tipos cujo CA vence AMANHÃ — aviso antecipado, dedup separado do de "já
     * venceu". Dedup por IGUALDADE com validade_ca (ver comentário equivalente
     * em EpiEntregaRepository.buscarItensVencendoAmanha). */
    async buscarTiposComCaVencendoAmanha(): Promise<(IEpiTipo & { empresa_id: string })[]> {
        const { rows } = await pool.query(
            `
            SELECT t.* FROM epi_tipos t
            WHERE t.ativo
              AND t.validade_ca = CURRENT_DATE + 1
              AND (t.ca_notificado_vencendo_em IS NULL OR t.ca_notificado_vencendo_em <> t.validade_ca)
              AND t.empresa_id IN (SELECT id FROM empresas WHERE ativo)
            `
        );
        return rows;
    }

    async marcarCaNotificadoVencendo(id: number, empresaId: string): Promise<void> {
        await pool.query(
            `UPDATE epi_tipos SET ca_notificado_vencendo_em = validade_ca WHERE id = $1 AND empresa_id = $2`,
            [id, empresaId]
        );
    }
}
