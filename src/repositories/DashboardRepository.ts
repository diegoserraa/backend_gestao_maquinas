import { pool } from "../database/connection";


export class DashboardRepository {



    private montarFiltroPeriodo(
        dataInicio?: string,
        dataFim?: string,
        campo = "os.data_abertura",
        valoresIniciais: any[] = []
    ) {


        const filtros:string[] = [];
        const valores:any[] = [...valoresIniciais];



        if(dataInicio){

            valores.push(dataInicio);

            filtros.push(
                `${campo} >= $${valores.length}`
            );

        }



        if(dataFim){

            valores.push(dataFim);

            filtros.push(
                `${campo} < ($${valores.length}::date + INTERVAL '1 day')`
            );

        }



        return {

            where:
                filtros.length
                    ? `AND ${filtros.join(" AND ")}`
                    : "",

            valores

        };


    }







    // =========================
    // KPIs
    // =========================



    async obterKPIs(
    dataInicio?: string,
    dataFim?: string,
    empresaId?: string
) {

    const filtro =
        this.montarFiltroPeriodo(
            dataInicio,
            dataFim,
            "os.data_abertura",
            [empresaId]
        );

    const { rows } =
        await pool.query(

            `

            SELECT

            COUNT(*) FILTER(
                WHERE os.status = 'ABERTA'
            ) AS os_abertas,

            COUNT(*) FILTER(
                WHERE os.status = 'ATRIBUIDA'
            ) AS os_atribuidas,

            COUNT(*) FILTER(
                WHERE os.status = 'EM_ANDAMENTO'
            ) AS os_andamento,

            COUNT(*) FILTER(
                WHERE os.status = 'PAUSADA'
            ) AS os_pausadas,

            COUNT(*) FILTER(
                WHERE os.status = 'FINALIZADA'
            ) AS os_finalizadas,

            COUNT(*) FILTER(
                WHERE os.status = 'CANCELADA'
            ) AS os_canceladas,

            -- "preventivas"/"corretivas" contam por tipo, mas sem as canceladas: uma
            -- O.S. cancelada não é mais um trabalho preventivo/corretivo em aberto ou
            -- concluído, é só um registro que não vingou — ela tem card próprio.
            COUNT(*) FILTER(
                WHERE os.tipo_manutencao = 'PREVENTIVA'
                  AND os.status <> 'CANCELADA'
            ) AS preventivas,

            COUNT(*) FILTER(
                WHERE os.tipo_manutencao = 'CORRETIVA'
                  AND os.status <> 'CANCELADA'
            ) AS corretivas

            FROM ordens_servico os

            WHERE os.empresa_id = $1

            ${filtro.where}

            `,
            filtro.valores
        );

    return rows[0];

}








    // =========================
    // EVOLUÇÃO
    // =========================



    async obterEvolucaoOS(
        dataInicio?:string,
        dataFim?:string,
        empresaId?: string
    ){



        const filtro =
            this.montarFiltroPeriodo(
                dataInicio,
                dataFim,
                "os.data_abertura",
                [empresaId]
            );



        const {rows} =
            await pool.query(`


            SELECT

            DATE(os.data_abertura) AS dia,

            COUNT(*) AS total


            FROM ordens_servico os


            WHERE os.empresa_id = $1

            ${filtro.where}


            GROUP BY DATE(os.data_abertura)

            ORDER BY dia



            `,
            filtro.valores
        );



        return rows;

    }








    // =========================
    // DISPONIBILIDADE
    // =========================



    // =========================
// DISPONIBILIDADE
// =========================

async obterTempoMedioResolucao(
  dataInicio?: string,
  dataFim?: string,
  empresaId?: string
) {
  const filtro = this.montarFiltroPeriodo(
    dataInicio,
    dataFim,
    "os.data_abertura",
    [empresaId]
  );

  const { rows } = await pool.query(
    `
    SELECT
      DATE(os.data_resolucao) AS dia,

      AVG(
        EXTRACT(
          EPOCH FROM (
            os.data_resolucao - os.data_abertura
          )
        )
      ) AS segundos

    FROM ordens_servico os

    WHERE
      os.status = 'FINALIZADA'
      AND os.data_resolucao IS NOT NULL
      AND os.empresa_id = $1

      ${filtro.where}

    GROUP BY DATE(os.data_resolucao)

    ORDER BY dia
    `,
    filtro.valores
  );


  const evolucao = rows.map((row) => {
    const segundos = Math.round(Number(row.segundos) || 0);

    return {
      dia: row.dia,
      segundos,
      horas: Number((segundos / 3600).toFixed(2)),
      formatado: this.formatarTempo(segundos)
    };
  });


  const totalSegundos = Math.round(
    evolucao.reduce(
      (total, item) => total + item.segundos,
      0
    ) / (evolucao.length || 1)
  );


  return {
    resumo: {
      segundos: totalSegundos,
      formatado: this.formatarTempo(totalSegundos)
    },

    evolucao
  };
}


private formatarTempo(segundos: number) {

  const horas = Math.floor(segundos / 3600);

  const minutos = Math.floor(
    (segundos % 3600) / 60
  );


  if (horas > 0 && minutos > 0) {
    return `${horas}h ${minutos}min`;
  }


  if (horas > 0) {
    return `${horas}h`;
  }


  return `${minutos}min`;
}





    // =========================
    // MÁQUINAS PARADAS
    // =========================



    async obterMaquinasMaisParadas(
        dataInicio?:string,
        dataFim?:string,
        empresaId?: string
    ){


        const filtro =
            this.montarFiltroPeriodo(
                dataInicio,
                dataFim,
                "os.data_abertura",
                [empresaId]
            );



        const {rows} =
            await pool.query(`


            SELECT

            m.id,
            m.nome,
            COUNT(os.id) total


            FROM maquinas m


            INNER JOIN ordens_servico os

            ON os.maquina_id=m.id



            WHERE m.empresa_id = $1

            ${filtro.where}



            GROUP BY
            m.id,
            m.nome



            ORDER BY total DESC


            LIMIT 10


            `,
            filtro.valores
        );



        return rows;


    }








// "Preventiva atrasada" é uma O.S. de preventiva atrasada: parte das O.S.
// abertas (não das máquinas), então SEMPRE tem uma O.S. de verdade por trás
// pra o front linkar direto — nada de cair numa máquina sem O.S. Sem filtro
// de período de propósito: isso é o backlog ATUAL (quem ainda não teve
// nenhum movimento), não uma métrica histórica (mesmo motivo do card
// "Máquinas Paradas" não ter período).
async obterPreventivasVencidas(empresaId?: string) {

    const { rows } = await pool.query(

        `
        SELECT
            m.id AS maquina_id,
            m.nome,
            m.proxima_manutencao,

            (
                CURRENT_DATE -
                m.proxima_manutencao
            )::integer AS dias_atraso,

            os.id AS os_id

        FROM ordens_servico os
        JOIN maquinas m ON m.id = os.maquina_id

        WHERE
            os.tipo_manutencao = 'PREVENTIVA'
            AND os.status IN (
                'ABERTA',
                'ATRIBUIDA',
                'EM_ANDAMENTO',
                'PAUSADA'
            )
            AND os.empresa_id = $1

            -- defensivo: se alguém abrir uma preventiva manualmente ANTES da
            -- data vencer, ela não é "atrasada" — não deveria acontecer via
            -- cron (só cria depois de vencida), mas pode acontecer manual
            AND m.proxima_manutencao IS NOT NULL
            AND m.proxima_manutencao < CURRENT_DATE

        ORDER BY
            dias_atraso DESC,
            m.nome ASC
        `,
        [empresaId]
    );

    return {
        resumo: {
            total: rows.length,
        },

        maquinas: rows,
    };
}







    async obterRankingTecnicos(
        dataInicio?:string,
        dataFim?:string,
        empresaId?: string
    ){


        const filtro =
            this.montarFiltroPeriodo(
                dataInicio,
                dataFim,
                "os.data_abertura",
                [empresaId]
            );



        const {rows}=

        await pool.query(`


        SELECT

        u.id,
        u.nome,
        COUNT(os.id) total


        FROM usuarios u


        INNER JOIN ordens_servico os

        ON os.id_tecnico=u.id



        WHERE os.status='FINALIZADA' AND os.execucao_externa = false
        AND os.empresa_id = $1


        ${filtro.where}



        GROUP BY
        u.id,
        u.nome



        ORDER BY total DESC



        LIMIT 10



        `,
        filtro.valores);



        return rows;


    }









async obterCustos(
    dataInicio?: string,
    dataFim?: string,
    empresaId?: string
) {

    const filtro =
        this.montarFiltroPeriodo(
            dataInicio,
            dataFim,
            "os.data_abertura",
            [empresaId]
        );



    // =========================
    // RESUMO GERAL, CUSTO POR MÁQUINA, CUSTO POR TIPO, EVOLUÇÃO MENSAL E TOP O.S.
    // =========================
    // as 5 consultas abaixo não dependem uma da outra — rodar em paralelo (Promise.all)
    // em vez de em série corta a latência deste endpoint em até 5x sob carga.

    const [resumo, maquinas, tipos, evolucao, topOS] = await Promise.all([
        pool.query(

        `

        SELECT

        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
            ),
            0
        ) AS material,


        COALESCE(
            SUM(
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS terceirizado,


        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
                +
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS total


        FROM ordens_servico os


        WHERE os.status = 'FINALIZADA' AND os.empresa_id = $1


        ${filtro.where}


        `,

        filtro.valores

    ),







    // =========================
    // CUSTO POR MÁQUINA
    // =========================


    pool.query(

        `

        SELECT


        m.nome,


        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
            ),
            0
        ) AS material,


        COALESCE(
            SUM(
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS terceirizado,


        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
                +
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS total



        FROM maquinas m



        INNER JOIN ordens_servico os

        ON os.maquina_id = m.id



        WHERE os.status = 'FINALIZADA' AND os.empresa_id = $1



        ${filtro.where}



        GROUP BY m.id, m.nome



        ORDER BY total DESC



        LIMIT 10



        `,

        filtro.valores

    ),







    // =========================
    // CUSTO POR TIPO DE MANUTENÇÃO
    // =========================


    pool.query(

        `

        SELECT


        os.tipo_manutencao AS tipo,


        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
                +
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS total



        FROM ordens_servico os



        WHERE os.status = 'FINALIZADA' AND os.empresa_id = $1



        ${filtro.where}



        GROUP BY os.tipo_manutencao



        ORDER BY total DESC



        `,

        filtro.valores

    ),







    // =========================
    // EVOLUÇÃO MENSAL
    // =========================


    pool.query(

        `

        SELECT


        TO_CHAR(
            DATE_TRUNC(
                'month',
                os.data_resolucao
            ),
            'YYYY-MM'
        ) AS mes,



        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
            ),
            0
        ) AS material,


        COALESCE(
            SUM(
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS terceirizado,


        COALESCE(
            SUM(
                COALESCE(os.valor_gasto,0)
                +
                COALESCE(os.valor_parceiro,0)
            ),
            0
        ) AS total



        FROM ordens_servico os



        WHERE os.status = 'FINALIZADA' AND os.empresa_id = $1



        ${filtro.where}



        GROUP BY
        DATE_TRUNC(
            'month',
            os.data_resolucao
        )



        ORDER BY mes



        `,

        filtro.valores

    ),

    // =========================
    // TOP 10 O.S. MAIS CARAS
    // =========================
    // alimenta o drill-down "Total no período" do card de Custos — o gestor
    // quer saber não só QUANTO gastou, mas EM QUAL conserto especificamente.
    pool.query(
        `
        SELECT
            os.id,
            m.nome AS maquina_nome,
            os.tipo_manutencao,
            os.descricao,
            os.data_resolucao,
            COALESCE(os.valor_gasto, 0) AS material,
            COALESCE(os.valor_parceiro, 0) AS terceirizado,
            COALESCE(os.valor_gasto, 0) + COALESCE(os.valor_parceiro, 0) AS total

        FROM ordens_servico os
        INNER JOIN maquinas m ON m.id = os.maquina_id

        WHERE os.status = 'FINALIZADA' AND os.empresa_id = $1
        ${filtro.where}
        AND (COALESCE(os.valor_gasto, 0) + COALESCE(os.valor_parceiro, 0)) > 0

        ORDER BY total DESC
        LIMIT 10
        `,
        filtro.valores
    ),
    ]);







    return {


        resumo: resumo.rows[0],


        maquinas: maquinas.rows,


        tipos_manutencao: tipos.rows,


        evolucao: evolucao.rows,


        topOS: topOS.rows


    };

}









    async obterAlertas(empresaId: string){


        const {rows}=

        await pool.query(`


        SELECT

        id,
        descricao,
        prioridade,
        maquina_id



        FROM ordens_servico



        WHERE prioridade='CRITICA'


        AND status NOT IN(
            'FINALIZADA',
            'CANCELADA'
        )
        AND empresa_id = $1


        ORDER BY data_abertura DESC



        `, [empresaId]);



        return rows;


    }









    // =========================
    // TECNICO
    // =========================



   async obterTotalOSTecnico(tecnicoId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM ordens_servico
        WHERE id_tecnico = $1 AND empresa_id = $2
        `,
        [tecnicoId, empresaId]
    );

    return rows[0];
}

async obterOSTecnicoAbertas(tecnicoId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT
            os.id,
            os.maquina_id,
            m.nome AS maquina_nome,
            os.descricao,
            os.status,
            os.tipo_manutencao,
            os.prioridade,
            os.data_abertura
        FROM ordens_servico os
        LEFT JOIN maquinas m ON m.id = os.maquina_id
        WHERE os.id_tecnico = $1
        AND os.empresa_id = $2
        AND os.status IN ('ABERTA', 'ATRIBUIDA')
        ORDER BY os.data_abertura DESC
        `,
        [tecnicoId, empresaId]
    );

    return {
        total: rows.length,
        ordens: rows
    };
}

async obterOSAndamentoTecnico(tecnicoId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT
            os.id,
            os.maquina_id,
            m.nome AS maquina_nome,
            os.descricao,
            os.status,
            os.tipo_manutencao,
            os.prioridade,
            os.data_abertura,
            os.data_inicio_atendimento,
            os.pausada_em,
            os.motivo_pausa,
            os.tempo_pausado_segundos
        FROM ordens_servico os
        LEFT JOIN maquinas m ON m.id = os.maquina_id
        WHERE os.id_tecnico = $1
        AND os.empresa_id = $2
        AND os.status IN ('EM_ANDAMENTO', 'PAUSADA')
        ORDER BY os.data_inicio_atendimento DESC
        `,
        [tecnicoId, empresaId]
    );

    return {
        total: rows.length,
        ordens: rows
    };
}

async obterOSFinalizadasTecnico(tecnicoId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT
            os.id,
            os.maquina_id,
            m.nome AS maquina_nome,
            os.descricao,
            os.status,
            os.tipo_manutencao,
            os.prioridade,
            os.data_abertura,
            os.data_resolucao,
            os.resolucao,
            os.valor_gasto
        FROM ordens_servico os
        LEFT JOIN maquinas m ON m.id = os.maquina_id
        WHERE os.id_tecnico = $1
        AND os.empresa_id = $2
        AND os.status = 'FINALIZADA'
        ORDER BY os.data_resolucao DESC
        LIMIT 20
        `,
        [tecnicoId, empresaId]
    );

    return {
        total: rows.length,
        ordens: rows
    };
}

async obterHistoricoTecnico(tecnicoId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT
            os.id,
            os.maquina_id,
            m.nome AS maquina_nome,
            os.descricao,
            os.status,
            os.tipo_manutencao,
            os.prioridade,
            os.data_abertura,
            os.data_resolucao,
            os.resolucao,
            os.valor_gasto
        FROM ordens_servico os
        LEFT JOIN maquinas m ON m.id = os.maquina_id
        WHERE os.id_tecnico = $1
        AND os.empresa_id = $2
        ORDER BY os.data_abertura DESC
        LIMIT 20
        `,
        [tecnicoId, empresaId]
    );

    return rows;
}







    // =========================
    // OPERADOR
    // =========================



    async obterOSAbertasOperador(operadorId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM ordens_servico
        WHERE id_solicitante = $1
        AND empresa_id = $2
        AND status IN ('ABERTA', 'ATRIBUIDA')
        `,
        [operadorId, empresaId]
    );

    return rows[0];
}

async obterOSAndamentoOperador(operadorId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM ordens_servico
        WHERE id_solicitante = $1
        AND empresa_id = $2
        AND status IN ('EM_ANDAMENTO', 'PAUSADA')
        `,
        [operadorId, empresaId]
    );

    return rows[0];
}

async obterOSFinalizadasOperador(operadorId: number, empresaId: string) {
    const { rows } = await pool.query(
        `
        SELECT COUNT(*) AS total
        FROM ordens_servico
        WHERE id_solicitante = $1
        AND empresa_id = $2
        AND status = 'FINALIZADA'
        `,
        [operadorId, empresaId]
    );

    return rows[0];
}







    async obterHistoricoOperador(
        operadorId:number,
        empresaId: string
    ){


        const {rows}=

        await pool.query(`


        SELECT *


        FROM ordens_servico


        WHERE id_solicitante=$1
        AND empresa_id=$2


        ORDER BY data_abertura DESC


        LIMIT 20



        `,
        [operadorId, empresaId]);



        return rows;


    }




    // "Máquina parada" (v1 enxuto): duração nunca é guardada, sempre calculada
    // na consulta — da abertura até resolução/cancelamento, ou até agora se
    // ainda aberta. É sempre o estado ATUAL, sem filtro de período: um
    // "X horas paradas no período" somando máquinas diferentes foi testado
    // e não fez sentido pro gestor (feedback real de uso) — o que importa é
    // quais máquinas estão paradas agora e há quanto tempo cada uma.
    async obterResumoParadas(empresaId?: string) {


        const agora = await pool.query(
            `
            SELECT COUNT(*)::int AS total
            FROM ordens_servico
            WHERE empresa_id = $1
              AND maquina_parada = true
              AND status NOT IN ('FINALIZADA', 'CANCELADA')
            `,
            [empresaId]
        );


        // quais máquinas, pra o gestor não precisar adivinhar — mesmo filtro
        // de "agora" acima, só que trazendo os dados pra exibir
        const maquinas = await pool.query(
            `
            SELECT
                os.id AS os_id,
                os.maquina_id,
                m.nome AS maquina_nome,
                os.motivo_parada,
                os.data_abertura
            FROM ordens_servico os
            JOIN maquinas m ON m.id = os.maquina_id
            WHERE os.empresa_id = $1
              AND os.maquina_parada = true
              AND os.status NOT IN ('FINALIZADA', 'CANCELADA')
            ORDER BY os.data_abertura ASC
            `,
            [empresaId]
        );


        return {
            paradasAgora: agora.rows[0].total,
            maquinas: maquinas.rows.map((r) => ({
                osId: r.os_id,
                maquinaId: r.maquina_id,
                maquinaNome: r.maquina_nome,
                motivoParada: r.motivo_parada,
                dataAbertura: r.data_abertura,
            })),
        };


    }


}