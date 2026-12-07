import { Request, Response } from "express";
import { EpiTipoService } from "../services/EpiTipoService";

export class EpiTipoController {

    private service = new EpiTipoService();

    listar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listar(req.empresaId!));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao listar tipos de EPI" });
        }
    };

    buscarPorId = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.buscarPorId(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar tipo de EPI" });
        }
    };

    criar = async (req: Request, res: Response) => {
        try {
            const tipo = await this.service.criar(req.body, req.empresaId!);
            return res.status(201).json(tipo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao cadastrar tipo de EPI" });
        }
    };

    atualizar = async (req: Request, res: Response) => {
        try {
            const tipo = await this.service.atualizar(Number(req.params.id), req.body, req.empresaId!);
            return res.json(tipo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar tipo de EPI" });
        }
    };

    alternarStatus = async (req: Request, res: Response) => {
        try {
            const ativo = Boolean(req.body?.ativo);
            const tipo = await this.service.alternarStatus(Number(req.params.id), ativo, req.empresaId!);
            return res.json(tipo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar status do tipo de EPI" });
        }
    };

    // PATCH /epi/tipos/:id/estoque   body: { tipo_movimento, quantidade, motivo?, novo_ca?, nova_validade_ca? }
    movimentarEstoque = async (req: Request, res: Response) => {
        try {
            const { tipo_movimento, quantidade, motivo, novo_ca, nova_validade_ca, encerrar_lote_anterior, motivo_encerramento } = req.body;
            const tipo = await this.service.movimentarEstoque(
                Number(req.params.id),
                tipo_movimento,
                quantidade,
                motivo,
                req.user!.id,
                req.empresaId!,
                novo_ca,
                nova_validade_ca,
                encerrar_lote_anterior,
                motivo_encerramento
            );
            return res.json(tipo);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao movimentar estoque" });
        }
    };

    listarMovimentosEstoque = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listarMovimentos(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao listar movimentos de estoque" });
        }
    };

    listarCaHistorico = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listarCaHistorico(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao listar histórico de CA" });
        }
    };
}
