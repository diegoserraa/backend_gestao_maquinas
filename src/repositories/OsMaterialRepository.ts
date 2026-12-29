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
}
