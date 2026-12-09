import { Router } from "express";
import { exigir } from "../middlewares/permissao";
import { validarBody } from "../middlewares/validate";
import { configuracaoValorSchema } from "../schemas/configuracao";
import { ConfiguracaoController } from "../controllers/ConfiguracaoController";

const configuracaoRoutes = Router();
const c = new ConfiguracaoController();

configuracaoRoutes.get("/", exigir("configuracoes.ver"), c.listar);
configuracaoRoutes.put("/:chave", exigir("configuracoes.editar"), validarBody(configuracaoValorSchema), c.definir);

export { configuracaoRoutes };
