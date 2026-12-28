import { Router } from "express";
import { exigir } from "../middlewares/permissao";
import { validarBody } from "../middlewares/validate";
import { configuracaoValorSchema } from "../schemas/configuracao";
import { ConfiguracaoController } from "../controllers/ConfiguracaoController";

const configuracaoRoutes = Router();
const c = new ConfiguracaoController();

configuracaoRoutes.get("/", exigir("configuracoes.ver"), c.listar);
// mais aberta de propósito: técnico/operador agem em O.S. mas não têm
// "configuracoes.ver" — expõe só as 2 flags que a tela de ações precisa,
// não o catálogo inteiro de configurações da empresa.
configuracaoRoutes.get("/os-regras", exigir("os.ver"), c.regrasOrdemServico);
configuracaoRoutes.put("/:chave", exigir("configuracoes.editar"), validarBody(configuracaoValorSchema), c.definir);

export { configuracaoRoutes };
