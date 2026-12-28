import { Request, Response, Router } from "express";
import { validarBody } from "../middlewares/validate";
import { limitadorDeTrocaDeSenha } from "../middlewares/rateLimitMiddleware";
import { trocarSenhaSchema, dashboardWidgetsSchema } from "../schemas/conta";
import { ContaService } from "../services/ContaService";
import { UsuarioConfiguracaoService } from "../services/UsuarioConfiguracaoService";

/** Conta do próprio usuário logado (qualquer perfil, sem permissão especial). */
const contaRoutes = Router();
const service = new ContaService();
const configuracaoService = new UsuarioConfiguracaoService();

// limite por usuário: quem pegou uma sessão aberta não pode ficar adivinhando a senha atual
contaRoutes.patch("/senha", limitadorDeTrocaDeSenha(), validarBody(trocarSenhaSchema), async (req: Request, res: Response) => {
    const token = await service.trocarSenha(
        { id: req.user!.id, role: req.user!.role, empresaId: req.empresaId! },
        req.body.senha_atual,
        req.body.nova_senha
    );

    // token novo para esta sessão continuar; todos os antigos foram encerrados
    return res.json({ token });
});

// preferência pessoal: quais módulos (dentre os contratados pela empresa) aparecem no dashboard deste usuário
contaRoutes.get("/dashboard-widgets", async (req: Request, res: Response) => {
    const modulos = await configuracaoService.widgetsDoDashboard(req.user!.id, req.empresaId!);
    return res.json({ modulos });
});

contaRoutes.put("/dashboard-widgets", validarBody(dashboardWidgetsSchema), async (req: Request, res: Response) => {
    const modulos = await configuracaoService.definirWidgetsDoDashboard(req.user!.id, req.empresaId!, req.body.modulos);
    return res.json({ modulos });
});

export { contaRoutes };
