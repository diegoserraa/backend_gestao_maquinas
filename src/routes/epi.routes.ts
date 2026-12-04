import { Router } from "express";
import { exigir } from "../middlewares/permissao";
import { validarBody, protegerParamsNumericos } from "../middlewares/validate";
import { upload } from "../middlewares/uploadMiddleware";
import {
    colaboradorSchema,
    colaboradorImportarSchema,
    epiTipoSchema,
    epiEntregaCriarSchema,
    epiItemCancelarSchema,
    epiGrupoSchema,
    epiEstoqueMovimentoSchema,
} from "../schemas/epi";
import { ColaboradorController } from "../controllers/ColaboradorController";
import { EpiTipoController } from "../controllers/EpiTipoController";
import { EpiEntregaController } from "../controllers/EpiEntregaController";
import { EpiGrupoController } from "../controllers/EpiGrupoController";
import { EpiConformidadeController } from "../controllers/EpiConformidadeController";
import { EpiRelatorioController } from "../controllers/EpiRelatorioController";

const epiRoutes = Router();
protegerParamsNumericos(epiRoutes);

const c = new ColaboradorController();
const t = new EpiTipoController();
const e = new EpiEntregaController();
const g = new EpiGrupoController();
const cf = new EpiConformidadeController();
const rel = new EpiRelatorioController();

const ver = exigir("epi.ver");
const gerenciar = exigir("epi.gerenciar_cadastro");

epiRoutes.get("/colaboradores", ver, c.listar);
epiRoutes.get("/colaboradores/:id", ver, c.buscarPorId);
epiRoutes.post("/colaboradores", gerenciar, validarBody(colaboradorSchema), c.criar);
epiRoutes.post("/colaboradores/importar", gerenciar, validarBody(colaboradorImportarSchema), c.importarLote);
epiRoutes.put("/colaboradores/:id", gerenciar, validarBody(colaboradorSchema), c.atualizar);
epiRoutes.patch("/colaboradores/:id/status", gerenciar, c.alternarStatus);
epiRoutes.patch("/colaboradores/:id/foto", gerenciar, upload.single("foto"), c.atualizarFoto);

epiRoutes.get("/tipos", ver, t.listar);
epiRoutes.get("/tipos/:id", ver, t.buscarPorId);
epiRoutes.post("/tipos", gerenciar, validarBody(epiTipoSchema), t.criar);
epiRoutes.put("/tipos/:id", gerenciar, validarBody(epiTipoSchema), t.atualizar);
epiRoutes.patch("/tipos/:id/status", gerenciar, t.alternarStatus);
epiRoutes.patch("/tipos/:id/estoque", gerenciar, validarBody(epiEstoqueMovimentoSchema), t.movimentarEstoque);
epiRoutes.get("/tipos/:id/movimentos", ver, t.listarMovimentosEstoque);
epiRoutes.get("/tipos/:id/ca-historico", ver, t.listarCaHistorico);

epiRoutes.get("/entregas", ver, e.listarEntregas);
epiRoutes.get("/entregas/ultima/:colaboradorId", ver, e.ultimaParaRepetir);
epiRoutes.get("/entregas/:id", ver, e.detalharEntrega);
epiRoutes.post("/entregas", exigir("epi.registrar_entrega"), validarBody(epiEntregaCriarSchema), e.criarEntrega);
epiRoutes.post("/entrega-itens/:id/cancelar", exigir("epi.cancelar_entrega"), validarBody(epiItemCancelarSchema), e.cancelarItem);
// de propósito: não existe PUT/DELETE em /entregas nem em /entrega-itens (imutabilidade por ausência de rota)

// GHE (Grupo Homogêneo de Exposição)
epiRoutes.get("/grupos", ver, g.listar);
epiRoutes.get("/grupos/:id", ver, g.buscarPorId);
epiRoutes.post("/grupos", gerenciar, validarBody(epiGrupoSchema), g.criar);
epiRoutes.put("/grupos/:id", gerenciar, validarBody(epiGrupoSchema), g.atualizar);
epiRoutes.patch("/grupos/:id/status", gerenciar, g.alternarStatus);

// relatório de conformidade: o que o grupo exige × o que o colaborador tem em mãos
epiRoutes.get("/conformidade", ver, cf.listar);

// relatório de alto nível (dashboard) — mesma permissão básica do módulo
// (não "relatorios.ver": o EPI é vendável/usável sozinho, não pode depender
// de uma permissão de outro módulo pra mostrar seu próprio resumo)
epiRoutes.get("/relatorio", ver, rel.gerar);

export { epiRoutes };
