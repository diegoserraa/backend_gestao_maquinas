import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { IInspecaoModelo, IInspecaoModeloItem } from "../interfaces/Iinspecao";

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

export class InspecaoModeloRepository {

    async listar(empresaId: string): Promise<IInspecaoModelo[]> {
        const { rows } = await pool.query(
            `
            SELECT m.*, COALESCE(
                (SELECT json_agg(i.* ORDER BY i.ordem, i.id)
                   FROM inspecao_modelo_itens i
                  WHERE i.modelo_id = m.id),
                '[]'
            ) AS itens
            FROM inspecao_modelos m
            WHERE m.empresa_id = $1
            ORDER BY m.nome
            `,
            [empresaId]
        );
        return rows;
    }

    async buscarPorId(id: number, empresaId: string): Promise<IInspecaoModelo | null> {
        const { rows } = await pool.query(
            `
            SELECT m.*, COALESCE(
                (SELECT json_agg(i.* ORDER BY i.ordem, i.id)
                   FROM inspecao_modelo_itens i
                  WHERE i.modelo_id = m.id),
                '[]'
            ) AS itens
            FROM inspecao_modelos m
            WHERE m.id = $1 AND m.empresa_id = $2
            `,
            [id, empresaId]
        );
        return rows[0] ?? null;
    }

    async criar(dados: IInspecaoModelo, empresaId: string): Promise<IInspecaoModelo> {
        return transacao(async (cliente) => {
            const { rows: modeloRows } = await cliente.query(
                `INSERT INTO inspecao_modelos (empresa_id, nome, ativo, abrir_os_automatico) VALUES ($1, $2, $3, $4) RETURNING *`,
                [empresaId, dados.nome, dados.ativo !== false, dados.abrir_os_automatico ?? false]
            );
            const modelo = modeloRows[0];

            const itens = await this.inserirItens(cliente, modelo.id, dados.itens ?? []);
            return { ...modelo, itens };
        });
    }

    /** Substitui os itens inteiros (mais simples que casar id a id — modelo
     * não tem histórico de respostas ligado a ele, as inspeções já feitas
     * guardam a pergunta em snapshot, então reescrever os itens não afeta
     * nada do que já foi respondido). */
    async atualizar(id: number, dados: IInspecaoModelo, empresaId: string): Promise<IInspecaoModelo | null> {
        return transacao(async (cliente) => {
            const { rows: modeloRows } = await cliente.query(
                `UPDATE inspecao_modelos SET nome = $1, ativo = $2, abrir_os_automatico = $3 WHERE id = $4 AND empresa_id = $5 RETURNING *`,
                [dados.nome, dados.ativo !== false, dados.abrir_os_automatico ?? false, id, empresaId]
            );
            const modelo = modeloRows[0];
            if (!modelo) return null;

            await cliente.query(`DELETE FROM inspecao_modelo_itens WHERE modelo_id = $1`, [id]);
            const itens = await this.inserirItens(cliente, id, dados.itens ?? []);
            return { ...modelo, itens };
        });
    }

    async excluir(id: number, empresaId: string): Promise<void> {
        await pool.query(`DELETE FROM inspecao_modelos WHERE id = $1 AND empresa_id = $2`, [id, empresaId]);
    }

    private async inserirItens(cliente: PoolClient, modeloId: number, itens: IInspecaoModeloItem[]) {
        const inseridos: IInspecaoModeloItem[] = [];
        for (const item of itens) {
            const { rows } = await cliente.query(
                `INSERT INTO inspecao_modelo_itens (modelo_id, ordem, pergunta, foto_obrigatoria) VALUES ($1, $2, $3, $4) RETURNING *`,
                [modeloId, item.ordem, item.pergunta, item.foto_obrigatoria ?? false]
            );
            inseridos.push(rows[0]);
        }
        return inseridos;
    }
}
