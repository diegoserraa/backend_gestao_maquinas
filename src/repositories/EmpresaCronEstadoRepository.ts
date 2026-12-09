import { pool } from "../database/connection";

/** Estado interno dos crons que passaram a rodar com horário/intervalo
 * configurável por empresa (preventiva, SLA de O.S.) — guarda só "quando foi
 * a última vez que rodei isso pra essa empresa". Não é config visível ao
 * gestor (isso é `empresa_configuracoes`); é o relógio interno do próprio cron. */
export class EmpresaCronEstadoRepository {

    async ultimaExecucao(empresaId: string, job: string): Promise<Date | null> {
        const { rows } = await pool.query(
            `SELECT ultima_execucao FROM empresa_cron_estado WHERE empresa_id = $1 AND job = $2`,
            [empresaId, job]
        );
        return rows[0]?.ultima_execucao ?? null;
    }

    async marcarExecutado(empresaId: string, job: string, quando: Date): Promise<void> {
        await pool.query(
            `INSERT INTO empresa_cron_estado (empresa_id, job, ultima_execucao)
             VALUES ($1, $2, $3)
             ON CONFLICT (empresa_id, job) DO UPDATE SET ultima_execucao = $3`,
            [empresaId, job, quando]
        );
    }

    /** Lista de empresas pra percorrer na varredura agendada — os crons
     * precisam saber quais empresas existem antes de checar, uma por uma,
     * se já é a vez de cada uma rodar. */
    async listarTodasEmpresaIds(): Promise<string[]> {
        const { rows } = await pool.query(`SELECT id FROM empresas`);
        return rows.map((r) => r.id);
    }
}
