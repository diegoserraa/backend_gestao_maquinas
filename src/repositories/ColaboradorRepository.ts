import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { IColaborador, IColaboradorImportacao, IResultadoImportacao } from "../interfaces/Iepi";

export class ColaboradorRepository {

    async listar(empresaId: string): Promise<IColaborador[]> {
        const { rows } = await pool.query(
            `
            SELECT c.*, g.nome AS grupo_nome
              FROM colaboradores c
              LEFT JOIN epi_grupos g ON g.id = c.grupo_id
             WHERE c.empresa_id = $1
             ORDER BY c.ativo DESC, c.nome
            `,
            [empresaId]
        );
        return rows;
    }

    async buscarPorId(id: number, empresaId: string): Promise<IColaborador | null> {
        const { rows } = await pool.query(
            `
            SELECT c.*, g.nome AS grupo_nome
              FROM colaboradores c
              LEFT JOIN epi_grupos g ON g.id = c.grupo_id
             WHERE c.id = $1 AND c.empresa_id = $2
            `,
            [id, empresaId]
        );
        return rows[0] ?? null;
    }

    /**
     * Usado só pela importação em lote, pra decidir se uma linha da planilha
     * atualiza alguém que já existe. De propósito só casa com quem está
     * ATIVO: se a matrícula bater só em alguém desligado/inativo, a empresa
     * pode ter reaproveitado aquele número pra uma pessoa nova — atualizar o
     * registro do desligado sobrescreveria o nome dele no histórico antigo de
     * entregas (fichas já assinadas passariam a mostrar o nome errado).
     */
    async buscarPorMatricula(matricula: string, empresaId: string, cliente: PoolClient | null = null): Promise<IColaborador | null> {
        const exec = cliente ?? pool;
        const { rows } = await exec.query(
            `SELECT * FROM colaboradores WHERE matricula = $1 AND empresa_id = $2 AND ativo = true`,
            [matricula, empresaId]
        );
        return rows[0] ?? null;
    }

    async criar(dados: IColaborador, empresaId: string): Promise<IColaborador> {
        const { rows } = await pool.query(
            `
            INSERT INTO colaboradores (empresa_id, nome, matricula, cargo, setor, data_admissao, grupo_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *
            `,
            [empresaId, dados.nome, dados.matricula ?? null, dados.cargo ?? null, dados.setor ?? null, dados.data_admissao ?? null, dados.grupo_id ?? null]
        );
        return rows[0];
    }

    async atualizar(id: number, dados: IColaborador, empresaId: string): Promise<IColaborador | null> {
        const { rows } = await pool.query(
            `
            UPDATE colaboradores
            SET nome = $1, matricula = $2, cargo = $3, setor = $4, data_admissao = $5, grupo_id = $6
            WHERE id = $7 AND empresa_id = $8
            RETURNING *
            `,
            [dados.nome, dados.matricula ?? null, dados.cargo ?? null, dados.setor ?? null, dados.data_admissao ?? null, dados.grupo_id ?? null, id, empresaId]
        );
        return rows[0] ?? null;
    }

    /**
     * Importação em lote (planilha): SÓ CRIA, nunca atualiza — decisão do
     * usuário pra manter simples (sem precisar de um painel de conferência
     * pra revisar o que mudaria em cada atualização). Matrícula que já
     * existe num colaborador ATIVO é pulada e contada à parte, só pra
     * informar — quem quiser mudar um dado de alguém que já está no sistema
     * faz pelo cadastro manual. Serve então, de propósito, só pra carga
     * inicial; cargas seguintes só acrescentam gente nova. Tudo numa
     * transação só (matrícula repetida dentro do próprio arquivo já cai como
     * "já existe" na segunda ocorrência, pelo mesmo motivo).
     */
    async importarLote(itens: IColaboradorImportacao[], empresaId: string): Promise<IResultadoImportacao> {
        const resultado: IResultadoImportacao = { criados: 0, jaExistentes: 0, ignorados: 0 };
        const cliente = await pool.connect();

        try {
            await cliente.query("BEGIN");

            for (const item of itens) {
                if (!item.nome?.trim()) {
                    resultado.ignorados++;
                    continue;
                }

                const matricula = item.matricula?.trim() || null;
                const existente = matricula ? await this.buscarPorMatricula(matricula, empresaId, cliente) : null;

                if (existente) {
                    resultado.jaExistentes++;
                    continue;
                }

                await cliente.query(
                    `
                    INSERT INTO colaboradores (empresa_id, nome, matricula, cargo, setor, data_admissao)
                    VALUES ($1, $2, $3, $4, $5, $6)
                    `,
                    [empresaId, item.nome.trim(), matricula, item.cargo || null, item.setor || null, item.data_admissao || null]
                );
                resultado.criados++;
            }

            await cliente.query("COMMIT");
        } catch (erro) {
            await cliente.query("ROLLBACK").catch(() => undefined);
            throw erro;
        } finally {
            cliente.release();
        }

        return resultado;
    }

    async alternarStatus(id: number, ativo: boolean, empresaId: string): Promise<IColaborador | null> {
        const { rows } = await pool.query(
            `UPDATE colaboradores SET ativo = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *`,
            [ativo, id, empresaId]
        );
        return rows[0] ?? null;
    }

    async atualizarFoto(id: number, fotoUrl: string, empresaId: string): Promise<IColaborador | null> {
        const { rows } = await pool.query(
            `UPDATE colaboradores SET foto_url = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *`,
            [fotoUrl, id, empresaId]
        );
        return rows[0] ?? null;
    }
}
