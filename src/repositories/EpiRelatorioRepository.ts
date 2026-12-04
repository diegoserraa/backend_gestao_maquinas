import { pool } from "../database/connection";

export class EpiRelatorioRepository {

    /** Itens em dia pra vencer nos próximos 30 dias (ainda não vencidos) —
     * só o item mais recente por (colaborador, tipo), igual ao resto do
     * módulo. Pra TODO colaborador ativo, com ou sem GHE — é um alerta
     * operacional, não depende de ter grupo definido. */
    async vencendoEm30Dias(empresaId: string) {
        const { rows } = await pool.query(
            `
            WITH ultimos_itens AS (
                SELECT DISTINCT ON (e.colaborador_id, i.tipo_id)
                       e.colaborador_id, c.nome AS colaborador_nome, c.matricula,
                       i.tipo_id, i.tipo_nome, i.proxima_troca_em
                  FROM epi_entrega_itens i
                  JOIN epi_entregas e ON e.id = i.entrega_id
                  JOIN colaboradores c ON c.id = e.colaborador_id
                 WHERE i.cancelada_em IS NULL AND e.empresa_id = $1 AND c.ativo
                 ORDER BY e.colaborador_id, i.tipo_id, i.criado_em DESC
            )
            SELECT colaborador_id, colaborador_nome, matricula, tipo_id, tipo_nome, proxima_troca_em,
                   (proxima_troca_em - CURRENT_DATE)::int AS dias_restantes
              FROM ultimos_itens
             WHERE proxima_troca_em IS NOT NULL
               AND proxima_troca_em >= CURRENT_DATE
               AND proxima_troca_em <= CURRENT_DATE + 30
             ORDER BY proxima_troca_em
            `,
            [empresaId]
        );
        return rows;
    }

    /** Tipos do catálogo com CA já vencido ou vencendo nos próximos 30 dias. */
    async caVencidoOuVencendo(empresaId: string) {
        const { rows } = await pool.query(
            `
            SELECT id AS tipo_id, nome AS tipo_nome, ca, validade_ca,
                   CASE WHEN validade_ca < CURRENT_DATE THEN 'vencido' ELSE 'vencendo' END AS status
              FROM epi_tipos
             WHERE empresa_id = $1 AND ativo AND validade_ca IS NOT NULL AND validade_ca <= CURRENT_DATE + 30
             ORDER BY validade_ca
            `,
            [empresaId]
        );
        return rows;
    }

    async colaboradoresSemGrupo(empresaId: string): Promise<number> {
        const { rows } = await pool.query(
            `SELECT COUNT(*)::int n FROM colaboradores WHERE empresa_id = $1 AND ativo AND grupo_id IS NULL`,
            [empresaId]
        );
        return rows[0].n;
    }

    /** Entregas por mês, últimos 6 meses (incluindo meses sem nenhuma, que o
     * service preenche com 0 — aqui só vêm os meses que tiveram ao menos 1). */
    async entregasPorMes(empresaId: string): Promise<{ mes: string; total: number }[]> {
        const { rows } = await pool.query(
            `
            SELECT to_char(date_trunc('month', criado_em), 'YYYY-MM') AS mes, COUNT(*)::int total
              FROM epi_entregas
             WHERE empresa_id = $1 AND criado_em >= date_trunc('month', CURRENT_DATE) - interval '5 months'
             GROUP BY 1
             ORDER BY 1
            `,
            [empresaId]
        );
        return rows;
    }

    /** Total de itens cancelados + os mais recentes (rastro de correções, pra auditoria). */
    async itensCancelados(empresaId: string) {
        const { rows: totalRows } = await pool.query(
            `
            SELECT COUNT(*)::int n
              FROM epi_entrega_itens i
              JOIN epi_entregas e ON e.id = i.entrega_id
             WHERE e.empresa_id = $1 AND i.cancelada_em IS NOT NULL
            `,
            [empresaId]
        );
        const { rows: recentes } = await pool.query(
            `
            SELECT c.nome AS colaborador_nome, i.tipo_nome, i.cancelada_em, i.cancelada_motivo
              FROM epi_entrega_itens i
              JOIN epi_entregas e ON e.id = i.entrega_id
              JOIN colaboradores c ON c.id = e.colaborador_id
             WHERE e.empresa_id = $1 AND i.cancelada_em IS NOT NULL
             ORDER BY i.cancelada_em DESC
             LIMIT 10
            `,
            [empresaId]
        );
        return { total: totalRows[0].n, recentes };
    }

    /** Tipos ativos com teto mínimo configurado e estoque no ou abaixo dele. */
    async estoqueBaixo(empresaId: string) {
        const { rows } = await pool.query(
            `
            SELECT id AS tipo_id, nome AS tipo_nome, estoque_atual, estoque_minimo
              FROM epi_tipos
             WHERE empresa_id = $1 AND ativo AND estoque_minimo IS NOT NULL AND estoque_atual <= estoque_minimo
             ORDER BY (estoque_atual - estoque_minimo)
            `,
            [empresaId]
        );
        return rows;
    }
}
