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
/**
 * Troca o CA/validade do tipo — roda DENTRO da mesma transação de
 * `movimentarManual`, ANTES de aplicar a quantidade da entrada, pra capturar
 * o estoque_atual de ANTES do lote novo entrar (presumivelmente ainda do CA
 * anterior). Grava uma linha em epi_ca_historico com o que havia antes, e já
 * reseta os dois dedups de notificação de CA (ca_notificado_em e
 * ca_notificado_vencendo_em) — sem isso, se o CA novo vencer na mesma data
 * (coincidência) ou o job rodar entre a troca e o próximo vencimento, o
 * dedup antigo poderia silenciar um aviso que deveria disparar de novo pro
 * CA novo.
 */
/** Devolve o estoque_atual de ANTES da troca — quem chama usa esse número
 * pra, opcionalmente, encerrar o lote anterior (dar saída exatamente dessa
 * quantidade logo em seguida). */
async function registrarTrocaDeCa(
    cliente: PoolClient,
    tipoId: number,
    novoCa: string | null,
    novaValidade: string | null,
    empresaId: string,
    usuarioId: number
): Promise<number> {
    const { rows } = await cliente.query(
        `SELECT nome, ca, validade_ca, estoque_atual FROM epi_tipos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
        [tipoId, empresaId]
    );
    const atual = rows[0];
    if (!atual) throw new Error(`Tipo de EPI #${tipoId} não encontrado`);

    await cliente.query(
        `
        INSERT INTO epi_ca_historico
            (empresa_id, tipo_id, tipo_nome, ca_anterior, validade_ca_anterior, ca_novo, validade_ca_novo, estoque_no_momento, trocado_por)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        `,
        [empresaId, tipoId, atual.nome, atual.ca, atual.validade_ca, novoCa, novaValidade, atual.estoque_atual, usuarioId]
    );

    await cliente.query(
        `UPDATE epi_tipos SET ca = $1, validade_ca = $2, ca_notificado_em = NULL, ca_notificado_vencendo_em = NULL WHERE id = $3`,
        [novoCa, novaValidade, tipoId]
    );

    return atual.estoque_atual;
}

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
    // dedup do alerta de estoque baixo: só limpa aqui, na recuperação (volta
    // pra acima do mínimo numa entrada) — o disparo em si (quando CRUZA pra
    // baixo do mínimo) é decidido depois do commit, em
    // EpiTipoService.verificarEstoqueBaixo, pra poder notificar sem travar
    // esta transação
    const { rows: atualizadoRows } = await cliente.query(
        `
        UPDATE epi_tipos
           SET estoque_atual = estoque_atual + $1,
               estoque_baixo_notificado_em = CASE
                   WHEN estoque_minimo IS NOT NULL AND estoque_atual + $1 > estoque_minimo THEN NULL
                   ELSE estoque_baixo_notificado_em
               END
         WHERE id = $2
         RETURNING *
        `,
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
        empresaId: string,
        trocaCa?: {
            novoCa: string | null;
            novaValidade: string | null;
            /** dá saída, na mesma transação, de tudo que sobrava do CA
             * anterior — pra quem está fechando aquele lote de vez (perda,
             * modelo descontinuado), em vez de deixar o saldo combinado com
             * o lote novo pra sempre. Nunca o padrão: só quando a pessoa
             * pede explicitamente (ver EpiTipoService.movimentarEstoque). */
            encerrarLoteAnterior?: boolean;
            motivoEncerramento?: string | null;
        }
    ): Promise<IEpiTipo> {
        const cliente = await pool.connect();
        try {
            await cliente.query("BEGIN");
            // a troca de CA roda ANTES da movimentação de quantidade, pra
            // capturar o estoque_atual de antes do lote novo entrar
            let estoqueAntesDaTroca: number | undefined;
            if (trocaCa) {
                estoqueAntesDaTroca = await registrarTrocaDeCa(cliente, tipoId, trocaCa.novoCa, trocaCa.novaValidade, empresaId, usuarioId);
            }
            let tipo = await aplicarMovimentoEstoque(cliente, tipoId, movimento, quantidade, empresaId, { motivo, criadoPor: usuarioId });

            if (trocaCa?.encerrarLoteAnterior && estoqueAntesDaTroca && estoqueAntesDaTroca > 0) {
                tipo = await aplicarMovimentoEstoque(cliente, tipoId, "saida", estoqueAntesDaTroca, empresaId, {
                    motivo: trocaCa.motivoEncerramento || "Lote anterior encerrado (troca de CA)",
                    criadoPor: usuarioId,
                });
            }

            await cliente.query("COMMIT");
            return tipo;
        } catch (erro) {
            await cliente.query("ROLLBACK").catch(() => undefined);
            throw erro;
        } finally {
            cliente.release();
        }
    }

    /** Histórico de trocas de CA de um tipo, mais recente primeiro. */
    async listarCaHistorico(tipoId: number, empresaId: string) {
        const { rows } = await pool.query(
            `
            SELECT h.*, u.nome AS trocado_por_nome
              FROM epi_ca_historico h
              LEFT JOIN usuarios u ON u.id = h.trocado_por
             WHERE h.tipo_id = $1 AND h.empresa_id = $2
             ORDER BY h.criado_em DESC
            `,
            [tipoId, empresaId]
        );
        return rows;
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

    /** Chamado logo depois do commit de uma saída — tenta "reivindicar" o
     * aviso de estoque baixo pra esse tipo atomicamente: só grava (e volta
     * com o tipo) se ele estiver MESMO abaixo do mínimo agora e ainda não
     * tiver sido notificado desta vez. Concorrência (duas saídas quase
     * simultâneas do mesmo tipo) nunca dispara duas notificações — a segunda
     * chamada encontra o dedup já setado pela primeira e recebe `null`. */
    async reivindicarAvisoEstoqueBaixo(tipoId: number, empresaId: string): Promise<IEpiTipo | null> {
        const { rows } = await pool.query(
            `
            UPDATE epi_tipos
               SET estoque_baixo_notificado_em = now()
             WHERE id = $1 AND empresa_id = $2
               AND ativo
               AND estoque_minimo IS NOT NULL
               AND estoque_atual <= estoque_minimo
               AND estoque_baixo_notificado_em IS NULL
             RETURNING *
            `,
            [tipoId, empresaId]
        );
        return rows[0] ?? null;
    }
}
