import { Request, Response } from "express";
import { ColaboradorService } from "../services/ColaboradorService";

export class ColaboradorController {

    private service = new ColaboradorService();

    listar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.listar(req.empresaId!));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao listar colaboradores" });
        }
    };

    buscarPorId = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.buscarPorId(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar colaborador" });
        }
    };

    criar = async (req: Request, res: Response) => {
        try {
            const colaborador = await this.service.criar(req.body, req.empresaId!);
            return res.status(201).json(colaborador);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao cadastrar colaborador" });
        }
    };

    atualizar = async (req: Request, res: Response) => {
        try {
            const colaborador = await this.service.atualizar(Number(req.params.id), req.body, req.empresaId!);
            return res.json(colaborador);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar colaborador" });
        }
    };

    alternarStatus = async (req: Request, res: Response) => {
        try {
            const ativo = Boolean(req.body?.ativo);
            const colaborador = await this.service.alternarStatus(Number(req.params.id), ativo, req.empresaId!);
            return res.json(colaborador);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar status do colaborador" });
        }
    };

    importarLote = async (req: Request, res: Response) => {
        try {
            const resultado = await this.service.importarLote(req.body.itens, req.empresaId!);
            return res.json(resultado);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao importar colaboradores" });
        }
    };

    atualizarFoto = async (req: Request, res: Response) => {
        try {
            if (!req.file) return res.status(400).json({ message: "Foto não informada" });
            const colaborador = await this.service.atualizarFoto(Number(req.params.id), req.file, req.empresaId!);
            return res.json(colaborador);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao atualizar foto" });
        }
    };

    // GET /epi/colaboradores/crachas?ids=1,2,3 e/ou ?setor=Produção
    gerarCrachas = async (req: Request, res: Response) => {
        try {
            const bruto = typeof req.query.ids === "string" ? req.query.ids.split(",").map((v) => v.trim()) : undefined;
            const setor = typeof req.query.setor === "string" ? req.query.setor : undefined;

            return res.json(
                await this.service.gerarCrachas(req.empresaId!, {
                    ids: bruto ? [...new Set(bruto.map(Number))] : undefined,
                    setor,
                })
            );
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao gerar crachás" });
        }
    };
}
