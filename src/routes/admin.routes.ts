import { NextFunction, Request, Response, Router } from "express";
import { exigirAdmin } from "../middlewares/permissao";
import { validarBody } from "../middlewares/validate";
import { empresaCriarSchema, empresaEditarSchema, empresaSituacaoSchema } from "../schemas/admin";
import { limitadorDeCriacaoAdmin } from "../middlewares/rateLimitMiddleware";
import { EmpresaAdminController } from "../controllers/EmpresaAdminController";
import { ContatoSiteController } from "../controllers/ContatoSiteController";

/**
 * Painel do dono do sistema (administrador). O servidor confere o perfil em TODAS as rotas daqui:
 * gestor, técnico e operador nunca chegam nelas, nem com todas as permissões.
 */
const adminRoutes = Router();
const controller = new EmpresaAdminController();
const contatoSiteController = new ContatoSiteController();

adminRoutes.use(exigirAdmin);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// o id de empresa é um UUID: qualquer outra coisa nem chega ao banco
adminRoutes.param("id", (_req: Request, res: Response, next: NextFunction, valor: string) =>
    UUID.test(valor) ? next() : res.status(404).json({ error: "Empresa não encontrada" })
);

// contatos_site usa id numérico (SERIAL) — nome de param diferente de ":id"
// de propósito, pra não cair no validador de UUID acima
adminRoutes.param("contatoId", (_req: Request, res: Response, next: NextFunction, valor: string) =>
    /^[0-9]{1,10}$/.test(valor) ? next() : res.status(400).json({ message: "contatoId inválido" })
);

adminRoutes.get("/empresas", controller.listar);
adminRoutes.get("/empresas/:id", controller.detalhar);
// criar empresa: limite por administrador (um token vazado não cadastra empresas em massa)
adminRoutes.post("/empresas", limitadorDeCriacaoAdmin(), validarBody(empresaCriarSchema), controller.criar);
adminRoutes.patch("/empresas/:id", validarBody(empresaEditarSchema), controller.atualizar);
adminRoutes.patch("/empresas/:id/situacao", validarBody(empresaSituacaoSchema), controller.definirSituacao);

// Contatos recebidos pelo formulário do site institucional (zdmsolutions.com.br)
adminRoutes.get("/contatos-site", contatoSiteController.listar);
adminRoutes.patch("/contatos-site/:contatoId/lido", contatoSiteController.marcarComoLido);

export { adminRoutes };
