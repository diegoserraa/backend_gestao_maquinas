import { Router } from "express";
import { exigir, exigirModulo } from "../middlewares/permissao";
import { RelatorioController } from "../controllers/RelatorioController";
import { OsMaterialController } from "../controllers/OsMaterialController";

const relatorioRoutes = Router();

const relatorioController = new RelatorioController();
const osMaterialController = new OsMaterialController();

/* =========================
   HISTÓRICO DE OS
========================= */
relatorioRoutes.get("/ordens-servico", exigir("relatorios.exportar"), exigirModulo("os"), relatorioController.ExportarHistoricoOS);
relatorioRoutes.get("/ordens-servico/preview", exigir("relatorios.ver"), exigirModulo("os"), relatorioController.previewHistoricoOS);

/* =========================
   INDICADORES POR MÁQUINA
========================= */
relatorioRoutes.get("/manutencao", exigir("relatorios.exportar"), exigirModulo("os"), relatorioController.ExportarIndicadoresMaquinas);
relatorioRoutes.get("/manutencao/preview", exigir("relatorios.ver"), exigirModulo("os"), relatorioController.previewIndicadoresMaquinas);

/* =========================
   PRODUTIVIDADE POR TÉCNICO
========================= */
relatorioRoutes.get("/tecnicos", exigir("relatorios.exportar"), exigirModulo("os"), relatorioController.ExportarProdutividadeTecnico);
relatorioRoutes.get("/tecnicos/preview", exigir("relatorios.ver"), exigirModulo("os"), relatorioController.previewProdutividadeTecnico);

/* =========================
   ALERTAS DE MONITORAMENTO
========================= */
relatorioRoutes.get("/alertas", exigir("relatorios.exportar"), exigirModulo("monitoramento"), relatorioController.ExportarAlertasMonitoramento);
relatorioRoutes.get("/alertas/preview", exigir("relatorios.ver"), exigirModulo("monitoramento"), relatorioController.previewAlertasMonitoramento);

/* =========================
   INSPEÇÕES DE SEGURANÇA
========================= */
relatorioRoutes.get("/inspecoes", exigir("relatorios.exportar"), exigirModulo("inspecao"), relatorioController.ExportarInspecoes);
relatorioRoutes.get("/inspecoes/preview", exigir("relatorios.ver"), exigirModulo("inspecao"), relatorioController.previewInspecoes);

/* =========================
   RASTREABILIDADE DE ESTOQUE DE EPI
========================= */
relatorioRoutes.get("/epi-estoque", exigir("relatorios.exportar"), exigirModulo("epi"), relatorioController.ExportarEstoqueEpi);
relatorioRoutes.get("/epi-estoque/preview", exigir("relatorios.ver"), exigirModulo("epi"), relatorioController.previewEstoqueEpi);

/* =========================
   MATERIAIS (peças/itens de recibo) — quanto foi gasto, em quê, em qual máquina
========================= */
relatorioRoutes.get("/materiais/preview", exigir("relatorios.ver"), exigirModulo("os"), osMaterialController.relatorio);
relatorioRoutes.get("/materiais/export", exigir("relatorios.exportar"), exigirModulo("os"), osMaterialController.exportar);

export { relatorioRoutes };
