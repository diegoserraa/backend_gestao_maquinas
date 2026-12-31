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

    /** Materiais que já se repetiram nessa máquina (outras O.S., >= 2 vezes) —
     * agrupa por descrição normalizada (minúsculo/sem espaço nas pontas) pra
     * não separar "Rolamento 6205" de "rolamento 6205 ", mas mostra a grafia
     * mais recente. Alimenta a Sugestão por IA (peça que troca toda hora é
     * sinal de causa raiz não resolvida, não só desgaste normal). */
    async materiaisRecorrentesPorMaquina(
        maquinaId: number,
        empresaId: string,
        excluirOsId: number,
        limite = 5
    ): Promise<{ descricao: string; vezes: number; ultima_vez: string }[]> {
        const { rows } = await pool.query(
            `
            SELECT
                (ARRAY_AGG(om.descricao ORDER BY om.criado_em DESC))[1] AS descricao,
                COUNT(*)::int AS vezes,
                MAX(om.criado_em) AS ultima_vez
            FROM os_materiais om
            INNER JOIN ordens_servico os ON os.id = om.ordem_servico_id
            WHERE os.maquina_id = $1 AND om.empresa_id = $2 AND os.id != $3
            GROUP BY LOWER(TRIM(om.descricao))
            HAVING COUNT(*) >= 2
            ORDER BY COUNT(*) DESC, MAX(om.criado_em) DESC
            LIMIT $4
            `,
            [maquinaId, empresaId, excluirOsId, limite]
        );
        return rows;
    }

    /** Base de material "unificada": une os itens com nota anexada
     * (os_materiais, um por linha do recibo) com as O.S. que têm um
     * valor_gasto lançado na mão e NENHUM item registrado (sem nota) —
     * senão essas O.S. ficavam de fora do relatório mesmo tendo gasto real.
     * Pra quem tem nota, confirmarItens()/excluir() já mantêm valor_gasto
     * em sincronia com a soma dos itens, então não há dupla contagem.
     * data_ref é om.criado_em quando itemizado (data em que o item foi
     * confirmado) e os.data_abertura no fallback (não existe outra data
     * pra uma O.S. sem nenhum material lançado). */
    private sqlMaterialUnificado(filtroExtra: string) {
        return `
            WITH material_unificado AS (
                SELECT
                    om.ordem_servico_id,
                    om.valor_total,
                    COALESCE(NULLIF(TRIM(om.categoria), ''), 'sem categoria') AS categoria,
                    om.criado_em AS data_ref,
                    mq.id AS maquina_id,
                    mq.nome AS maquina_nome
                FROM os_materiais om
                INNER JOIN ordens_servico os ON os.id = om.ordem_servico_id
                INNER JOIN maquinas mq ON mq.id = os.maquina_id
                WHERE om.empresa_id = $1 ${filtroExtra}

                UNION ALL

                SELECT
                    os.id AS ordem_servico_id,
                    os.valor_gasto AS valor_total,
                    'sem nota' AS categoria,
                    os.data_abertura AS data_ref,
                    mq.id AS maquina_id,
                    mq.nome AS maquina_nome
                FROM ordens_servico os
                INNER JOIN maquinas mq ON mq.id = os.maquina_id
                WHERE os.empresa_id = $1 ${filtroExtra}
                    AND COALESCE(os.valor_gasto, 0) > 0
                    AND NOT EXISTS (SELECT 1 FROM os_materiais om2 WHERE om2.ordem_servico_id = os.id)
            )
        `;
    }

    /** Resumo + os 3 rankings que alimentam o relatório e o widget do dashboard —
     * tudo em paralelo, consultas independentes entre si. setorId/maquinaId
     * (opcionais) ajudam o gestor a focar o relatório, igual aos outros
     * relatórios de O.S. */
    async relatorio(empresaId: string, dataInicio?: string, dataFim?: string, setorId?: string, maquinaId?: string) {
        const valores: any[] = [empresaId];
        const condicoesExtra: string[] = [];

        if (setorId) {
            valores.push(Number(setorId));
            condicoesExtra.push(`mq.setor_id = $${valores.length}`);
        }
        if (maquinaId) {
            valores.push(Number(maquinaId));
            condicoesExtra.push(`os.maquina_id = $${valores.length}`);
        }

        const filtroExtra = condicoesExtra.length ? `AND ${condicoesExtra.join(" AND ")}` : "";

        const condicoes: string[] = [];
        if (dataInicio) {
            valores.push(dataInicio);
            condicoes.push(`mu.data_ref >= $${valores.length}`);
        }
        if (dataFim) {
            valores.push(dataFim);
            condicoes.push(`mu.data_ref < ($${valores.length}::date + INTERVAL '1 day')`);
        }

        const where = condicoes.length ? `AND ${condicoes.join(" AND ")}` : "";
        const cte = this.sqlMaterialUnificado(filtroExtra);

        const [resumo, porCategoria, porMaquina, evolucaoMensal] = await Promise.all([
            pool.query(
                `
                ${cte}
                SELECT
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens,
                    COUNT(DISTINCT mu.ordem_servico_id) AS total_os
                FROM material_unificado mu
                WHERE 1=1 ${where}
                `,
                valores
            ),
            pool.query(
                `
                ${cte}
                SELECT
                    mu.categoria,
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens
                FROM material_unificado mu
                WHERE 1=1 ${where}
                GROUP BY 1
                ORDER BY total_gasto DESC
                `,
                valores
            ),
            pool.query(
                `
                ${cte}
                SELECT
                    mu.maquina_id,
                    mu.maquina_nome,
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens
                FROM material_unificado mu
                WHERE 1=1 ${where}
                GROUP BY mu.maquina_id, mu.maquina_nome
                ORDER BY total_gasto DESC
                `,
                valores
            ),
            pool.query(
                `
                ${cte}
                SELECT
                    to_char(date_trunc('month', mu.data_ref), 'YYYY-MM') AS mes,
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto
                FROM material_unificado mu
                WHERE 1=1 ${where}
                GROUP BY 1
                ORDER BY 1 ASC
                `,
                valores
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
            condicoes.push(`mu.data_ref >= $${valores.length}`);
        }
        if (dataFim) {
            valores.push(dataFim);
            condicoes.push(`mu.data_ref < ($${valores.length}::date + INTERVAL '1 day')`);
        }

        const where = condicoes.length ? `AND ${condicoes.join(" AND ")}` : "";
        const cte = this.sqlMaterialUnificado("AND os.maquina_id = $2");

        const [resumo, porCategoria, evolucaoMensal] = await Promise.all([
            pool.query(
                `
                ${cte}
                SELECT
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens,
                    COUNT(DISTINCT mu.ordem_servico_id) AS total_os
                FROM material_unificado mu
                WHERE 1=1 ${where}
                `,
                valores
            ),
            pool.query(
                `
                ${cte}
                SELECT
                    mu.categoria,
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto,
                    COUNT(*) AS total_itens
                FROM material_unificado mu
                WHERE 1=1 ${where}
                GROUP BY 1
                ORDER BY total_gasto DESC
                `,
                valores
            ),
            pool.query(
                `
                ${cte}
                SELECT
                    to_char(date_trunc('month', mu.data_ref), 'YYYY-MM') AS mes,
                    COALESCE(SUM(mu.valor_total), 0) AS total_gasto
                FROM material_unificado mu
                WHERE 1=1 ${where}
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
