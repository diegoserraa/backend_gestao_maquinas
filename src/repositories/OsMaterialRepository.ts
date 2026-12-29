import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { IOsMaterial, IOsMaterialNovo } from "../interfaces/IosMaterial";

async function transacao<T>(fn: (cliente: PoolClient) => Promise<T>): Promise<T> {
    const cliente = await pool.connect();
    try {
        await cliente.query("BEGIN");
        const resultado = await fn(cliente);
        await cliente.query("COMMIT");
        return resultado;
    } catch (erro) {
        await cliente.query("ROLLBACK").catch(() => undefined);
        throw erro;
    } finally {
        cliente.release();
    }
}

export class OsMaterialRepository {

    async listarPorOS(ordemServicoId: number, empresaId: string): Promise<IOsMaterial[]> {
        const { rows } = await pool.query(
            `SELECT * FROM os_materiais WHERE ordem_servico_id = $1 AND empresa_id = $2 ORDER BY criado_em ASC`,
            [ordemServicoId, empresaId]
        );
        return rows;
    }

    /** Insere todos os itens numa transação só; devolve a soma pra o service
     * decidir se sugere o valor_gasto da O.S. */
    async criarEmLote(
        ordemServicoId: number,
        itens: IOsMaterialNovo[],
        empresaId: string,
        criadoPor: number
    ): Promise<{ itens: IOsMaterial[]; somaTotal: number }> {
        return transacao(async (cliente) => {
            const inseridos: IOsMaterial[] = [];
            let somaTotal = 0;

            for (const item of itens) {
                const valorTotal = Number((item.quantidade * item.valor_unitario).toFixed(2));
                somaTotal += valorTotal;

                const { rows } = await cliente.query(
                    `
                    INSERT INTO os_materiais
                        (ordem_servico_id, empresa_id, descricao, quantidade, valor_unitario, valor_total, categoria, origem, criado_por)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                    RETURNING *
                    `,
                    [ordemServicoId, empresaId, item.descricao, item.quantidade, item.valor_unitario, valorTotal, item.categoria ?? null, item.origem, criadoPor]
                );
                inseridos.push(rows[0]);
            }

            return { itens: inseridos, somaTotal: Number(somaTotal.toFixed(2)) };
        });
    }

    async excluir(id: number, ordemServicoId: number, empresaId: string): Promise<boolean> {
        const { rowCount } = await pool.query(
            `DELETE FROM os_materiais WHERE id = $1 AND ordem_servico_id = $2 AND empresa_id = $3`,
            [id, ordemServicoId, empresaId]
        );
        return (rowCount ?? 0) > 0;
    }

    /** Filtro de período por data de registro do material (quando foi confirmado,
     * não a data da O.S.) — mesmo espírito do filtro de DashboardRepository, mas
     * local porque nenhuma outra classe reaproveita esse helper hoje. */
    private filtroPeriodo(empresaId: string, dataInicio?: string, dataFim?: string) {
        const valores: any[] = [empresaId];
        const condicoes: string[] = [];

        if (dataInicio) {
            valores.push(dataInicio);
            condicoes.push(`om.criado_em >= $${valores.length}`);
        }
        if (dataFim) {
            valores.push(dataFim);
            condicoes.push(`om.criado_em <= $${valores.length}`);
        }

        return { where: condicoes.length ? `AND ${condicoes.join(" AND ")}` : "", valores };
    }

    /** Resumo + os 3 rankings que alimentam o relatório e o widget do dashboard —
     * tudo em paralelo, consultas independentes entre si. */
    async relatorio(empresaId: string, dataInicio?: string, dataFim?: string) {
        const filtro = this.filtroPeriodo(empresaId, dataInicio, dataFim);

        const [resumo, porCategoria, porMaquina, evolucaoMensal] = await Promise.all([
            pool.query(
                `
                SELECT
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens,
                    COUNT(DISTINCT om.ordem_servico_id) AS total_os
                FROM os_materiais om
                WHERE om.empresa_id = $1 ${filtro.where}
                `,
                filtro.valores
            ),
            pool.query(
                `
                SELECT
                    COALESCE(NULLIF(TRIM(om.categoria), ''), 'sem categoria') AS categoria,
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens
                FROM os_materiais om
                WHERE om.empresa_id = $1 ${filtro.where}
                GROUP BY 1
                ORDER BY total_gasto DESC
                LIMIT 10
                `,
                filtro.valores
            ),
            pool.query(
                `
                SELECT
                    mq.id AS maquina_id,
                    mq.nome AS maquina_nome,
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens
                FROM os_materiais om
                INNER JOIN ordens_servico os ON os.id = om.ordem_servico_id
                INNER JOIN maquinas mq ON mq.id = os.maquina_id
                WHERE om.empresa_id = $1 ${filtro.where}
                GROUP BY mq.id, mq.nome
                ORDER BY total_gasto DESC
                LIMIT 10
                `,
                filtro.valores
            ),
            pool.query(
                `
                SELECT
                    to_char(date_trunc('month', om.criado_em), 'YYYY-MM') AS mes,
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto
                FROM os_materiais om
                WHERE om.empresa_id = $1 ${filtro.where}
                GROUP BY 1
                ORDER BY 1 ASC
                `,
                filtro.valores
            ),
        ]);

        return {
            resumo: resumo.rows[0],
            porCategoria: porCategoria.rows,
            porMaquina: porMaquina.rows,
            evolucaoMensal: evolucaoMensal.rows,
        };
    }

    /** Mesma ideia do relatorio() acima, só que filtrado numa máquina só —
     * alimenta o card "Material gasto no mês" da tela de detalhes da máquina.
     * Sem ranking por máquina aqui (não faz sentido rankear 1 item). */
    async relatorioPorMaquina(maquinaId: number, empresaId: string, dataInicio?: string, dataFim?: string) {
        const valores: any[] = [empresaId, maquinaId];
        const condicoes: string[] = [];

        if (dataInicio) {
            valores.push(dataInicio);
            condicoes.push(`om.criado_em >= $${valores.length}`);
        }
        if (dataFim) {
            valores.push(dataFim);
            condicoes.push(`om.criado_em <= $${valores.length}`);
        }

        const where = condicoes.length ? `AND ${condicoes.join(" AND ")}` : "";
        const base = `
            FROM os_materiais om
            INNER JOIN ordens_servico os ON os.id = om.ordem_servico_id
            WHERE om.empresa_id = $1 AND os.maquina_id = $2 ${where}
        `;

        const [resumo, porCategoria, evolucaoMensal] = await Promise.all([
            pool.query(
                `
                SELECT
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens,
                    COUNT(DISTINCT om.ordem_servico_id) AS total_os
                ${base}
                `,
                valores
            ),
            pool.query(
                `
                SELECT
                    COALESCE(NULLIF(TRIM(om.categoria), ''), 'sem categoria') AS categoria,
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens
                ${base}
                GROUP BY 1
                ORDER BY total_gasto DESC
                LIMIT 10
                `,
                valores
            ),
            pool.query(
                `
                SELECT
                    to_char(date_trunc('month', om.criado_em), 'YYYY-MM') AS mes,
                    COALESCE(SUM(om.valor_total), 0) AS total_gasto
                ${base}
                GROUP BY 1
                ORDER BY 1 ASC
                `,
                valores
            ),
        ]);

        return {
            resumo: resumo.rows[0],
            porCategoria: porCategoria.rows,
            evolucaoMensal: evolucaoMensal.rows,
        };
    }
}
