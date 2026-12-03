import { Request, Response } from "express";
import { EpiEntregaService } from "../services/EpiEntregaService";

export class EpiEntregaController {

    private service = new EpiEntregaService();

    // GET /epi/entregas?colaborador_id=&tipo_id=&de=&ate=
    listarEntregas = async (req: Request, res: Response) => {
        try {
            const colaboradorId = req.query.colaborador_id ? Number(req.query.colaborador_id) : undefined;
            const tipoId = req.query.tipo_id ? Number(req.query.tipo_id) : undefined;
            const de = req.query.de ? String(req.query.de) : undefined;
            const ate = req.query.ate ? String(req.query.ate) : undefined;
            return res.json(await this.service.listar(req.empresaId!, { colaboradorId, tipoId, de, ate }));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao listar entregas" });
        }
    };

    detalharEntrega = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.detalhar(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar entrega" });
        }
    };

    // GET /epi/entregas/ultima/:colaboradorId — pro chip "repetir última entrega"
    ultimaParaRepetir = async (req: Request, res: Response) => {
        try {
            const r = await this.service.buscarUltimaParaRepetir(Number(req.params.colaboradorId), req.empresaId!);
            return res.json(r);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar última entrega" });
        }
    };

    // POST /epi/entregas   body: INovaEpiEntrega
    criarEntrega = async (req: Request, res: Response) => {
        try {
            const entrega = await this.service.criar(req.body, req.user!.id, req.empresaId!);
            return res.status(201).json(entrega);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao registrar entrega" });
        }
    };

    // POST /epi/entrega-itens/:id/cancelar   body: { motivo }
    cancelarItem = async (req: Request, res: Response) => {
        try {
            const item = await this.service.cancelarItem(Number(req.params.id), req.body.motivo, req.empresaId!);
            return res.json(item);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao cancelar item" });
        }
    };
}
