import { Request, Response } from "express";
import { EpiGrupoService } from "../services/EpiGrupoService";

export class EpiGrupoController {

    private service = new EpiGrupoService();

    listar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listar(req.empresaId!));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao listar grupos" });
        }
    };

    buscarPorId = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.buscarPorId(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar grupo" });
        }
    };

    criar = async (req: Request, res: Response) => {
        try {
            const grupo = await this.service.criar(req.body, req.empresaId!);
            return res.status(201).json(grupo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao cadastrar grupo" });
        }
    };

    atualizar = async (req: Request, res: Response) => {
        try {
            const grupo = await this.service.atualizar(Number(req.params.id), req.body, req.empresaId!);
            return res.json(grupo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar grupo" });
        }
    };

    alternarStatus = async (req: Request, res: Response) => {
        try {
            const ativo = Boolean(req.body?.ativo);
            const grupo = await this.service.alternarStatus(Number(req.params.id), ativo, req.empresaId!);
            return res.json(grupo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar status do grupo" });
        }
    };
}
