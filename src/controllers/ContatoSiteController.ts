import { Request, Response } from "express";
import { ContatoSiteService } from "../services/ContatoSiteService";

export class ContatoSiteController {

    private service = new ContatoSiteService();

    // POST /contato-site — rota pública (sem token), chamada pelo site institucional
    criar = async (req: Request, res: Response) => {
        try {
            const criado = await this.service.criar(req.body);
            return res.status(201).json({ id: criado.id });
        } catch (error: any) {
            return res.status(400).json({ message: error.message || "Erro ao enviar contato" });
        }
    };

    // GET /admin/contatos-site — só ADMIN
    listar = async (_req: Request, res: Response) => res.json(await this.service.listar());

    // PATCH /admin/contatos-site/:contatoId/lido — só ADMIN
    marcarComoLido = async (req: Request, res: Response) => {
        try {
            const id = Number(req.params.contatoId);
            const lido = req.body?.lido !== false;
            return res.json(await this.service.marcarComoLido(id, lido));
        } catch (error: any) {
            return res.status(error.message === "Contato não encontrado" ? 404 : 400).json({
                message: error.message || "Erro ao atualizar contato",
            });
        }
    };
}
