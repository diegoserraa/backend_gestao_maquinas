import { Router } from "express";
import { exigir } from "../middlewares/permissao";
import { validarBody, protegerParamsNumericos } from "../middlewares/validate";
import { upload } from "../middlewares/uploadMiddleware";
import { colaboradorSchema, colaboradorImportarSchema, epiTipoSchema, epiEntregaCriarSchema, epiItemCancelarSchema } from "../schemas/epi";
import { ColaboradorController } from "../controllers/ColaboradorController";
import { EpiTipoController } from "../controllers/EpiTipoController";
import { EpiEntregaController } from "../controllers/EpiEntregaController";

const epiRoutes = Router();
protegerParamsNumericos(epiRoutes);

const c = new ColaboradorController();
const t = new EpiTipoController();
const e = new EpiEntregaController();

const ver = exigir("epi.ver");
const gerenciar = exigir("epi.gerenciar_cadastro");

// antes de "/:id": rota fixa não pode cair na de parâmetro
epiRoutes.get("/colaboradores/crachas", gerenciar, c.gerarCrachas);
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

epiRoutes.get("/entregas", ver, e.listarEntregas);
epiRoutes.get("/entregas/ultima/:colaboradorId", ver, e.ultimaParaRepetir);
epiRoutes.get("/entregas/:id", ver, e.detalharEntrega);
epiRoutes.post("/entregas", exigir("epi.registrar_entrega"), validarBody(epiEntregaCriarSchema), e.criarEntrega);
epiRoutes.post("/entrega-itens/:id/cancelar", exigir("epi.cancelar_entrega"), validarBody(epiItemCancelarSchema), e.cancelarItem);
// de propósito: não existe PUT/DELETE em /entregas nem em /entrega-itens (imutabilidade por ausência de rota)

export { epiRoutes };
