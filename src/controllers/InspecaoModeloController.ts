import { Request, Response } from "express";
import { InspecaoModeloService } from "../services/InspecaoModeloService";

export class InspecaoModeloController {

    private service = new InspecaoModeloService();

    listar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listar(req.empresaId!));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao listar modelos" });
        }
    };

    buscarPorId = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.buscarPorId(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar modelo" });
        }
    };

    criar = async (req: Request, res: Response) => {
        try {
            const modelo = await this.service.criar(req.body, req.empresaId!);
            return res.status(201).json(modelo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao criar modelo" });
        }
    };

    atualizar = async (req: Request, res: Response) => {
        try {
            const modelo = await this.service.atualizar(Number(req.params.id), req.body, req.empresaId!);
            return res.json(modelo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar modelo" });
        }
    };

    excluir = async (req: Request, res: Response) => {
        try {
            await this.service.excluir(Number(req.params.id), req.empresaId!);
            return res.sendStatus(204);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao excluir modelo" });
        }
    };
}
