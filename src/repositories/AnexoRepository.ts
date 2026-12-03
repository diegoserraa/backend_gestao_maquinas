import { pool } from "../database/connection";
import { IAnexo } from "../interfaces/Ianexo";

export class AnexoRepository {
    async criar(anexo: IAnexo, empresaId: string): Promise<IAnexo> {
        const { rows } = await pool.query(
            `
            INSERT INTO anexos
            (
                maquina_id,
                ordem_servico_id,
                inspecao_resposta_id,
                epi_entrega_id,
                nome_arquivo,
                caminho_arquivo,
                url_arquivo,
                tipo_arquivo,
                origem,
                empresa_id
            )
            VALUES
            ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING *
            `,
            [
                anexo.maquina_id,
                anexo.ordem_servico_id,
                anexo.inspecao_resposta_id,
                anexo.epi_entrega_id,
                anexo.nome_arquivo,
                anexo.caminho_arquivo,
                anexo.url_arquivo,
                anexo.tipo_arquivo,
                anexo.origem,
                empresaId
            ]
        );

        return rows[0];
    }

    async listarPorEpiEntrega(entregaId: number, empresaId: string) {
        const { rows } = await pool.query(
            `SELECT * FROM anexos WHERE epi_entrega_id = $1 AND empresa_id = $2 ORDER BY created_at DESC`,
            [entregaId, empresaId]
        );
        return rows;
    }

    async listarPorMaquina(maquinaId: number, empresaId: string) {
        const { rows } = await pool.query(
            `
            SELECT *
            FROM anexos
            WHERE maquina_id = $1 AND empresa_id = $2
            ORDER BY created_at DESC
            `,
            [maquinaId, empresaId]
        );

        return rows;
    }

    async listarPorOS(osId: number, empresaId: string) {
        // além dos anexos da própria O.S. (abertura/fechamento), traz também
        // a foto de evidência de um item de inspeção que gerou essa O.S.
        // (origem INSPECAO_RESPOSTA, só tem inspecao_resposta_id — não tem
        // ordem_servico_id direto, por isso o JOIN) — é a mesma foto que o
        // técnico anexou no checklist, útil pra quem for fiscalizar depois
        const { rows } = await pool.query(
            `
            SELECT a.*
            FROM anexos a
            WHERE a.empresa_id = $2
              AND (
                a.ordem_servico_id = $1
                OR a.inspecao_resposta_id IN (
                    SELECT id FROM inspecao_respostas WHERE ordem_servico_id = $1
                )
              )
            ORDER BY a.created_at DESC
            `,
            [osId, empresaId]
        );

        return rows;
    }

    async buscarPorId(id: number, empresaId: string) {
        const { rows } = await pool.query(
            `
            SELECT *
            FROM anexos
            WHERE id = $1 AND empresa_id = $2
            `,
            [id, empresaId]
        );

        return rows[0] ?? null;
    }

    async excluir(id: number, empresaId: string) {
        await pool.query(
            `
            DELETE FROM anexos
            WHERE id = $1 AND empresa_id = $2
            `,
            [id, empresaId]
        );
    }
}