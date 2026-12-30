import { Request, Response } from "express";
import { RelatorioService } from "../services/RelatorioService";

export class RelatorioController {

  private service = new RelatorioService();

  /* =====================================================
     HISTÓRICO DE OS
  ===================================================== */

  ExportarHistoricoOS = async (
    req: Request,
    res: Response
  ) => {

    const {
      dataInicial,
      dataFinal,
      setorId,
      maquinaId,
      status,
      tipoManutencao,
      apenasParada,
    } = req.query;

    const filtros = {

      empresaId: req.empresaId!,

      dataInicial: dataInicial
        ? String(dataInicial)
        : undefined,

      dataFinal: dataFinal
        ? String(dataFinal)
        : undefined,

      setorId:
        setorId !== undefined && setorId !== null
          ? Number(setorId)
          : undefined,

      maquinaId:
        maquinaId !== undefined && maquinaId !== null
          ? Number(maquinaId)
          : undefined,

      status: status
        ? String(status)
        : undefined,

      tipoManutencao: tipoManutencao
        ? String(tipoManutencao)
        : undefined,

      apenasParada: apenasParada === "true",
    };

    const arquivo =
      await this.service.ExportarHistoricoOS(
        filtros
      );

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="historico-ordens-servico.xlsx"'
    );

    return res.send(arquivo);
  };


  /* =====================================================
     INDICADORES POR MÁQUINA
  ===================================================== */

  ExportarIndicadoresMaquinas = async (
    req: Request,
    res: Response
  ) => {

    const {
      dataInicial,
      dataFinal,
      setorId,
      maquinaId,
    } = req.query;

    const filtros = {

      empresaId: req.empresaId!,

      dataInicial: dataInicial
        ? String(dataInicial)
        : undefined,

      dataFinal: dataFinal
        ? String(dataFinal)
        : undefined,

      setorId:
        setorId !== undefined && setorId !== null
          ? Number(setorId)
          : undefined,

      maquinaId:
        maquinaId !== undefined && maquinaId !== null
          ? Number(maquinaId)
          : undefined,
    };

    const arquivo =
      await this.service.ExportarIndicadoresMaquinas(
        filtros
      );

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="indicadores-por-maquina.xlsx"'
    );

    return res.send(arquivo);
  };


  /* =====================================================
     PRODUTIVIDADE POR TÉCNICO
  ===================================================== */

  ExportarProdutividadeTecnico = async (
    req: Request,
    res: Response
  ) => {

    const { dataInicial, dataFinal } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
    };

    const arquivo =
      await this.service.ExportarProdutividadeTecnico(filtros);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="produtividade-por-tecnico.xlsx"'
    );

    return res.send(arquivo);
  };

  previewProdutividadeTecnico = async (
    req: Request,
    res: Response
  ) => {

    const { dataInicial, dataFinal } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
    };

    const dados =
      await this.service.previewProdutividadeTecnico(filtros);

    return res.json(dados);
  };


  /* =====================================================
     ALERTAS DE MONITORAMENTO
  ===================================================== */

  ExportarAlertasMonitoramento = async (
    req: Request,
    res: Response
  ) => {

    const { dataInicial, dataFinal, setorId, maquinaId } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
      setorId: setorId !== undefined && setorId !== null ? Number(setorId) : undefined,
      maquinaId: maquinaId !== undefined && maquinaId !== null ? Number(maquinaId) : undefined,
    };

    const arquivo =
      await this.service.ExportarAlertasMonitoramento(filtros);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="alertas-de-monitoramento.xlsx"'
    );

    return res.send(arquivo);
  };

  previewAlertasMonitoramento = async (
    req: Request,
    res: Response
  ) => {

    const { dataInicial, dataFinal, setorId, maquinaId, pagina, porPagina } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
      setorId: setorId !== undefined && setorId !== null ? Number(setorId) : undefined,
      maquinaId: maquinaId !== undefined && maquinaId !== null ? Number(maquinaId) : undefined,
      pagina: pagina !== undefined ? Number(pagina) : undefined,
      porPagina: porPagina !== undefined ? Number(porPagina) : undefined,
    };

    const dados =
      await this.service.previewAlertasMonitoramento(filtros);

    // compatível com quem ainda não pediu paginação (manda array puro, como
    // sempre mandou); só devolve {itens, totalItens} pra quem efetivamente
    // pediu uma página (porPagina informado)
    return res.json(filtros.porPagina ? dados : dados.itens);
  };


  /* =====================================================
     PREVIEW - HISTÓRICO DE OS
  ===================================================== */

  previewHistoricoOS = async (
    req: Request,
    res: Response
  ) => {

    const {
      dataInicial,
      dataFinal,
      setorId,
      maquinaId,
      status,
      tipoManutencao,
      apenasParada,
      pagina,
      porPagina,
    } = req.query;

    const filtros = {

      empresaId: req.empresaId!,

      dataInicial: dataInicial
        ? String(dataInicial)
        : undefined,

      dataFinal: dataFinal
        ? String(dataFinal)
        : undefined,

      setorId:
        setorId !== undefined && setorId !== null
          ? Number(setorId)
          : undefined,

      maquinaId:
        maquinaId !== undefined && maquinaId !== null
          ? Number(maquinaId)
          : undefined,

      status: status
        ? String(status)
        : undefined,

      tipoManutencao: tipoManutencao
        ? String(tipoManutencao)
        : undefined,

      apenasParada: apenasParada === "true",

      pagina: pagina !== undefined ? Number(pagina) : undefined,

      porPagina: porPagina !== undefined ? Number(porPagina) : undefined,
    };

    const dados =
      await this.service.previewHistoricoOS(
        filtros
      );

    // compatível com quem ainda não pediu paginação (manda array puro, como
    // sempre mandou); só devolve {itens, totalItens} pra quem efetivamente
    // pediu uma página (porPagina informado)
    return res.json(filtros.porPagina ? dados : dados.itens);
  };


  /* =====================================================
     PREVIEW - INDICADORES POR MÁQUINA
  ===================================================== */

  previewIndicadoresMaquinas = async (
    req: Request,
    res: Response
  ) => {

    const {
      dataInicial,
      dataFinal,
      setorId,
      maquinaId,
    } = req.query;

    const filtros = {

      empresaId: req.empresaId!,

      dataInicial: dataInicial
        ? String(dataInicial)
        : undefined,

      dataFinal: dataFinal
        ? String(dataFinal)
        : undefined,

      setorId:
        setorId !== undefined && setorId !== null
          ? Number(setorId)
          : undefined,

      maquinaId:
        maquinaId !== undefined && maquinaId !== null
          ? Number(maquinaId)
          : undefined,
    };

    const dados =
      await this.service.previewIndicadoresMaquinas(
        filtros
      );

    return res.json(dados);
  };


  /* =====================================================
     INSPEÇÕES DE SEGURANÇA
  ===================================================== */

  ExportarInspecoes = async (req: Request, res: Response) => {
    const { dataInicial, dataFinal, setorId, maquinaId } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
      setorId: setorId !== undefined && setorId !== null ? Number(setorId) : undefined,
      maquinaId: maquinaId !== undefined && maquinaId !== null ? Number(maquinaId) : undefined,
    };

    const arquivo = await this.service.ExportarInspecoes(filtros);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="inspecoes-de-seguranca.xlsx"'
    );

    return res.send(arquivo);
  };

  previewInspecoes = async (req: Request, res: Response) => {
    const { dataInicial, dataFinal, setorId, maquinaId, pagina, porPagina } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
      setorId: setorId !== undefined && setorId !== null ? Number(setorId) : undefined,
      maquinaId: maquinaId !== undefined && maquinaId !== null ? Number(maquinaId) : undefined,
      pagina: pagina !== undefined ? Number(pagina) : undefined,
      porPagina: porPagina !== undefined ? Number(porPagina) : undefined,
    };

    const dados = await this.service.previewInspecoes(filtros);

    // compatível com quem ainda não pediu paginação (manda array puro, como
    // sempre mandou); só devolve {itens, totalItens} pra quem efetivamente
    // pediu uma página (porPagina informado)
    return res.json(filtros.porPagina ? dados : dados.itens);
  };

  /* =====================================================
     RASTREABILIDADE DE ESTOQUE DE EPI
  ===================================================== */

  ExportarEstoqueEpi = async (req: Request, res: Response) => {
    const { dataInicial, dataFinal, tipoId } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
      tipoId: tipoId !== undefined && tipoId !== null ? Number(tipoId) : undefined,
    };

    const arquivo = await this.service.ExportarEstoqueEpi(filtros);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="estoque-de-epi.xlsx"');

    return res.send(arquivo);
  };

  previewEstoqueEpi = async (req: Request, res: Response) => {
    const { dataInicial, dataFinal, tipoId } = req.query;

    const filtros = {
      empresaId: req.empresaId!,
      dataInicial: dataInicial ? String(dataInicial) : undefined,
      dataFinal: dataFinal ? String(dataFinal) : undefined,
      tipoId: tipoId !== undefined && tipoId !== null ? Number(tipoId) : undefined,
    };

    const dados = await this.service.previewEstoqueEpi(filtros);

    return res.json(dados);
  };
}