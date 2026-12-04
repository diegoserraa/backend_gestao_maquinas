import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { IEpiTipo, TipoMovimentoEstoqueEpi } from "../interfaces/Iepi";

/**
 * Núcleo da movimentação de estoque — roda DENTRO de uma transação já aberta
 * pelo chamador (quem decide o escopo: uma entrega inteira, um cancelamento,
 * ou um lançamento manual isolado). `FOR UPDATE` serializa concorrência no
 * mesmo tipo (duas baixas simultâneas do mesmo EPI não podem pisar uma na
 * outra). De propósito NÃO bloqueia estoque negativo — isso aqui é um alerta
 * auxiliar, não pode travar o registro de uma entrega real por causa de uma
 * contagem de estoque desatualizada.
 */
export async function aplicarMovimentoEstoque(
    cliente: PoolClient,
    tipoId: number,
    movimento: TipoMovimentoEstoqueEpi,
    quantidade: number,
    empresaId: string,
    extras: { motivo?: string | null; entregaItemId?: number | null; criadoPor?: number | null } = {}
): Promise<IEpiTipo> {
    const { rows: tipoRows } = await cliente.query(
        `SELECT id FROM epi_tipos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
        [tipoId, empresaId]
    );
    if (!tipoRows[0]) throw new Error(`Tipo de EPI #${tipoId} não encontrado`);

    const delta = movimento === "entrada" ? quantidade : -quantidade;
    const { rows: atualizadoRows } = await cliente.query(
        `UPDATE epi_tipos SET estoque_atual = estoque_atual + $1 WHERE id = $2 RETURNING *`,
        [delta, tipoId]
    );

    await cliente.query(
        `
        INSERT INTO epi_estoque_movimentos (empresa_id, tipo_id, tipo_movimento, quantidade, motivo, entrega_item_id, criado_por)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        `,
        [empresaId, tipoId, movimento, quantidade, extras.motivo ?? null, extras.entregaItemId ?? null, extras.criadoPor ?? null]
    );

    return atualizadoRows[0];
}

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
            INSERT INTO epi_tipos (empresa_id, nome, ca, validade_ca, vida_util_dias, estoque_minimo)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
            `,
            [empresaId, dados.nome, dados.ca ?? null, dados.validade_ca ?? null, dados.vida_util_dias ?? null, dados.estoque_minimo ?? null]
        );
        return rows[0];
    }

    async atualizar(id: number, dados: IEpiTipo, empresaId: string): Promise<IEpiTipo | null> {
        const { rows } = await pool.query(
            `
            UPDATE epi_tipos
            SET nome = $1, ca = $2, validade_ca = $3, vida_util_dias = $4, estoque_minimo = $5
            WHERE id = $6 AND empresa_id = $7
            RETURNING *
            `,
            [dados.nome, dados.ca ?? null, dados.validade_ca ?? null, dados.vida_util_dias ?? null, dados.estoque_minimo ?? null, id, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Lançamento manual (entrada de compra, saída por perda/avaria, correção
     * de contagem) — abre sua própria transação, já que não faz parte de
     * nenhum outro fluxo maior. */
    async movimentarManual(
        tipoId: number,
        movimento: TipoMovimentoEstoqueEpi,
        quantidade: number,
        motivo: string | null,
        usuarioId: number,
        empresaId: string
    ): Promise<IEpiTipo> {
        const cliente = await pool.connect();
        try {
            await cliente.query("BEGIN");
            const tipo = await aplicarMovimentoEstoque(cliente, tipoId, movimento, quantidade, empresaId, { motivo, criadoPor: usuarioId });
            await cliente.query("COMMIT");
            return tipo;
        } catch (erro) {
            await cliente.query("ROLLBACK").catch(() => undefined);
            throw erro;
        } finally {
            cliente.release();
        }
    }

    /** Histórico de movimentos de um tipo, mais recente primeiro. */
    async listarMovimentos(tipoId: number, empresaId: string) {
        const { rows } = await pool.query(
            `
            SELECT m.*, u.nome AS criado_por_nome
              FROM epi_estoque_movimentos m
              LEFT JOIN usuarios u ON u.id = m.criado_por
             WHERE m.tipo_id = $1 AND m.empresa_id = $2
             ORDER BY m.criado_em DESC
             LIMIT 100
            `,
            [tipoId, empresaId]
        );
        return rows;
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
