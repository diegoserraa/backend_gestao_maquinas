import { Request, Response } from "express";
import { EpiRelatorioService } from "../services/EpiRelatorioService";

export class EpiRelatorioController {

    private service = new EpiRelatorioService();

    gerar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.gerar(req.empresaId!));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao gerar relatório" });
        }
    };
}
