import { Request, Response } from "express";
import { InspecaoService } from "../services/InspecaoService";

export class InspecaoController {

    private service = new InspecaoService();

    // GET /inspecao?maquina_id=&de=&ate=
    listarHistorico = async (req: Request, res: Response) => {
        try {
            const maquinaId = req.query.maquina_id ? Number(req.query.maquina_id) : undefined;
            const de = req.query.de ? String(req.query.de) : undefined;
            const ate = req.query.ate ? String(req.query.ate) : undefined;
            return res.json(await this.service.listar(req.empresaId!, { maquinaId, de, ate }));
        } catch (e: any) {
            return res.status(500).json({ message: e.message || "Erro ao listar inspeções" });
        }
    };

    detalhar = async (req: Request, res: Response) => {
        try {
            return res.json(await this.service.detalhar(Number(req.params.id), req.empresaId!));
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao buscar inspeção" });
        }
    };

    // GET /inspecao/maquina/:maquinaId/status — consultado antes de abrir o
    // formulário de nova inspeção (pendência bloqueia, "já feita esse mês" só avisa)
    statusParaNovaInspecao = async (req: Request, res: Response) => {
        try {
            const r = await this.service.statusParaNovaInspecao(Number(req.params.maquinaId), req.empresaId!);
            return res.json(r);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao consultar status da inspeção" });
        }
    };

    // POST /inspecao   body: INovaInspecao
    criar = async (req: Request, res: Response) => {
        try {
            const inspecao = await this.service.criar(req.body, req.user!.id, req.empresaId!);
            return res.status(201).json(inspecao);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao registrar inspeção" });
        }
    };

    // POST /inspecao/respostas/:id/abrir-os   body: { solicitante_id? }
    abrirOS = async (req: Request, res: Response) => {
        try {
            const r = await this.service.abrirOSDoResposta(
                Number(req.params.id),
                req.empresaId!,
                req.body?.solicitante_id ? Number(req.body.solicitante_id) : undefined
            );
            return res.status(201).json(r);
        } catch (e: any) {
            return res.status(e.status ?? 400).json({ message: e.message || "Erro ao abrir O.S." });
        }
    };
}
