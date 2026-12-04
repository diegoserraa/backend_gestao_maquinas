import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { IEpiEntrega, IEpiEntregaItem, MotivoEntregaEpi } from "../interfaces/Iepi";
import { aplicarMovimentoEstoque } from "./EpiTipoRepository";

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

export class EpiEntregaRepository {

    /**
     * Cria a ficha (cabeçalho) + itens numa transação só. O snapshot de cada
     * item (tipo_nome/ca_no_momento) é lido do catálogo AQUI DENTRO da
     * transação (não antes, no service) — mesmo espírito de
     * InspecaoRepository.criar, que também confere a máquina dentro da
     * transação antes de gravar. `proxima_troca_em` só é calculada quando o
     * tipo tiver `vida_util_dias` configurado.
     */
    async criar(
        cabecalho: {
            colaborador_id: number;
            termo_texto: string;
            assinatura_url: string;
            foto_identidade_url: string;
            treinamento_realizado: boolean;
            entregue_por: number;
        },
        itens: { tipo_id: number; quantidade: number; motivo: MotivoEntregaEpi }[],
        empresaId: string
    ): Promise<IEpiEntrega> {
        return transacao(async (cliente) => {
            const { rows: entregaRows } = await cliente.query(
                `
                INSERT INTO epi_entregas (empresa_id, colaborador_id, termo_texto, assinatura_url, foto_identidade_url, treinamento_realizado, entregue_por)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                RETURNING *
                `,
                [
                    empresaId,
                    cabecalho.colaborador_id,
                    cabecalho.termo_texto,
                    cabecalho.assinatura_url,
                    cabecalho.foto_identidade_url,
                    cabecalho.treinamento_realizado,
                    cabecalho.entregue_por,
                ]
            );
            const entrega = entregaRows[0];

            // nomes pra exibir na hora (tela de sucesso), sem precisar de um GET depois —
            // mesmo join de buscarPorId/listar, só que já na criação
            const { rows: nomesRows } = await cliente.query(
                `
                SELECT c.nome AS colaborador_nome, c.matricula AS colaborador_matricula, u.nome AS entregue_por_nome
                FROM colaboradores c, usuarios u
                WHERE c.id = $1 AND u.id = $2
                `,
                [entrega.colaborador_id, entrega.entregue_por]
            );
            Object.assign(entrega, nomesRows[0]);

            const itensCriados: IEpiEntregaItem[] = [];
            for (const item of itens) {
                const { rows: tipoRows } = await cliente.query(
                    `SELECT nome, ca, vida_util_dias FROM epi_tipos WHERE id = $1 AND empresa_id = $2`,
                    [item.tipo_id, empresaId]
                );
                const tipo = tipoRows[0];
                if (!tipo) throw new Error(`Tipo de EPI #${item.tipo_id} não encontrado`);

                const { rows } = await cliente.query(
                    `
                    INSERT INTO epi_entrega_itens (entrega_id, tipo_id, tipo_nome, ca_no_momento, quantidade, motivo, proxima_troca_em)
                    VALUES ($1, $2, $3, $4, $5, $6,
                        CASE WHEN $7::int IS NOT NULL THEN CURRENT_DATE + ($7 || ' days')::interval ELSE NULL END)
                    RETURNING *
                    `,
                    [entrega.id, item.tipo_id, tipo.nome, tipo.ca, item.quantidade, item.motivo, tipo.vida_util_dias]
                );
                const itemCriado = rows[0];
                itensCriados.push(itemCriado);

                // baixa automática no estoque — mesma transação da entrega, nunca
                // bloqueia o registro mesmo que o estoque já esteja zerado/negativo
                await aplicarMovimentoEstoque(cliente, item.tipo_id, "saida", item.quantidade, empresaId, {
                    entregaItemId: itemCriado.id,
                    criadoPor: cabecalho.entregue_por,
                });
            }

            return { ...entrega, itens: itensCriados };
        });
    }

    async listar(
        empresaId: string,
        filtro: { colaboradorId?: number; tipoId?: number; de?: string; ate?: string }
    ): Promise<any[]> {
        const { rows } = await pool.query(
            `
            SELECT e.*, c.nome AS colaborador_nome, c.matricula AS colaborador_matricula,
                u.nome AS entregue_por_nome,
                COALESCE(
                    (SELECT json_agg(i.* ORDER BY i.id) FROM epi_entrega_itens i WHERE i.entrega_id = e.id),
                    '[]'
                ) AS itens
            FROM epi_entregas e
            JOIN colaboradores c ON c.id = e.colaborador_id
            JOIN usuarios u ON u.id = e.entregue_por
            WHERE e.empresa_id = $1
              AND ($2::int IS NULL OR e.colaborador_id = $2)
              AND ($3::date IS NULL OR e.criado_em >= $3)
              AND ($4::date IS NULL OR e.criado_em <= $4)
              AND ($5::int IS NULL OR EXISTS (SELECT 1 FROM epi_entrega_itens i2 WHERE i2.entrega_id = e.id AND i2.tipo_id = $5))
            ORDER BY e.criado_em DESC
            LIMIT 200
            `,
            [empresaId, filtro.colaboradorId ?? null, filtro.de ?? null, filtro.ate ?? null, filtro.tipoId ?? null]
        );
        return rows;
    }

    async buscarPorId(id: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT e.*, c.nome AS colaborador_nome, c.matricula AS colaborador_matricula,
                u.nome AS entregue_por_nome,
                COALESCE(
                    (SELECT json_agg(i.* ORDER BY i.id) FROM epi_entrega_itens i WHERE i.entrega_id = e.id),
                    '[]'
                ) AS itens,
                COALESCE(
                    (SELECT json_agg(json_build_object('id', a.id, 'nome_arquivo', a.nome_arquivo, 'url_arquivo', a.url_arquivo) ORDER BY a.created_at)
                       FROM anexos a WHERE a.epi_entrega_id = e.id),
                    '[]'
                ) AS fotos
            FROM epi_entregas e
            JOIN colaboradores c ON c.id = e.colaborador_id
            JOIN usuarios u ON u.id = e.entregue_por
            WHERE e.id = $1 AND e.empresa_id = $2
            `,
            [id, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Última ficha do colaborador que ainda tem pelo menos um item válido
     * (não cancelado) — usada pelo chip "repetir última entrega". */
    async buscarUltimaEntregaDoColaborador(colaboradorId: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT e.*, COALESCE(
                (SELECT json_agg(i.* ORDER BY i.id) FROM epi_entrega_itens i WHERE i.entrega_id = e.id AND i.cancelada_em IS NULL),
                '[]'
            ) AS itens
            FROM epi_entregas e
            WHERE e.colaborador_id = $1 AND e.empresa_id = $2
              AND EXISTS (SELECT 1 FROM epi_entrega_itens i WHERE i.entrega_id = e.id AND i.cancelada_em IS NULL)
            ORDER BY e.criado_em DESC
            LIMIT 1
            `,
            [colaboradorId, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Item + dados da ficha (empresa/colaborador), escopado — usado antes de cancelar. */
    async buscarItemPorId(itemId: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT i.*, e.empresa_id, e.colaborador_id
            FROM epi_entrega_itens i
            JOIN epi_entregas e ON e.id = i.entrega_id
            WHERE i.id = $1 AND e.empresa_id = $2
            `,
            [itemId, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Cancela o item e ESTORNA o estoque na mesma transação — o item nunca
     * chegou a "sair de verdade" se foi registrado por engano, então a baixa
     * automática da entrega precisa voltar. */
    async cancelarItem(itemId: number, motivo: string, empresaId: string): Promise<IEpiEntregaItem | null> {
        return transacao(async (cliente) => {
            const { rows } = await cliente.query(
                `
                UPDATE epi_entrega_itens i
                SET cancelada_em = now(), cancelada_motivo = $1
                FROM epi_entregas e
                WHERE i.id = $2 AND i.entrega_id = e.id AND e.empresa_id = $3 AND i.cancelada_em IS NULL
                RETURNING i.*
                `,
                [motivo, itemId, empresaId]
            );
            const item = rows[0];
            if (!item || item.tipo_id == null) return item ?? null;

            await aplicarMovimentoEstoque(cliente, item.tipo_id, "entrada", item.quantidade, empresaId, {
                entregaItemId: item.id,
                motivo: `Estorno: item cancelado (${motivo})`,
            });

            return item;
        });
    }

    /** Varredura do cron: só o item mais recente por par colaborador+tipo que
     * já passou da próxima troca e ainda não foi avisado (ou foi avisado
     * antes da troca vigente — permite reavisar se o prazo mudar). Varre
     * todas as empresas, mesmo espírito de buscarMaquinasComInspecaoVencida. */
    async buscarItensVencidos(): Promise<any[]> {
        const { rows } = await pool.query(
            `
            SELECT i.*, e.colaborador_id, e.empresa_id, c.nome AS colaborador_nome, c.matricula AS colaborador_matricula FROM epi_entrega_itens i
            JOIN epi_entregas e ON e.id = i.entrega_id
            JOIN colaboradores c ON c.id = e.colaborador_id
            WHERE i.cancelada_em IS NULL
              AND i.proxima_troca_em IS NOT NULL
              AND i.proxima_troca_em <= CURRENT_DATE
              AND (i.notificado_vencimento_em IS NULL OR i.notificado_vencimento_em < i.proxima_troca_em)
              AND i.id = (
                  SELECT i2.id FROM epi_entrega_itens i2
                  JOIN epi_entregas e2 ON e2.id = i2.entrega_id
                  WHERE e2.colaborador_id = e.colaborador_id AND i2.tipo_id = i.tipo_id AND i2.cancelada_em IS NULL
                  ORDER BY i2.criado_em DESC LIMIT 1
              )
              AND e.empresa_id IN (SELECT id FROM empresas WHERE ativo)
            `
        );
        return rows;
    }

    async marcarItemNotificado(itemId: number): Promise<void> {
        await pool.query(`UPDATE epi_entrega_itens SET notificado_vencimento_em = CURRENT_DATE WHERE id = $1`, [itemId]);
    }

    /** Mesma lógica de buscarItensVencidos, mas pra quem vence AMANHÃ — aviso
     * antecipado, dedup separado (notificado_vencendo_em) do de "já venceu".
     * Dedup por IGUALDADE com proxima_troca_em (não por data de hoje): como o
     * aviso sempre dispara 1 dia ANTES do vencimento, "hoje < proxima_troca_em"
     * é verdade pra sempre nesse caso — comparar com "<" nunca bloquearia a
     * repetição. Guardamos qual proxima_troca_em já foi avisada; só muda (e
     * libera avisar de novo) se uma nova entrega mudar a data. */
    async buscarItensVencendoAmanha(): Promise<any[]> {
        const { rows } = await pool.query(
            `
            SELECT i.*, e.colaborador_id, e.empresa_id, c.nome AS colaborador_nome, c.matricula AS colaborador_matricula FROM epi_entrega_itens i
            JOIN epi_entregas e ON e.id = i.entrega_id
            JOIN colaboradores c ON c.id = e.colaborador_id
            WHERE i.cancelada_em IS NULL
              AND i.proxima_troca_em = CURRENT_DATE + 1
              AND (i.notificado_vencendo_em IS NULL OR i.notificado_vencendo_em <> i.proxima_troca_em)
              AND i.id = (
                  SELECT i2.id FROM epi_entrega_itens i2
                  JOIN epi_entregas e2 ON e2.id = i2.entrega_id
                  WHERE e2.colaborador_id = e.colaborador_id AND i2.tipo_id = i.tipo_id AND i2.cancelada_em IS NULL
                  ORDER BY i2.criado_em DESC LIMIT 1
              )
              AND e.empresa_id IN (SELECT id FROM empresas WHERE ativo)
            `
        );
        return rows;
    }

    async marcarItemNotificadoVencendo(itemId: number): Promise<void> {
        await pool.query(`UPDATE epi_entrega_itens SET notificado_vencendo_em = proxima_troca_em WHERE id = $1`, [itemId]);
    }
}
