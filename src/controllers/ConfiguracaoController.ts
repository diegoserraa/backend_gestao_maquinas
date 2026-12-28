import { Request, Response } from "express";
import { ConfiguracaoService } from "../services/ConfiguracaoService";

export class ConfiguracaoController {

    private service = new ConfiguracaoService();

    listar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listar(req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 500).json({ message: e.message || "Erro ao listar configurações" });
        }
    };

    regrasOrdemServico = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.regrasOrdemServico(req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 500).json({ message: e.message || "Erro ao buscar regras da O.S." });
        }
    };

    definir = async (req: Request, res: Response) => {
        try {
            const chave = String(req.params.chave);
            const { valor } = req.body;
            await this.service.definir(req.empresaId!, chave, valor, req.user!.id);
            return res.status(204).send();
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao salvar configuração" });
        }
    };
}
