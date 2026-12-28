import { PoolClient } from "pg";
import { pool } from "../database/connection";
import { IInspecao, IInspecaoResposta } from "../interfaces/Iinspecao";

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

export class InspecaoRepository {

    /**
     * Cria a inspeção + respostas numa transação só e, se a máquina tiver
     * periodicidade configurada (inspecao_intervalo_dias), já avança
     * proxima_inspecao_em a partir de hoje e zera o marcador de lembrete —
     * essa inspeção concluída reinicia o ciclo (mesmo espírito do que
     * OrdemServicoService.finalizar faz pra preventiva, só que aqui
     * acontece na hora de submeter a inspeção, não numa O.S.).
     */
    async criar(dados: IInspecao, respostas: IInspecaoResposta[], empresaId: string): Promise<IInspecao> {
        return transacao(async (cliente) => {
            const { rows: inspecaoRows } = await cliente.query(
                `
                INSERT INTO inspecoes (maquina_id, modelo_id, modelo_nome, tecnico_id, empresa_id)
                VALUES ($1, $2, $3, $4, $5)
                RETURNING *
                `,
                [dados.maquina_id, dados.modelo_id, dados.modelo_nome, dados.tecnico_id, empresaId]
            );
            const inspecao = inspecaoRows[0];

            const respostasCriadas: IInspecaoResposta[] = [];
            for (const r of respostas) {
                const { rows } = await cliente.query(
                    `
                    INSERT INTO inspecao_respostas (inspecao_id, pergunta, resposta, observacao)
                    VALUES ($1, $2, $3, $4)
                    RETURNING *
                    `,
                    [inspecao.id, r.pergunta, r.resposta, r.observacao ?? null]
                );
                respostasCriadas.push(rows[0]);
            }

            const { rows: maquinaRows } = await cliente.query(
                `SELECT inspecao_intervalo_dias FROM maquinas WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
                [dados.maquina_id, empresaId]
            );
            const intervalo = maquinaRows[0]?.inspecao_intervalo_dias;

            // ultima_inspecao_em sempre atualiza (é histórico: "quando foi a
            // última inspeção de verdade", independe de ter lembrete
            // automático ligado); proxima_inspecao_em/notificação só fazem
            // sentido quando a periodicidade está configurada
            await cliente.query(
                `
                UPDATE maquinas
                SET ultima_inspecao_em = CURRENT_DATE,
                    proxima_inspecao_em = CASE
                        WHEN $1::int IS NOT NULL THEN CURRENT_DATE + ($1 || ' days')::interval
                        ELSE proxima_inspecao_em
                    END,
                    inspecao_ultima_notificacao_em = CASE WHEN $1::int IS NOT NULL THEN NULL ELSE inspecao_ultima_notificacao_em END
                WHERE id = $2 AND empresa_id = $3
                `,
                [intervalo, dados.maquina_id, empresaId]
            );

            return { ...inspecao, respostas: respostasCriadas };
        });
    }

    async listar(
        empresaId: string,
        filtro: { maquinaId?: number; de?: string; ate?: string }
    ): Promise<any[]> {
        const { rows } = await pool.query(
            `
            SELECT i.*, m.nome AS maquina_nome, s.nome AS setor_nome, u.nome AS tecnico_nome,
                (SELECT COUNT(*)::int FROM inspecao_respostas r
                  WHERE r.inspecao_id = i.id AND r.resposta = 'nao_ok') AS total_reprovados
            FROM inspecoes i
            JOIN maquinas m ON m.id = i.maquina_id
            LEFT JOIN setores s ON s.id = m.setor_id
            LEFT JOIN usuarios u ON u.id = i.tecnico_id
            WHERE i.empresa_id = $1
              AND ($2::int IS NULL OR i.maquina_id = $2)
              AND ($3::date IS NULL OR i.criado_em >= $3)
              AND ($4::date IS NULL OR i.criado_em <= $4)
            ORDER BY i.criado_em DESC
            LIMIT 200
            `,
            [empresaId, filtro.maquinaId ?? null, filtro.de ?? null, filtro.ate ?? null]
        );
        return rows;
    }

    async detalhar(id: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT i.*, m.nome AS maquina_nome, s.nome AS setor_nome, u.nome AS tecnico_nome, emp.nome AS empresa_nome
            FROM inspecoes i
            JOIN maquinas m ON m.id = i.maquina_id
            JOIN empresas emp ON emp.id = i.empresa_id
            LEFT JOIN setores s ON s.id = m.setor_id
            LEFT JOIN usuarios u ON u.id = i.tecnico_id
            WHERE i.id = $1 AND i.empresa_id = $2
            `,
            [id, empresaId]
        );
        const inspecao = rows[0];
        if (!inspecao) return null;

        // os_status junto (não só o id) pra quem olha o histórico depois saber
        // em que pé a O.S. está — ou, se já finalizada, que aquela não
        // conformidade foi corrigida — sem precisar ir atrás da O.S. separado.
        // os_resolucao/os_data_resolucao pelo mesmo motivo: a ficha em PDF
        // precisa mostrar "o que foi feito" sem exigir permissão de ver O.S.
        // (mesmo espírito: quem pode ver a inspeção já pode ver esse resumo).
        // anexos junto também: a foto que o técnico anexou nessa resposta
        // (origem INSPECAO_RESPOSTA) não aparecia em lugar nenhum do histórico.
        const { rows: respostas } = await pool.query(
            `
            SELECT r.*, os.status AS os_status, os.resolucao AS os_resolucao, os.data_resolucao AS os_data_resolucao,
                COALESCE(
                    (SELECT json_agg(json_build_object('id', a.id, 'nome_arquivo', a.nome_arquivo, 'url_arquivo', a.url_arquivo) ORDER BY a.created_at)
                       FROM anexos a WHERE a.inspecao_resposta_id = r.id),
                    '[]'
                ) AS anexos
            FROM inspecao_respostas r
            LEFT JOIN ordens_servico os ON os.id = r.ordem_servico_id
            WHERE r.inspecao_id = $1
            ORDER BY r.id
            `,
            [id]
        );
        return { ...inspecao, respostas };
    }

    /** Resposta + nome da máquina, já escopado pela empresa de quem chama —
     * usado pelo fluxo de abrir O.S. a partir de um item reprovado. */
    async buscarResposta(respostaId: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT r.*, i.maquina_id, i.empresa_id, m.nome AS maquina_nome
            FROM inspecao_respostas r
            JOIN inspecoes i ON i.id = r.inspecao_id
            JOIN maquinas m ON m.id = i.maquina_id
            WHERE r.id = $1 AND i.empresa_id = $2
            `,
            [respostaId, empresaId]
        );
        return rows[0] ?? null;
    }

    async vincularOrdemServico(respostaId: number, ordemId: number): Promise<void> {
        await pool.query(`UPDATE inspecao_respostas SET ordem_servico_id = $1 WHERE id = $2`, [ordemId, respostaId]);
    }

    /** Usada pelo cron de lembrete, sem contexto de requisição — varre TODAS
     * as empresas de propósito, cada linha já carrega seu próprio
     * empresa_id. "<=" (não "="): pega tudo que já venceu, não só o que
     * vence hoje — senão uma máquina que passa batido num dia (cron fora do
     * ar) nunca mais seria avisada. O filtro de inspecao_ultima_notificacao_em
     * evita reenviar o aviso todo dia enquanto continuar vencida. */
    async buscarMaquinasComInspecaoVencida(): Promise<any[]> {
        const { rows } = await pool.query(
            `
            SELECT *
            FROM maquinas
            WHERE inspecao_ativo
              AND inspecao_intervalo_dias IS NOT NULL
              AND proxima_inspecao_em <= CURRENT_DATE
              AND (inspecao_ultima_notificacao_em IS NULL OR inspecao_ultima_notificacao_em < proxima_inspecao_em)
              AND status = 'ativa'
              AND empresa_id IN (SELECT id FROM empresas WHERE ativo)
            `
        );
        return rows;
    }

    async marcarInspecaoNotificada(maquinaId: number, empresaId: string): Promise<void> {
        await pool.query(
            `UPDATE maquinas SET inspecao_ultima_notificacao_em = CURRENT_DATE WHERE id = $1 AND empresa_id = $2`,
            [maquinaId, empresaId]
        );
    }

    /** Item reprovado numa inspeção anterior dessa máquina cuja O.S. ainda
     * não foi resolvida — enquanto existir, a máquina não pode ser
     * reinspecionada (decisão do usuário: força corrigir antes de
     * reinspecionar, em vez de deixar "lavar" o problema numa checagem nova). */
    async buscarPendenciaAberta(maquinaId: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT r.id AS resposta_id, r.pergunta, os.id AS ordem_servico_id, os.status AS os_status
            FROM inspecao_respostas r
            JOIN inspecoes i ON i.id = r.inspecao_id
            JOIN ordens_servico os ON os.id = r.ordem_servico_id
            WHERE i.maquina_id = $1 AND i.empresa_id = $2
              AND os.status NOT IN ('FINALIZADA', 'CANCELADA')
            ORDER BY r.id DESC
            LIMIT 1
            `,
            [maquinaId, empresaId]
        );
        return rows[0] ?? null;
    }

    /** Última inspeção SEM nenhum item reprovado feita nesse mês calendário —
     * só pra avisar ("já foi feita"), nunca bloqueia nada. */
    async buscarUltimaInspecaoOkNoMes(maquinaId: number, empresaId: string): Promise<any | null> {
        const { rows } = await pool.query(
            `
            SELECT i.id, i.criado_em
            FROM inspecoes i
            WHERE i.maquina_id = $1 AND i.empresa_id = $2
              AND i.criado_em >= date_trunc('month', CURRENT_DATE)
              AND NOT EXISTS (
                SELECT 1 FROM inspecao_respostas r WHERE r.inspecao_id = i.id AND r.resposta = 'nao_ok'
              )
            ORDER BY i.criado_em DESC
            LIMIT 1
            `,
            [maquinaId, empresaId]
        );
        return rows[0] ?? null;
    }
}
