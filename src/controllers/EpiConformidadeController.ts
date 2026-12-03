import { Request, Response } from "express";
import { EpiConformidadeService } from "../services/EpiConformidadeService";

export class EpiConformidadeController {

    private service = new EpiConformidadeService();

    // GET /epi/conformidade?colaboradorId=123 (opcional, filtra só um colaborador)
    listar = async (req: Request, res: Response) => {
        try {
            const colaboradorId = typeof req.query.colaboradorId === "string" ? Number(req.query.colaboradorId) : null;
            return res.json(await this.service.listar(req.empresaId!, colaboradorId));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao calcular conformidade" });
        }
    };
}
