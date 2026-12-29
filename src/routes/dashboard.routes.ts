import { Router } from "express";
import { validarBody, protegerParamsNumericos } from "../middlewares/validate";
import { DashboardController } from "../controllers/DashboardController";
import { OsMaterialController } from "../controllers/OsMaterialController";
import { exigir } from "../middlewares/permissao";

const dashboardRoutes = Router();
protegerParamsNumericos(dashboardRoutes);

const dashboardController = new DashboardController();
const osMaterialController = new OsMaterialController();
// dashboard do gestor = indicadores de toda a empresa; os dashboards pessoais (técnico/operador) são só do próprio usuário
const apenasAdminGestor = exigir("dashboard.ver_gestor");


// =========================
// GESTOR
// =========================

dashboardRoutes.get(
    "/gestor/kpis",
    apenasAdminGestor,
    dashboardController.kpis
);

dashboardRoutes.get(
    "/gestor/evolucao",
    apenasAdminGestor,
    dashboardController.evolucao
);

dashboardRoutes.get(
    "/gestor/tempo-medio-resolucao",
    apenasAdminGestor,
    dashboardController.tempoMedioResolucao
);

dashboardRoutes.get(
    "/gestor/maquinas-paradas",
    apenasAdminGestor,
    dashboardController.maquinasParadas
);

dashboardRoutes.get(
    "/gestor/preventivas-vencidas",
    apenasAdminGestor,
    dashboardController.preventivasVencidas
);

dashboardRoutes.get(
    "/gestor/ranking-tecnicos",
    apenasAdminGestor,
    dashboardController.rankingTecnicos
);

dashboardRoutes.get(
    "/gestor/custos",
    apenasAdminGestor,
    dashboardController.custos
);

// mesmo payload do /relatorios/materiais/preview — o widget do dashboard só
// mostra uma fatia dele (resumo + top categorias), sem precisar duplicar a consulta
dashboardRoutes.get(
    "/gestor/materiais",
    apenasAdminGestor,
    osMaterialController.relatorio
);

dashboardRoutes.get(
    "/gestor/alertas",
    apenasAdminGestor,
    dashboardController.alertas
);

// contagem "parada agora" + soma "horas paradas no período" — não confundir
// com /gestor/maquinas-paradas (esse é ranking por Nº de chamados, outro dado)
dashboardRoutes.get(
    "/gestor/resumo-paradas",
    apenasAdminGestor,
    dashboardController.resumoParadas
);


// =========================
// TECNICO
// =========================

dashboardRoutes.get(
    "/tecnico/:id/resumo",
    dashboardController.resumoTecnico
);


dashboardRoutes.get(
    "/tecnico/:id/os-abertas",
    dashboardController.osAbertasTecnico
);


dashboardRoutes.get(
    "/tecnico/:id/os-andamento",
    dashboardController.osAndamentoTecnico
);


dashboardRoutes.get(
    "/tecnico/:id/os-finalizadas",
    dashboardController.osFinalizadasTecnico
);


// =========================
// OPERADOR
// =========================

dashboardRoutes.get(
    "/operador/:id/resumo",
    dashboardController.resumoOperador
);


dashboardRoutes.get(
    "/operador/:id/minhas-os",
    dashboardController.minhasOsOperador
);


export {
    dashboardRoutes
};