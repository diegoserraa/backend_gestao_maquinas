import { Router } from "express";
import { exigir } from "../middlewares/permissao";
import { validarBody, protegerParamsNumericos } from "../middlewares/validate";
import {
    inspecaoModeloSchema,
    inspecaoCriarSchema,
    inspecaoAbrirOsSchema,
} from "../schemas/inspecao";
import { InspecaoController } from "../controllers/InspecaoController";
import { InspecaoModeloController } from "../controllers/InspecaoModeloController";

const inspecaoRoutes = Router();
protegerParamsNumericos(inspecaoRoutes);

const c = new InspecaoController();
const mc = new InspecaoModeloController();

const ver = exigir("inspecao.ver");
const configurar = exigir("inspecao.configurar_modelos");

inspecaoRoutes.get("/modelos", ver, mc.listar);
inspecaoRoutes.get("/modelos/:id", ver, mc.buscarPorId);
inspecaoRoutes.post("/modelos", configurar, validarBody(inspecaoModeloSchema), mc.criar);
inspecaoRoutes.put("/modelos/:id", configurar, validarBody(inspecaoModeloSchema), mc.atualizar);
inspecaoRoutes.delete("/modelos/:id", configurar, mc.excluir);

inspecaoRoutes.get("/", ver, c.listarHistorico);
inspecaoRoutes.get("/maquina/:maquinaId/status", exigir("inspecao.realizar"), c.statusParaNovaInspecao);
inspecaoRoutes.get("/:id", ver, c.detalhar);
inspecaoRoutes.post("/", exigir("inspecao.realizar"), validarBody(inspecaoCriarSchema), c.criar);
inspecaoRoutes.post("/respostas/:id/abrir-os", exigir("inspecao.abrir_os"), validarBody(inspecaoAbrirOsSchema), c.abrirOS);

export { inspecaoRoutes };
