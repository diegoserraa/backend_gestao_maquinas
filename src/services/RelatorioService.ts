import ExcelJS from "exceljs";

import {
  FiltrosRelatorioOS,
  FiltrosRelatorioMaquina,
  FiltrosRelatorioTecnico,
  FiltrosRelatorioAlerta,
  FiltrosRelatorioInspecao,
  FiltrosRelatorioEstoqueEpi,
} from "../interfaces/Irelatorio";

import {
  RelatorioRepository
} from "../repositories/RelatorioRepository";


export class RelatorioService {

  private repository = new RelatorioRepository();


  /* =====================================================
     RELATÓRIO HISTÓRICO DE OS
  ===================================================== */

  async ExportarHistoricoOS(
    filtros: FiltrosRelatorioOS
  ): Promise<ExcelJS.Buffer> {

    const { itens: dados } =
      await this.repository.historicoOrdensServico(
        filtros
      );


    const workbook =
      new ExcelJS.Workbook();


    workbook.creator =
      "Sistema de Manutenção";

    workbook.created =
      new Date();


    const worksheet =
      workbook.addWorksheet(
        "Histórico de OS"
      );


    /* =========================
       TÍTULO
    ========================= */

    worksheet.mergeCells("A1:T1");


    const titulo =
      worksheet.getCell("A1");


    titulo.value =
      "Histórico de Ordens de Serviço";


    titulo.font = {
      bold: true,
      size: 16,
    };


    titulo.alignment = {
      horizontal: "center",
      vertical: "middle",
    };


    worksheet.getRow(1).height =
      28;


    /* =========================
       COLUNAS
    ========================= */

    worksheet.columns = [

      {
        key: "id",
        width: 10,
      },

      {
        key: "maquina_nome",
        width: 24,
      },

      {
        key: "setor_nome",
        width: 20,
      },

      {
        key: "descricao",
        width: 35,
      },

      {
        key: "status",
        width: 18,
      },

      {
        key: "tipo_manutencao",
        width: 18,
      },

      {
        key: "prioridade",
        width: 15,
      },

      {
        key: "tecnico_nome",
        width: 24,
      },

      {
        key: "solicitante_nome",
        width: 24,
      },

      {
        key: "data_abertura",
        width: 20,
      },

      {
        key: "data_atribuicao",
        width: 20,
      },

      {
        key: "data_inicio_atendimento",
        width: 22,
      },

      {
        key: "data_resolucao",
        width: 20,
      },

      {
        key: "resolucao",
        width: 35,
      },

      {
        key: "motivo_cancelamento",
        width: 30,
      },

      {
        key: "valor_gasto",
        width: 16,
      },

      {
        key: "valor_parceiro",
        width: 16,
      },

      {
        key: "tempo_pausado",
        width: 16,
      },

      {
        key: "motivo_parada",
        width: 30,
      },

      {
        key: "tempo_parado",
        width: 16,
      },
    ];


    /* =========================
       CABEÇALHO
    ========================= */

    const headerRow =
      worksheet.getRow(2);


    headerRow.values = [

      "Número da OS",

      "Máquina",

      "Setor",

      "Descrição do Problema",

      "Status",

      "Tipo de Manutenção",

      "Prioridade",

      "Técnico Responsável",

      "Solicitante",

      "Data de Abertura",

      "Data de Atribuição",

      "Início do Atendimento",

      "Data de Finalização",

      "Descrição da Solução",

      "Motivo do Cancelamento",

      "Custo da Manutenção",

      "Custo do Parceiro",

      "Tempo Pausado",

      "Motivo da Parada",

      "Tempo Parado",
    ];


    headerRow.font = {
      bold: true,
    };


    headerRow.alignment = {
      vertical: "middle",
      horizontal: "center",
    };


    headerRow.height = 24;


    headerRow.eachCell((cell) => {

      cell.border = {

        top: {
          style: "thin",
        },

        bottom: {
          style: "thin",
        },

        left: {
          style: "thin",
        },

        right: {
          style: "thin",
        },
      };

    });


    /* =========================
       DADOS
    ========================= */

    dados.forEach((item) => {

      const row =
        worksheet.addRow({

          id:
            item.id,

          maquina_nome:
            item.maquina_nome,

          setor_nome:
            item.setor_nome ?? "-",

          descricao:
            item.descricao ?? "-",

          status:
            item.status,

          tipo_manutencao:
            item.tipo_manutencao ?? "-",

          prioridade:
            item.prioridade ?? "-",

          tecnico_nome:
            item.tecnico_nome ?? "-",

          solicitante_nome:
            item.solicitante_nome ?? "-",


          data_abertura:
            item.data_abertura
              ? this.formatarDataHora(item.data_abertura)
              : null,

          data_atribuicao:
            item.data_atribuicao
              ? this.formatarDataHora(item.data_atribuicao)
              : null,

          data_inicio_atendimento:
            item.data_inicio_atendimento
              ? this.formatarDataHora(item.data_inicio_atendimento)
              : null,

          data_resolucao:
            item.data_resolucao
              ? this.formatarDataHora(item.data_resolucao)
              : null,

          resolucao:
            item.resolucao ?? "-",


          motivo_cancelamento:
            item.motivo_cancelamento ?? "-",


          valor_gasto:
            item.valor_gasto ?? 0,


          valor_parceiro:
            item.valor_parceiro ?? 0,

          tempo_pausado:
            item.tempo_pausado_segundos
              ? this.formatarDuracao(item.tempo_pausado_segundos)
              : "-",

          motivo_parada:
            item.maquina_parada
              ? item.motivo_parada ?? "-"
              : "-",

          tempo_parado:
            item.maquina_parada && item.tempo_parado_segundos
              ? this.formatarDuracao(item.tempo_parado_segundos)
              : "-",

        });

      row.getCell(
        "valor_gasto"
      ).numFmt =
        "R$ #,##0.00";


      row.getCell(
        "valor_parceiro"
      ).numFmt =
        "R$ #,##0.00";


      row.alignment = {
        vertical: "top",
      };


      row.eachCell((cell) => {

        cell.border = {

          bottom: {
            style: "hair",
          },

        };

      });

    });


    /* =========================
       FILTRO DO EXCEL
    ========================= */

    worksheet.autoFilter = {

      from: "A2",

      to: "R2",

    };


    worksheet.views = [

      {
        state: "frozen",
        ySplit: 2,
      },

    ];


    return workbook.xlsx.writeBuffer();
  }


  /* =====================================================
     RELATÓRIO DE INDICADORES
  ===================================================== */

  async ExportarIndicadoresMaquinas(
    filtros: FiltrosRelatorioMaquina
  ): Promise<ExcelJS.Buffer> {

    const dados =
      await this.repository.indicadoresPorMaquina(
        filtros
      );


    const workbook =
      new ExcelJS.Workbook();


    workbook.creator =
      "Sistema de Manutenção";

    workbook.created =
      new Date();


    const worksheet =
      workbook.addWorksheet(
        "Indicadores"
      );


    /* =====================================================
       TÍTULO
    ===================================================== */

    worksheet.mergeCells("A1:P1");


    const titulo =
      worksheet.getCell("A1");


    titulo.value =
      "Indicadores de Manutenção por Máquina";


    titulo.font = {
      bold: true,
      size: 16,
    };


    titulo.alignment = {
      horizontal: "center",
      vertical: "middle",
    };


    worksheet.getRow(1).height =
      28;


    /* =====================================================
       COLUNAS
    ===================================================== */

    worksheet.columns = [

      {
        key: "maquina_nome",
        width: 25,
      },

      {
        key: "setor_nome",
        width: 22,
      },

      {
        key: "total_os",
        width: 14,
      },

      {
        key: "os_abertas",
        width: 15,
      },

      {
        key: "os_atribuidas",
        width: 17,
      },

      {
        key: "os_em_andamento",
        width: 20,
      },

      {
        key: "os_pausadas",
        width: 16,
      },

      {
        key: "os_canceladas",
        width: 18,
      },

      {
        key: "os_finalizadas",
        width: 18,
      },

      {
        key: "mttr",
        width: 28,
      },

      {
        key: "mtbf",
        width: 28,
      },

      {
        key: "tempo_atendimento",
        width: 30,
      },

      {
        key: "corretivas",
        width: 22,
      },

      {
        key: "preventivas",
        width: 22,
      },

      {
        key: "ultima_os_abertura",
        width: 24,
      },

      {
        key: "ultima_manutencao",
        width: 24,
      },

    ];


    /* =====================================================
       CABEÇALHO
    ===================================================== */

    const headerRow =
      worksheet.getRow(2);


    headerRow.values = [

      "Máquina",

      "Setor",

      "Total de OS",

      "OS Abertas",

      "OS Atribuídas",

      "OS em Andamento",

      "OS Pausadas",

      "OS Canceladas",

      "OS Finalizadas",

      "Tempo Médio para Reparo (MTTR)",

      "Tempo Médio entre Falhas (MTBF)",

      "Tempo Médio até o Atendimento",

      "Manutenções Corretivas",

      "Manutenções Preventivas",

      "Última OS Aberta",

      "Última Manutenção",

    ];


    headerRow.font = {
      bold: true,
    };


    headerRow.alignment = {

      horizontal: "center",

      vertical: "middle",

      wrapText: true,

    };


    headerRow.height =
      42;


    /* =====================================================
       FORMATAR TEMPO
    ===================================================== */

    const formatarTempo = (
      segundos: number | null
    ): string => {

      if (segundos == null) {

        return "—";

      }


      if (segundos < 60) {

        return `${Math.round(segundos)}s`;

      }


      if (segundos < 3600) {

        const minutos =
          Math.floor(
            segundos / 60
          );

        return `${minutos}min`;

      }


      if (segundos < 86400) {

        const horas =
          Math.floor(
            segundos / 3600
          );


        const minutos =
          Math.floor(
            (segundos % 3600) / 60
          );


        return `${horas}h ${minutos}min`;

      }


      const dias =
        (segundos / 86400)
          .toFixed(1);


      return `${dias}d`;
    };


    /* =====================================================
       DADOS
    ===================================================== */

    dados.forEach((item) => {

      const row =
        worksheet.addRow({

          maquina_nome:
            item.maquina_nome,

          setor_nome:
            item.setor_nome ?? "-",


          total_os:
            Number(item.total_os),


          os_abertas:
            Number(item.os_abertas),


          os_atribuidas:
            Number(item.os_atribuidas),


          os_em_andamento:
            Number(item.os_em_andamento),


          os_pausadas:
            Number(item.os_pausadas ?? 0),


          os_canceladas:
            Number(item.os_canceladas),


          os_finalizadas:
            Number(item.os_finalizadas),


          mttr:
            formatarTempo(
              item.mttr_segundos !== null
                ? Number(
                  item.mttr_segundos
                )
                : null
            ),


          mtbf:
            formatarTempo(
              item.mtbf_segundos !== null
                ? Number(
                  item.mtbf_segundos
                )
                : null
            ),


          tempo_atendimento:
            formatarTempo(
              item.tempo_atendimento_segundos !== null
                ? Number(
                  item.tempo_atendimento_segundos
                )
                : null
            ),


          corretivas:
            Number(item.corretivas),


          preventivas:
            Number(item.preventivas),


          ultima_os_abertura:
            item.ultima_os_abertura
            ? this.formatarDataHora(item.ultima_os_abertura)
            : null,

          ultima_manutencao:
            item.ultima_manutencao
            ? this.formatarDataHora(item.ultima_manutencao)
            : null,
        });


      row.alignment = {
        vertical: "middle",
      };

    });


    /* =====================================================
       FILTRO
    ===================================================== */

    worksheet.autoFilter = {

      from: "A2",

      to: "P2",

    };


    /* =====================================================
       CONGELAR CABEÇALHO
    ===================================================== */

    worksheet.views = [

      {
        state: "frozen",
        ySplit: 2,
      },

    ];


    return workbook.xlsx.writeBuffer();
  }


  /* =====================================================
     PREVIEW INDICADORES
  ===================================================== */

  async previewIndicadoresMaquinas(
    filtros: FiltrosRelatorioMaquina
  ) {

    return this.repository.indicadoresPorMaquina(
      filtros
    );

  }


  /* =====================================================
     PREVIEW HISTÓRICO
  ===================================================== */

  async previewHistoricoOS(
    filtros: FiltrosRelatorioOS
  ) {

    return this.repository.historicoOrdensServico(
      filtros
    );

  }


  /* =====================================================
     PREVIEW PRODUTIVIDADE POR TÉCNICO
  ===================================================== */

  async previewProdutividadeTecnico(
    filtros: FiltrosRelatorioTecnico
  ) {

    return this.repository.produtividadePorTecnico(
      filtros
    );

  }


  /* =====================================================
     EXPORTAR PRODUTIVIDADE POR TÉCNICO
  ===================================================== */

  async ExportarProdutividadeTecnico(
    filtros: FiltrosRelatorioTecnico
  ): Promise<ExcelJS.Buffer> {

    const dados =
      await this.repository.produtividadePorTecnico(
        filtros
      );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Sistema de Manutenção";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("Produtividade");

    worksheet.mergeCells("A1:F1");
    const titulo = worksheet.getCell("A1");
    titulo.value = "Produtividade por Técnico";
    titulo.font = { bold: true, size: 16 };
    titulo.alignment = { horizontal: "center", vertical: "middle" };
    worksheet.getRow(1).height = 28;

    worksheet.columns = [
      { key: "tecnico_nome", width: 28 },
      { key: "os_em_aberto", width: 16 },
      { key: "os_finalizadas", width: 18 },
      { key: "os_finalizadas_prioritarias", width: 24 },
      { key: "tempo_medio_atendimento", width: 28 },
    ];

    const headerRow = worksheet.getRow(2);
    headerRow.values = [
      "Técnico",
      "OS em Aberto (agora)",
      "OS Finalizadas no Período",
      "Finalizadas de Alta Prioridade",
      "Tempo Médio de Atendimento",
    ];
    headerRow.font = { bold: true };
    headerRow.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    headerRow.height = 42;

    dados.forEach((item) => {
      const row = worksheet.addRow({
        tecnico_nome: item.tecnico_nome,
        os_em_aberto: Number(item.os_em_aberto),
        os_finalizadas: Number(item.os_finalizadas),
        os_finalizadas_prioritarias: Number(item.os_finalizadas_prioritarias),
        tempo_medio_atendimento:
          item.tempo_medio_atendimento_segundos !== null
            ? this.formatarDuracao(Number(item.tempo_medio_atendimento_segundos))
            : "-",
      });

      row.alignment = { vertical: "middle" };
    });

    worksheet.autoFilter = { from: "A2", to: "E2" };
    worksheet.views = [{ state: "frozen", ySplit: 2 }];

    return workbook.xlsx.writeBuffer();
  }


  /* =====================================================
     PREVIEW ALERTAS DE MONITORAMENTO
  ===================================================== */

  async previewAlertasMonitoramento(
    filtros: FiltrosRelatorioAlerta
  ) {

    return this.repository.alertasDeMonitoramento(
      filtros
    );

  }


  /* =====================================================
     EXPORTAR ALERTAS DE MONITORAMENTO
  ===================================================== */

  async ExportarAlertasMonitoramento(
    filtros: FiltrosRelatorioAlerta
  ): Promise<ExcelJS.Buffer> {

    const { itens: dados } =
      await this.repository.alertasDeMonitoramento(
        filtros
      );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Sistema de Manutenção";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("Alertas");

    worksheet.mergeCells("A1:J1");
    const titulo = worksheet.getCell("A1");
    titulo.value = "Alertas de Monitoramento";
    titulo.font = { bold: true, size: 16 };
    titulo.alignment = { horizontal: "center", vertical: "middle" };
    worksheet.getRow(1).height = 28;

    worksheet.columns = [
      { key: "maquina_nome", width: 25 },
      { key: "setor_nome", width: 20 },
      { key: "chave", width: 14 },
      { key: "nivel", width: 12 },
      { key: "valor", width: 12 },
      { key: "limite", width: 12 },
      { key: "duracao", width: 18 },
      { key: "status", width: 14 },
      { key: "aberto_em", width: 20 },
      { key: "virou_os", width: 12 },
    ];

    const headerRow = worksheet.getRow(2);
    headerRow.values = [
      "Máquina",
      "Setor",
      "Métrica",
      "Nível",
      "Valor",
      "Limite",
      "Duração",
      "Status",
      "Aberto em",
      "Virou O.S.?",
    ];
    headerRow.font = { bold: true };
    headerRow.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    headerRow.height = 32;

    const ROTULO_CHAVE: Record<string, string> = {
      temperatura: "Temperatura",
      vibracao: "Vibração",
      sinal: "Sem sinal",
    };

    const ROTULO_NIVEL: Record<string, string> = {
      atencao: "Atenção",
      critico: "Crítico",
      sem_sinal: "Sem sinal",
    };

    dados.forEach((item) => {
      const row = worksheet.addRow({
        maquina_nome: item.maquina_nome,
        setor_nome: item.setor_nome ?? "-",
        chave: ROTULO_CHAVE[item.chave] ?? item.chave,
        nivel: ROTULO_NIVEL[item.nivel] ?? item.nivel,
        valor: item.valor !== null ? Number(item.valor) : "-",
        limite: item.limite !== null ? Number(item.limite) : "-",
        duracao: this.formatarDuracao(Number(item.duracao_segundos)),
        status: item.status,
        aberto_em: this.formatarDataHora(item.aberto_em),
        virou_os: item.ordem_servico_id ? "Sim" : "Não",
      });

      row.alignment = { vertical: "middle" };
    });

    worksheet.autoFilter = { from: "A2", to: "J2" };
    worksheet.views = [{ state: "frozen", ySplit: 2 }];

    return workbook.xlsx.writeBuffer();
  }

  // "45s", "12min", "1h 05min", "2d 3h" (mesmo formato das telas)
  private formatarDuracao(segundos: number): string {
    const s = Math.max(0, Math.floor(Number(segundos)));

    if (s < 60) return `${s}s`;

    const minutos = Math.floor(s / 60);
    if (minutos < 60) return `${minutos}min`;

    const horas = Math.floor(minutos / 60);
    if (horas < 24) return `${horas}h ${String(minutos % 60).padStart(2, "0")}min`;

    return `${Math.floor(horas / 24)}d ${horas % 24}h`;
  }

  private formatarDataHora(
    data: Date | string | null | undefined
  ): string {

    if (!data) {
      return "-";
    }

    return new Intl.DateTimeFormat(
      "pt-BR",
      {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }
    ).format(new Date(data));

  }


  /* =====================================================
     INSPEÇÕES DE SEGURANÇA
  ===================================================== */

  // uma palavra só, objetiva, pra gestor/diretor/técnico bater o olho e
  // entender a situação sem abrir cada O.S. uma por uma
  private calcularSituacao(item: {
    total_reprovados: number;
    os_pendentes: number;
    os_finalizadas: number;
    os_canceladas: number;
  }): "ok" | "pendente" | "resolvida" | "cancelada" | "sem_os" {
    if (Number(item.total_reprovados) === 0) return "ok";
    if (Number(item.os_pendentes) > 0) return "pendente";
    if (Number(item.os_finalizadas) > 0) return "resolvida";
    if (Number(item.os_canceladas) > 0) return "cancelada";
    return "sem_os";
  }

  async previewInspecoes(filtros: FiltrosRelatorioInspecao) {
    const { itens, totalItens } = await this.repository.inspecoesRealizadas(filtros);
    return {
      itens: itens.map((item) => ({ ...item, situacao: this.calcularSituacao(item) })),
      totalItens,
    };
  }

  async ExportarInspecoes(filtros: FiltrosRelatorioInspecao): Promise<ExcelJS.Buffer> {
    const { itens } = await this.repository.inspecoesRealizadas(filtros);
    const dados = itens.map((item) => ({
      ...item,
      situacao: this.calcularSituacao(item),
    }));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Sistema de Manutenção";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("Inspeções");

    worksheet.mergeCells("A1:K1");
    const titulo = worksheet.getCell("A1");
    titulo.value = "Inspeções de Segurança";
    titulo.font = { bold: true, size: 16 };
    titulo.alignment = { horizontal: "center", vertical: "middle" };
    worksheet.getRow(1).height = 28;

    worksheet.columns = [
      { key: "maquina_nome", width: 25 },
      { key: "setor_nome", width: 18 },
      { key: "modelo_nome", width: 20 },
      { key: "tecnico_nome", width: 20 },
      { key: "criado_em", width: 18 },
      { key: "total_itens", width: 10 },
      { key: "total_ok", width: 10 },
      { key: "total_reprovados", width: 12 },
      { key: "total_na", width: 10 },
      { key: "situacao", width: 14 },
      { key: "itens_reprovados", width: 60 },
    ];

    const headerRow = worksheet.getRow(2);
    headerRow.values = [
      "Máquina",
      "Setor",
      "Modelo (checklist)",
      "Técnico",
      "Data",
      "Itens",
      "OK",
      "Reprovados",
      "N/A",
      "Situação",
      "Itens reprovados",
    ];
    headerRow.font = { bold: true };
    headerRow.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    headerRow.height = 32;

    const ROTULO_SITUACAO: Record<string, string> = {
      ok: "OK",
      pendente: "Pendente",
      resolvida: "Resolvida",
      cancelada: "Cancelada",
      sem_os: "Sem O.S.",
    };

    // cor por situação — a mesma lógica do badge na tela (pendente salta
    // aos olhos, resolvida tranquiliza, sem_os ainda precisa de alguém agir)
    const COR_SITUACAO: Record<string, string> = {
      ok: "FF15803D",
      pendente: "FFB91C1C",
      resolvida: "FF15803D",
      cancelada: "FF64748B",
      sem_os: "FFB45309",
    };

    dados.forEach((item) => {
      const row = worksheet.addRow({
        maquina_nome: item.maquina_nome,
        setor_nome: item.setor_nome ?? "-",
        modelo_nome: item.modelo_nome,
        tecnico_nome: item.tecnico_nome ?? "-",
        criado_em: this.formatarDataHora(item.criado_em),
        total_itens: Number(item.total_itens),
        total_ok: Number(item.total_ok),
        total_reprovados: Number(item.total_reprovados),
        total_na: Number(item.total_na),
        situacao: ROTULO_SITUACAO[item.situacao] ?? item.situacao,
        itens_reprovados: item.itens_reprovados ?? "-",
      });

      row.alignment = { vertical: "middle", wrapText: true };

      const celulaSituacao = row.getCell("situacao");
      celulaSituacao.font = { bold: true, color: { argb: COR_SITUACAO[item.situacao] ?? "FF334155" } };

      // destaque visual pra quem for imprimir/revisar o relatório: reprovado > 0 salta aos olhos
      if (Number(item.total_reprovados) > 0) {
        const celulaReprovados = row.getCell("total_reprovados");
        celulaReprovados.font = { bold: true, color: { argb: "FFB91C1C" } };
      }
    });

    worksheet.autoFilter = { from: "A2", to: "K2" };
    worksheet.views = [{ state: "frozen", ySplit: 2 }];

    return workbook.xlsx.writeBuffer();
  }

  /* =====================================================
     RASTREABILIDADE DE ESTOQUE DE EPI
  ===================================================== */

  async previewEstoqueEpi(filtros: FiltrosRelatorioEstoqueEpi) {
    return this.repository.estoqueEpi(filtros);
  }

  async ExportarEstoqueEpi(filtros: FiltrosRelatorioEstoqueEpi): Promise<ExcelJS.Buffer> {
    const bruto = await this.repository.estoqueEpi(filtros);
    // a consulta vem ordenada só por data (mais recente primeiro) — aqui
    // reagrupa por tipo de EPI (mantendo a ordem relativa de cada grupo)
    // antes de exportar, senão eventos de tipos diferentes ficam
    // intercalados na planilha e o "saldo depois" parece pular sem sentido
    // de uma linha pra outra, mesmo com o autofiltro disponível
    const ordem: number[] = [];
    const porTipo = new Map<number, typeof bruto>();
    for (const item of bruto) {
      if (!porTipo.has(item.tipo_id)) {
        porTipo.set(item.tipo_id, []);
        ordem.push(item.tipo_id);
      }
      porTipo.get(item.tipo_id)!.push(item);
    }
    const dados = ordem.flatMap((tipoId) => porTipo.get(tipoId)!);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Sistema de Manutenção";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("Estoque de EPI");

    worksheet.mergeCells("A1:G1");
    const titulo = worksheet.getCell("A1");
    titulo.value = "Rastreabilidade de Estoque de EPI";
    titulo.font = { bold: true, size: 16 };
    titulo.alignment = { horizontal: "center", vertical: "middle" };
    worksheet.getRow(1).height = 28;

    worksheet.mergeCells("A2:G2");
    const legenda = worksheet.getCell("A2");
    legenda.value =
      "Entrada = unidades que chegaram  ·  Saída = unidades que saíram (uso, perda, descarte)  ·  Troca de CA = troca de certificado, não muda a quantidade  ·  Saldo depois = quanto ficou em estoque após aquele evento";
    legenda.font = { italic: true, size: 9, color: { argb: "FF64748B" } };
    legenda.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    worksheet.getRow(2).height = 26;

    worksheet.columns = [
      { key: "data", width: 18 },
      { key: "tipo_nome", width: 25 },
      { key: "evento", width: 14 },
      { key: "quantidade", width: 12 },
      { key: "saldo_apos", width: 14 },
      { key: "detalhe", width: 50 },
      { key: "responsavel_nome", width: 20 },
    ];

    const headerRow = worksheet.getRow(3);
    headerRow.values = ["Data", "Tipo de EPI", "Evento", "Quantidade", "Saldo depois", "O que aconteceu", "Responsável"];
    headerRow.font = { bold: true };
    headerRow.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    headerRow.height = 24;

    const ROTULO_EVENTO: Record<string, string> = { entrada: "Entrada", saida: "Saída", troca_ca: "Troca de CA" };
    const COR_EVENTO: Record<string, string> = { entrada: "FF15803D", saida: "FFB91C1C", troca_ca: "FF1D4ED8" };

    dados.forEach((item) => {
      const row = worksheet.addRow({
        data: this.formatarDataHora(item.data),
        tipo_nome: item.tipo_nome,
        evento: ROTULO_EVENTO[item.evento] ?? item.evento,
        quantidade: item.quantidade ?? "-",
        saldo_apos: item.saldo_apos ?? "-",
        detalhe: item.detalhe ?? "-",
        responsavel_nome: item.responsavel_nome ?? "-",
      });
      row.alignment = { vertical: "middle", wrapText: true };
      row.getCell("evento").font = { bold: true, color: { argb: COR_EVENTO[item.evento] ?? "FF334155" } };
    });

    worksheet.autoFilter = { from: "A3", to: "G3" };
    worksheet.views = [{ state: "frozen", ySplit: 3 }];

    return workbook.xlsx.writeBuffer();
  }

}