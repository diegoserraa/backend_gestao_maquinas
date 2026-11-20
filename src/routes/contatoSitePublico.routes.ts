import { Router } from "express";
import { contatoSiteLimiter } from "../middlewares/rateLimitMiddleware";
import { validarBody } from "../middlewares/validate";
import { contatoSiteSchema } from "../schemas/contatoSite";
import { ContatoSiteController } from "../controllers/ContatoSiteController";

/**
 * Rota PÚBLICA (sem token) — formulário de contato do site institucional
 * (zdmsolutions.com.br), fora do painel do sistema. Por isso fica fora do
 * authMiddleware (montada direto em app.ts, igual dispositivo.routes.ts).
 */
const contatoSitePublicoRoutes = Router();
const controller = new ContatoSiteController();

contatoSitePublicoRoutes.post("/", contatoSiteLimiter, validarBody(contatoSiteSchema), controller.criar);

export { contatoSitePublicoRoutes };
