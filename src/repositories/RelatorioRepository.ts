import { pool } from "../database/connection";

import {
  FiltrosRelatorioOS,
  FiltrosRelatorioMaquina,
  FiltrosRelatorioTecnico,
  FiltrosRelatorioAlerta,
  FiltrosRelatorioInspecao,
  FiltrosRelatorioEstoqueEpi,
  RelatorioOS,
  RelatorioIndicadorMaquina,
  RelatorioProdutividadeTecnico,
  RelatorioAlertaMonitoramento,
  RelatorioInspecao,
  RelatorioEstoqueEpiItem,
  Paginado,
} from "../interfaces/Irelatorio";


export class RelatorioRepository {

  /** Monta o fragmento "LIMIT/OFFSET" + os params extras pra paginação de
   * tela. Sem porPagina (ex.: exportação em Excel), devolve tudo sem limite —
   * a paginação é só uma conveniência de exibição, nunca deve esconder linha
   * nenhuma do export. Teto de 200/página pra não deixar o front pedir uma
   * página absurdamente grande sem querer. */
  private paginar(params: any[], pagina?: number, porPagina?: number) {
    if (!porPagina) {
      return { sqlLimite: "", paramsConsulta: params };
    }

    const paginaSegura = Math.max(1, Math.floor(pagina ?? 1));
    const limite = Math.max(1, Math.min(Math.floor(porPagina), 200));
    const offset = (paginaSegura - 1) * limite;

    const paramsConsulta = [...params, limite, offset];
    const sqlLimite = `LIMIT $${paramsConsulta.length - 1} OFFSET $${paramsConsulta.length}`;

    return { sqlLimite, paramsConsulta };
  }

  /** COUNT(*) com o mesmo FROM/JOIN/WHERE da consulta principal (sem os
   * params de paginação) — pra o front saber quantas páginas existem sem
   * nunca ter buscado o relatório inteiro. */
  private async contarTotal(
    fromEWhere: string,
    params: any[],
    expressaoContagem = "COUNT(*)"
  ): Promise<number> {
    const { rows } = await pool.query(
      `SELECT ${expressaoContagem} AS total ${fromEWhere}`,
      params
    );
    return Number(rows[0].total);
  }


  /* =====================================================
     RELATÓRIO 1
     HISTÓRICO DE ORDENS DE SERVIÇO
  ===================================================== */

  async historicoOrdensServico(
    filtros: FiltrosRelatorioOS
  ): Promise<Paginado<RelatorioOS>> {

    const params: any[] = [filtros.empresaId];

    const conditions: string[] = [`os.empresa_id = $1`];

    let paramIndex = 2;


    /* =========================
       DATA INICIAL
    ========================= */

    if (filtros.dataInicial) {

      conditions.push(`
        os.data_abertura >= $${paramIndex}::date
      `);

      params.push(
        filtros.dataInicial
      );

      paramIndex++;

    }


    /* =========================
       DATA FINAL
    ========================= */

    if (filtros.dataFinal) {

      conditions.push(`
        os.data_abertura < (
          $${paramIndex}::date
          + INTERVAL '1 day'
        )
      `);

      params.push(
        filtros.dataFinal
      );

      paramIndex++;

    }


    /* =========================
       SETOR
    ========================= */

    if (
      filtros.setorId !== undefined &&
      filtros.setorId !== null
    ) {

      conditions.push(`
        m.setor_id = $${paramIndex}
      `);

      params.push(
        filtros.setorId
      );

      paramIndex++;

    }


    /* =========================
       MÁQUINA
    ========================= */

    if (
      filtros.maquinaId !== undefined &&
      filtros.maquinaId !== null
    ) {

      conditions.push(`
        os.maquina_id = $${paramIndex}
      `);

      params.push(
        filtros.maquinaId
      );

      paramIndex++;

    }


    /* =========================
       STATUS
    ========================= */

    if (filtros.status) {

      conditions.push(`
        os.status = $${paramIndex}
      `);

      params.push(
        filtros.status
      );

      paramIndex++;

    }


    /* =========================
       TIPO DE MANUTENÇÃO
    ========================= */

    if (filtros.tipoManutencao) {

      conditions.push(`
        os.tipo_manutencao = $${paramIndex}
      `);

      params.push(
        filtros.tipoManutencao
      );

      paramIndex++;

    }


    /* =========================
       MÁQUINA PARADA
    ========================= */

    if (filtros.apenasParada) {

      conditions.push(`
        os.maquina_parada = true
      `);

    }


    /* =========================
       WHERE
    ========================= */

    const where =
      conditions.length > 0
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    const fromEWhere = `
      FROM ordens_servico os
      INNER JOIN maquinas m ON m.id = os.maquina_id
      LEFT JOIN setores s ON s.id = m.setor_id
      ${where}
    `;


    /* =========================
       CONSULTA
    ========================= */

    const { sqlLimite, paramsConsulta } = this.paginar(
      params,
      filtros.pagina,
      filtros.porPagina
    );

    const [{ rows }, totalItens] = await Promise.all([
      pool.query(

        `

        SELECT

          os.id,

          m.nome AS maquina_nome,

          s.nome AS setor_nome,

          os.descricao,

          os.status,

          os.tipo_manutencao,

          os.prioridade,

          CASE
            WHEN os.execucao_externa THEN
              'Externo' || COALESCE(' - ' || parceiro.nome, '')
            ELSE tecnico.nome
          END AS tecnico_nome,

          solicitante.nome AS solicitante_nome,

          os.data_abertura,

          os.data_atribuicao,

          os.data_inicio_atendimento,

          os.data_resolucao,

          os.resolucao,

          os.motivo_cancelamento,

          os.valor_gasto,

          os.id_parceiro,

          os.valor_parceiro,

          COALESCE(os.tempo_pausado_segundos, 0) AS tempo_pausado_segundos,

          os.maquina_parada,

          os.motivo_parada,

          -- mesma conta de DashboardRepository.obterResumoParadas: da abertura até
          -- resolução/cancelamento, ou até agora se ainda aberta. Null quando a O.S.
          -- nunca foi marcada como parada (não é "zero segundos parado", é "não se aplica")
          CASE
            WHEN os.maquina_parada THEN
              EXTRACT(EPOCH FROM (
                COALESCE(os.data_resolucao, os.data_cancelamento, NOW()) - os.data_abertura
              ))
            ELSE NULL
          END AS tempo_parado_segundos


        FROM ordens_servico os


        INNER JOIN maquinas m
          ON m.id = os.maquina_id


        LEFT JOIN setores s
          ON s.id = m.setor_id


        LEFT JOIN usuarios tecnico
          ON tecnico.id = os.id_tecnico


        LEFT JOIN parceiros parceiro
          ON parceiro.id = os.id_parceiro
         AND parceiro.empresa_id = os.empresa_id


        LEFT JOIN usuarios solicitante
          ON solicitante.id = os.id_solicitante


        ${where}


        ORDER BY
          os.data_abertura DESC

        ${sqlLimite}

        `,

        paramsConsulta

      ),
      sqlLimite ? this.contarTotal(fromEWhere, params) : Promise.resolve(0),
    ]);

    return {
      itens: rows,
      totalItens: sqlLimite ? totalItens : rows.length,
    };

  }


  /* =====================================================
     RELATÓRIO 2
     INDICADORES POR MÁQUINA
  ===================================================== */

  async indicadoresPorMaquina(
    filtros: FiltrosRelatorioMaquina
  ): Promise<RelatorioIndicadorMaquina[]> {

    const params: any[] = [filtros.empresaId];

    const conditions: string[] = [`m.empresa_id = $1`];

    let paramIndex = 2;


    /* =====================================================
       DATA INICIAL
    ===================================================== */

    if (filtros.dataInicial) {

      conditions.push(`
        os.data_abertura >= $${paramIndex}::date
      `);

      params.push(
        filtros.dataInicial
      );

      paramIndex++;

    }


    /* =====================================================
       DATA FINAL
    ===================================================== */

    if (filtros.dataFinal) {

      conditions.push(`
        os.data_abertura < (
          $${paramIndex}::date
          + INTERVAL '1 day'
        )
      `);

      params.push(
        filtros.dataFinal
      );

      paramIndex++;

    }


    /* =====================================================
       SETOR
    ===================================================== */

    if (
      filtros.setorId !== undefined &&
      filtros.setorId !== null
    ) {

      conditions.push(`
        m.setor_id = $${paramIndex}
      `);

      params.push(
        filtros.setorId
      );

      paramIndex++;

    }


    /* =====================================================
       MÁQUINA
    ===================================================== */

    if (
      filtros.maquinaId !== undefined &&
      filtros.maquinaId !== null
    ) {

      conditions.push(`
        m.id = $${paramIndex}
      `);

      params.push(
        filtros.maquinaId
      );

      paramIndex++;

    }


    /* =====================================================
       WHERE DOS FILTROS
       (conditions sempre tem ao menos o filtro de empresa)
    ===================================================== */

    const where =
      `WHERE ${conditions.join(" AND ")}`;


    /* =====================================================
       SOMENTE MÁQUINAS
       QUE POSSUEM OS FILTRADAS
       (só quando o usuário aplicou algum filtro além da
       empresa — senão continua mostrando toda máquina, com
       ou sem OS, como antes)
    ===================================================== */

    const somenteComOS =
      conditions.length > 1
        ? `WHERE m.empresa_id = $1 AND os.id IS NOT NULL`
        : `WHERE m.empresa_id = $1`;


    /* =====================================================
       CONSULTA
    ===================================================== */

    const { rows } =
      await pool.query(

        `

        WITH os_filtradas AS (

          SELECT
            os.*

          FROM ordens_servico os

          INNER JOIN maquinas m
            ON m.id = os.maquina_id

          ${where}

        ),


        /* =================================================
           INDICADORES
        ================================================= */

        indicadores AS (

          SELECT

            m.id AS maquina_id,

            m.nome AS maquina_nome,

            s.nome AS setor_nome,


            /* =========================
               TOTAL DE OS
            ========================= */

            COUNT(os.id) AS total_os,


            /* =========================
               OS ABERTAS
            ========================= */

            COUNT(*) FILTER (
              WHERE os.status = 'ABERTA'
            ) AS os_abertas,


            /* =========================
               OS ATRIBUÍDAS
            ========================= */

            COUNT(*) FILTER (
              WHERE os.status = 'ATRIBUIDA'
            ) AS os_atribuidas,


            /* =========================
               OS EM ANDAMENTO
            ========================= */

            COUNT(*) FILTER (
              WHERE os.status = 'EM_ANDAMENTO'
            ) AS os_em_andamento,


            /* =========================
               OS PAUSADAS (em andamento, mas paradas agora)
            ========================= */

            COUNT(*) FILTER (
              WHERE os.status = 'PAUSADA'
            ) AS os_pausadas,


            /* =========================
               OS FINALIZADAS
            ========================= */

            COUNT(*) FILTER (
              WHERE os.status = 'FINALIZADA'
            ) AS os_finalizadas,


            /* =========================
               OS CANCELADAS
            ========================= */

            COUNT(*) FILTER (
              WHERE os.status = 'CANCELADA'
            ) AS os_canceladas,


            /* =========================
               CORRETIVAS
            ========================= */

            COUNT(*) FILTER (
              WHERE os.tipo_manutencao = 'CORRETIVA'
            ) AS corretivas,


            /* =========================
               PREVENTIVAS
            ========================= */

            COUNT(*) FILTER (
              WHERE os.tipo_manutencao = 'PREVENTIVA'
            ) AS preventivas,


            /* =========================
               MTTR
            ========================= */

           AVG(
  EXTRACT(
    EPOCH FROM (
      os.data_resolucao
      -
      os.data_inicio_atendimento
    )
  ) - COALESCE(os.tempo_pausado_segundos, 0)
) FILTER (

              WHERE

                os.status = 'FINALIZADA'

                AND os.tipo_manutencao = 'CORRETIVA'

                AND os.data_abertura IS NOT NULL

                AND os.data_resolucao IS NOT NULL

            ) AS mttr_segundos,


            /* =========================
               TEMPO MÉDIO ATENDIMENTO
            ========================= */

            AVG(
              EXTRACT(
                EPOCH FROM (
                  os.data_inicio_atendimento
                  -
                  os.data_abertura
                )
              )
            ) FILTER (

              WHERE

                os.data_inicio_atendimento IS NOT NULL

                AND os.data_abertura IS NOT NULL

            ) AS tempo_atendimento_segundos,


            /* =========================
               ÚLTIMA OS
            ========================= */

            MAX(
              os.data_abertura
            ) AS ultima_os_abertura,


            /* =========================
               ÚLTIMA MANUTENÇÃO
            ========================= */

            MAX(
              os.data_resolucao
            ) FILTER (

              WHERE
                os.status = 'FINALIZADA'

            ) AS ultima_manutencao


          FROM maquinas m


          LEFT JOIN setores s
            ON s.id = m.setor_id


          LEFT JOIN os_filtradas os
            ON os.maquina_id = m.id


          ${somenteComOS}


          GROUP BY

            m.id,

            m.nome,

            s.nome

        ),


        /* =================================================
           MTBF
        ================================================= */

        falhas AS (

          SELECT

            maquina_id,

            AVG(intervalo) AS mtbf_segundos


          FROM (

            SELECT

              maquina_id,

              EXTRACT(
                EPOCH FROM (
                  data_abertura
                  -
                  LAG(data_resolucao) OVER (

                    PARTITION BY maquina_id

                    ORDER BY data_abertura

                  )
                )
              ) AS intervalo


            FROM os_filtradas


            WHERE

              tipo_manutencao = 'CORRETIVA'

              AND status = 'FINALIZADA'

              AND data_abertura IS NOT NULL

              AND data_resolucao IS NOT NULL

          ) intervalos


          WHERE

            intervalo IS NOT NULL

            AND intervalo >= 0


          GROUP BY
            maquina_id

        )


        /* =================================================
           RESULTADO FINAL
        ================================================= */

        SELECT

          i.maquina_id,

          i.maquina_nome,

          i.setor_nome,


          /* =========================
             QUANTIDADE DE OS
          ========================= */

          i.total_os,

          i.os_abertas,

          i.os_atribuidas,

          i.os_em_andamento,

          i.os_pausadas,

          i.os_finalizadas,

          i.os_canceladas,


          /* =========================
             INDICADORES
          ========================= */

          i.mttr_segundos,

          f.mtbf_segundos,

          i.tempo_atendimento_segundos,


          /* =========================
             TIPOS
          ========================= */

          i.corretivas,

          i.preventivas,


          /* =========================
             DATAS
          ========================= */

          i.ultima_os_abertura,

          i.ultima_manutencao


        FROM indicadores i


        LEFT JOIN falhas f
          ON f.maquina_id = i.maquina_id


        ORDER BY
          i.maquina_nome

        `,

        params

      );


    return rows;

  }


  /* =====================================================
     RELATÓRIO 3
     PRODUTIVIDADE POR TÉCNICO

     Uma linha por técnico ATIVO da empresa (aparece mesmo com 0 OS no
     período, igual Indicadores por Máquina) — duas famílias de números:
       - "no período" (respeita dataInicial/dataFinal): finalizadas,
         tempo médio de atendimento (descontando pausa, mesma conta do
         MTTR de Indicadores);
       - "agora" (NUNCA filtrado por período — é a fila de hoje):
         os_em_aberto, pra mostrar carga de trabalho atual, não só
         histórico.
  ===================================================== */

  async produtividadePorTecnico(
    filtros: FiltrosRelatorioTecnico
  ): Promise<RelatorioProdutividadeTecnico[]> {

    const params: any[] = [filtros.empresaId];

    const condicoesPeriodo: string[] = [
      `os.empresa_id = $1`,
      `os.id_tecnico IS NOT NULL`,
    ];

    let paramIndex = 2;

    if (filtros.dataInicial) {
      condicoesPeriodo.push(`os.data_abertura >= $${paramIndex}::date`);
      params.push(filtros.dataInicial);
      paramIndex++;
    }

    if (filtros.dataFinal) {
      condicoesPeriodo.push(`os.data_abertura < ($${paramIndex}::date + INTERVAL '1 day')`);
      params.push(filtros.dataFinal);
      paramIndex++;
    }

    const wherePeriodo = `WHERE ${condicoesPeriodo.join(" AND ")}`;

    const { rows } = await pool.query(
      `
      WITH metrica_periodo AS (

        SELECT

          os.id_tecnico,

          COUNT(*) FILTER (
            WHERE os.status = 'FINALIZADA'
          ) AS os_finalizadas,

          COUNT(*) FILTER (
            WHERE os.status = 'FINALIZADA'
              AND os.prioridade IN ('ALTA', 'CRITICA')
          ) AS os_finalizadas_prioritarias,

          AVG(
            EXTRACT(EPOCH FROM (os.data_resolucao - os.data_inicio_atendimento))
            - COALESCE(os.tempo_pausado_segundos, 0)
          ) FILTER (
            WHERE os.status = 'FINALIZADA'
              AND os.data_inicio_atendimento IS NOT NULL
              AND os.data_resolucao IS NOT NULL
          ) AS tempo_medio_atendimento_segundos

        FROM ordens_servico os

        ${wherePeriodo}

        GROUP BY os.id_tecnico

      ),

      carga_atual AS (

        SELECT

          os.id_tecnico,

          COUNT(*) AS os_em_aberto

        FROM ordens_servico os

        WHERE os.empresa_id = $1
          AND os.id_tecnico IS NOT NULL
          AND os.status IN ('ATRIBUIDA', 'EM_ANDAMENTO', 'PAUSADA')

        GROUP BY os.id_tecnico

      )

      SELECT

        u.id AS tecnico_id,
        u.nome AS tecnico_nome,

        COALESCE(mp.os_finalizadas, 0) AS os_finalizadas,
        COALESCE(mp.os_finalizadas_prioritarias, 0) AS os_finalizadas_prioritarias,
        mp.tempo_medio_atendimento_segundos,

        COALESCE(ca.os_em_aberto, 0) AS os_em_aberto

      FROM usuarios u

      LEFT JOIN metrica_periodo mp ON mp.id_tecnico = u.id
      LEFT JOIN carga_atual ca ON ca.id_tecnico = u.id

      WHERE u.empresa_id = $1
        AND u.role = 'TECNICO'
        AND u.ativo = true

      ORDER BY os_em_aberto DESC, u.nome ASC
      `,
      params
    );

    return rows;
  }


  /* =====================================================
     RELATÓRIO 4
     ALERTAS DE MONITORAMENTO

     Uma linha por alerta (igual Histórico de O.S., não agregado) — pega
     tudo que telemetria_alertas já grava (confirmado fora do limite,
     "sem sinal"), inclusive o que NUNCA virou O.S. (hoje isso só
     aparece na tela ao vivo de Alertas, sem histórico consultável).
  ===================================================== */

  async alertasDeMonitoramento(
    filtros: FiltrosRelatorioAlerta
  ): Promise<Paginado<RelatorioAlertaMonitoramento>> {

    const params: any[] = [filtros.empresaId];
    const conditions: string[] = [`a.empresa_id = $1`];
    let paramIndex = 2;

    if (filtros.dataInicial) {
      conditions.push(`a.aberto_em >= $${paramIndex}::date`);
      params.push(filtros.dataInicial);
      paramIndex++;
    }

    if (filtros.dataFinal) {
      conditions.push(`a.aberto_em < ($${paramIndex}::date + INTERVAL '1 day')`);
      params.push(filtros.dataFinal);
      paramIndex++;
    }

    if (filtros.setorId !== undefined && filtros.setorId !== null) {
      conditions.push(`m.setor_id = $${paramIndex}`);
      params.push(filtros.setorId);
      paramIndex++;
    }

    if (filtros.maquinaId !== undefined && filtros.maquinaId !== null) {
      conditions.push(`a.maquina_id = $${paramIndex}`);
      params.push(filtros.maquinaId);
      paramIndex++;
    }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const fromEWhere = `
      FROM telemetria_alertas a
      JOIN maquinas m ON m.id = a.maquina_id
      LEFT JOIN setores s ON s.id = m.setor_id
      ${where}
    `;

    const { sqlLimite, paramsConsulta } = this.paginar(
      params,
      filtros.pagina,
      filtros.porPagina
    );

    const [{ rows }, totalItens] = await Promise.all([
      pool.query(
        `
        SELECT

          a.id,
          a.maquina_id,
          m.nome AS maquina_nome,
          s.nome AS setor_nome,

          a.chave,
          a.nivel,
          a.valor,
          a.limite,
          a.status,
          a.detalhe,
          a.ordem_servico_id,

          a.aberto_em,
          a.resolvido_em,

          EXTRACT(EPOCH FROM (COALESCE(a.resolvido_em, NOW()) - a.aberto_em)) AS duracao_segundos

        ${fromEWhere}

        ORDER BY a.aberto_em DESC

        ${sqlLimite}
        `,
        paramsConsulta
      ),
      sqlLimite ? this.contarTotal(fromEWhere, params) : Promise.resolve(0),
    ]);

    return {
      itens: rows,
      totalItens: sqlLimite ? totalItens : rows.length,
    };
  }


  /* =====================================================
     RELATÓRIO 5
     INSPEÇÕES DE SEGURANÇA (uma linha por inspeção)
  ===================================================== */

  async inspecoesRealizadas(
    filtros: FiltrosRelatorioInspecao
  ): Promise<Paginado<RelatorioInspecao>> {

    const params: any[] = [filtros.empresaId];
    const conditions: string[] = [`i.empresa_id = $1`];
    let paramIndex = 2;

    if (filtros.dataInicial) {
      conditions.push(`i.criado_em >= $${paramIndex}::date`);
      params.push(filtros.dataInicial);
      paramIndex++;
    }

    if (filtros.dataFinal) {
      conditions.push(`i.criado_em < ($${paramIndex}::date + INTERVAL '1 day')`);
      params.push(filtros.dataFinal);
      paramIndex++;
    }

    if (filtros.setorId !== undefined && filtros.setorId !== null) {
      conditions.push(`m.setor_id = $${paramIndex}`);
      params.push(filtros.setorId);
      paramIndex++;
    }

    if (filtros.maquinaId !== undefined && filtros.maquinaId !== null) {
      conditions.push(`i.maquina_id = $${paramIndex}`);
      params.push(filtros.maquinaId);
      paramIndex++;
    }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const fromEWhere = `
      FROM inspecoes i
      JOIN maquinas m ON m.id = i.maquina_id
      LEFT JOIN setores s ON s.id = m.setor_id
      LEFT JOIN usuarios u ON u.id = i.tecnico_id
      LEFT JOIN inspecao_respostas r ON r.inspecao_id = i.id
      LEFT JOIN ordens_servico os ON os.id = r.ordem_servico_id
      ${where}
    `;

    const { sqlLimite, paramsConsulta } = this.paginar(
      params,
      filtros.pagina,
      filtros.porPagina
    );

    const [{ rows }, totalItens] = await Promise.all([
      pool.query(
      `
      SELECT

        i.id,
        i.maquina_id,
        m.nome AS maquina_nome,
        s.nome AS setor_nome,
        i.modelo_nome,
        u.nome AS tecnico_nome,
        i.criado_em,

        COUNT(r.id)::int AS total_itens,
        COUNT(*) FILTER (WHERE r.resposta = 'ok')::int AS total_ok,
        COUNT(*) FILTER (WHERE r.resposta = 'nao_ok')::int AS total_reprovados,
        COUNT(*) FILTER (WHERE r.resposta = 'nao_se_aplica')::int AS total_na,
        BOOL_OR(r.ordem_servico_id IS NOT NULL) AS teve_os,

        -- contagem por status das O.S. ligadas (uma inspeção pode ter mais de
        -- um item reprovado, cada um com a própria O.S.) — dá pra montar uma
        -- "situação" única e objetiva (pendente/resolvida/cancelada) sem
        -- quem olha o relatório precisar abrir cada O.S. uma por uma
        COUNT(DISTINCT os.id) FILTER (WHERE os.status NOT IN ('FINALIZADA', 'CANCELADA'))::int AS os_pendentes,
        COUNT(DISTINCT os.id) FILTER (WHERE os.status = 'FINALIZADA')::int AS os_finalizadas,
        COUNT(DISTINCT os.id) FILTER (WHERE os.status = 'CANCELADA')::int AS os_canceladas,

        STRING_AGG(
          CASE WHEN r.resposta = 'nao_ok'
            THEN r.pergunta || COALESCE(' — ' || NULLIF(r.observacao, ''), '')
          END,
          '; ' ORDER BY r.id
        ) AS itens_reprovados

      ${fromEWhere}

      GROUP BY i.id, m.nome, s.nome, i.modelo_nome, u.nome, i.criado_em
      ORDER BY i.criado_em DESC

      ${sqlLimite}
      `,
      paramsConsulta
      ),
      // COUNT(DISTINCT i.id) em vez de COUNT(*) porque o fromEWhere faz JOIN
      // com inspecao_respostas/ordens_servico — uma inspeção pode "abrir"
      // várias linhas antes do GROUP BY, e aqui queremos o total de
      // INSPEÇÕES (a unidade de paginação), não de linhas intermediárias.
      sqlLimite ? this.contarTotal(fromEWhere, params, "COUNT(DISTINCT i.id)") : Promise.resolve(0),
    ]);

    return {
      itens: rows,
      totalItens: sqlLimite ? totalItens : rows.length,
    };
  }

  /* =====================================================
     RASTREABILIDADE DE ESTOQUE DE EPI (entradas, saídas e trocas de CA,
     numa timeline só — UNION ALL de duas tabelas de naturezas diferentes)
  ===================================================== */

  async estoqueEpi(filtros: FiltrosRelatorioEstoqueEpi): Promise<RelatorioEstoqueEpiItem[]> {
    const params: any[] = [filtros.empresaId];
    // filtro de tipo entra ANTES da janela (soma corrida) — só reduz quais
    // tipos entram na conta, não estraga a soma de cada um; filtro de data
    // só pode entrar DEPOIS da janela, senão o saldo corrido "recomeçaria"
    // no meio do período e mostraria um número errado pra quem só quer ver
    // os últimos 30 dias, por exemplo.
    const condicoesMovimentoBase: string[] = [`m.empresa_id = $1`];
    const condicoesTroca: string[] = [`h.empresa_id = $1`];
    const condicoesDataSaldo: string[] = [];
    let paramIndex = 2;

    if (filtros.tipoId !== undefined && filtros.tipoId !== null) {
      condicoesMovimentoBase.push(`m.tipo_id = $${paramIndex}`);
      condicoesTroca.push(`h.tipo_id = $${paramIndex}`);
      params.push(filtros.tipoId);
      paramIndex++;
    }

    if (filtros.dataInicial) {
      condicoesDataSaldo.push(`data >= $${paramIndex}::date`);
      condicoesTroca.push(`h.criado_em >= $${paramIndex}::date`);
      params.push(filtros.dataInicial);
      paramIndex++;
    }

    if (filtros.dataFinal) {
      condicoesDataSaldo.push(`data < ($${paramIndex}::date + INTERVAL '1 day')`);
      condicoesTroca.push(`h.criado_em < ($${paramIndex}::date + INTERVAL '1 day')`);
      params.push(filtros.dataFinal);
      paramIndex++;
    }

    const filtroDataSaldo = condicoesDataSaldo.length > 0 ? `WHERE ${condicoesDataSaldo.join(" AND ")}` : "";

    const { rows } = await pool.query(
      `
      WITH mov_base AS (
        SELECT
          'mov-' || m.id AS id,
          m.criado_em AS data,
          m.id AS ordem,
          m.tipo_movimento AS evento,
          m.tipo_id,
          et.nome AS tipo_nome,
          m.quantidade,
          COALESCE(
            m.motivo,
            CASE
              WHEN m.entrega_item_id IS NOT NULL THEN 'Entrega de EPI'
              WHEN m.tipo_movimento = 'entrada' THEN 'Entrada registrada manualmente'
              ELSE 'Saída registrada manualmente'
            END
          ) AS detalhe,
          u.nome AS responsavel_nome,
          emp.nome AS empresa_nome
        FROM epi_estoque_movimentos m
        JOIN epi_tipos et ON et.id = m.tipo_id
        JOIN empresas emp ON emp.id = m.empresa_id
        LEFT JOIN usuarios u ON u.id = m.criado_por
        WHERE ${condicoesMovimentoBase.join(" AND ")}
      ),
      mov_com_saldo AS (
        SELECT
          id, data, evento, tipo_id, tipo_nome, quantidade, detalhe, responsavel_nome, empresa_nome,
          (SUM(CASE WHEN evento = 'entrada' THEN quantidade ELSE -quantidade END)
            OVER (PARTITION BY tipo_id ORDER BY data, ordem))::int AS saldo_apos
        FROM mov_base
      )
      SELECT * FROM mov_com_saldo
      ${filtroDataSaldo}

      UNION ALL

      SELECT
        'ca-' || h.id AS id,
        h.criado_em AS data,
        'troca_ca' AS evento,
        h.tipo_id,
        h.tipo_nome,
        NULL AS quantidade,
        'CA ' || COALESCE(h.ca_anterior, '—') || ' → ' || COALESCE(h.ca_novo, '—')
          || ' · sobravam ' || h.estoque_no_momento || ' unidade(s) do CA anterior' AS detalhe,
        u2.nome AS responsavel_nome,
        emp2.nome AS empresa_nome,
        NULL::int AS saldo_apos
      FROM epi_ca_historico h
      JOIN empresas emp2 ON emp2.id = h.empresa_id
      LEFT JOIN usuarios u2 ON u2.id = h.trocado_por
      WHERE ${condicoesTroca.join(" AND ")}

      ORDER BY data DESC
      `,
      params
    );

    return rows;
  }

}