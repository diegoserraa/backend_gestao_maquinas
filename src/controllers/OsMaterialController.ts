import { Request, Response } from "express";
import { OsMaterialService } from "../services/OsMaterialService";
import { ErroHttp } from "../utils/erros";

export class OsMaterialController {

    private service = new OsMaterialService();

    private tratarErro(e: any, res: Response, mensagemPadrao: string) {
        const status = e instanceof ErroHttp ? e.status : (e.status ?? 500);
        return res.status(status).json({ message: e.message || mensagemPadrao });
    }

    relatorio = async (req: Request, res: Response) => {
        try {
            const { dataInicio, dataFim, setorId, maquinaId } = req.query;
            const dados = await this.service.relatorio(
                req.empresaId!,
                dataInicio as string,
                dataFim as string,
                setorId as string,
                maquinaId as string
            );
            return res.json(dados);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao gerar relatório de materiais");
        }
    };

    exportar = async (req: Request, res: Response) => {
        try {
            const { dataInicio, dataFim, setorId, maquinaId } = req.query;
            const arquivo = await this.service.exportar(
                req.empresaId!,
                dataInicio as string,
                dataFim as string,
                setorId as string,
                maquinaId as string
            );

            res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            res.setHeader("Content-Disposition", 'attachment; filename="materiais-utilizados.xlsx"');
            return res.send(arquivo);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao exportar relatório de materiais");
        }
    };

    relatorioPorMaquina = async (req: Request, res: Response) => {
        try {
            const { dataInicio, dataFim } = req.query;
            const dados = await this.service.relatorioPorMaquina(
                Number(req.params.maquinaId),
                req.empresaId!,
                dataInicio as string,
                dataFim as string
            );
            return res.json(dados);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao gerar resumo de materiais da máquina");
        }
    };

    listar = async (req: Request, res: Response) => {
        try {
            const itens = await this.service.listar(Number(req.params.id), req.empresaId!);
            return res.json(itens);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao listar materiais");
        }
    };

    extrairRecibo = async (req: Request, res: Response) => {
        try {
            if (!req.file) {
                return res.status(400).json({ message: "Envie a foto do recibo" });
            }
            const rascunho = await this.service.extrairDeRecibo(Number(req.params.id), req.empresaId!, req.file);
            return res.json(rascunho);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao ler o recibo");
        }
    };

    confirmar = async (req: Request, res: Response) => {
        try {
            const { itens, origem } = req.body;
            const itensComOrigem = itens.map((item: any) => ({ ...item, origem }));
            const resultado = await this.service.confirmarItens(Number(req.params.id), req.empresaId!, itensComOrigem, req.user!.id);
            return res.status(201).json(resultado);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao salvar materiais");
        }
    };

    excluir = async (req: Request, res: Response) => {
        try {
            const resultado = await this.service.excluir(Number(req.params.materialId), Number(req.params.id), req.empresaId!);
            return res.json(resultado);
        } catch (e: any) {
            return this.tratarErro(e, res, "Erro ao excluir material");
        }
    };
}
