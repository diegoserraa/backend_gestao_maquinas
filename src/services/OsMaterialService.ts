import { OsMaterialRepository } from "../repositories/OsMaterialRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { ReciboIAService } from "./ReciboIAService";
import { IOsMaterialNovo, IRascunhoRecibo } from "../interfaces/IosMaterial";
import { naoEncontrado } from "../utils/erros";

export class OsMaterialService {

    private repo = new OsMaterialRepository();
    private osRepo = new OrdemServicoRepository();
    private ia = new ReciboIAService();

    private async confirmarOsExiste(ordemServicoId: number, empresaId: string) {
        const os = await this.osRepo.buscarPorId(ordemServicoId, empresaId);
        if (!os) throw naoEncontrado("Ordem de serviço não encontrada");
        return os;
    }

    async listar(ordemServicoId: number, empresaId: string) {
        await this.confirmarOsExiste(ordemServicoId, empresaId);
        return this.repo.listarPorOS(ordemServicoId, empresaId);
    }

    /** Só lê a foto e devolve o rascunho — nada é gravado até o técnico
     * confirmar via confirmarItens(). */
    async extrairDeRecibo(ordemServicoId: number, empresaId: string, foto: Express.Multer.File): Promise<IRascunhoRecibo> {
        await this.confirmarOsExiste(ordemServicoId, empresaId);
        return this.ia.extrairDeFoto(foto.buffer, foto.mimetype);
    }

    /** Grava os itens (confirmados/corrigidos pelo técnico) e recalcula o
     * valor_gasto da O.S. como a soma de todos os materiais registrados —
     * idempotente (recalcula do zero cada vez), não soma em cima do que já
     * tinha, pra nunca contar em dobro se o endpoint for chamado de novo. */
    async confirmarItens(
        ordemServicoId: number,
        empresaId: string,
        itens: IOsMaterialNovo[],
        usuarioId: number
    ) {
        await this.confirmarOsExiste(ordemServicoId, empresaId);

        await this.repo.criarEmLote(ordemServicoId, itens, empresaId, usuarioId);

        const todos = await this.repo.listarPorOS(ordemServicoId, empresaId);
        const somaTotal = Number(todos.reduce((acc, item) => acc + Number(item.valor_total), 0).toFixed(2));

        await this.osRepo.patch(ordemServicoId, { valor_gasto: somaTotal }, empresaId);

        return { itens: todos, valor_gasto_atualizado: somaTotal };
    }

    async excluir(id: number, ordemServicoId: number, empresaId: string) {
        await this.confirmarOsExiste(ordemServicoId, empresaId);
        const removeu = await this.repo.excluir(id, ordemServicoId, empresaId);
        if (!removeu) throw naoEncontrado("Material não encontrado");

        const restantes = await this.repo.listarPorOS(ordemServicoId, empresaId);
        const somaTotal = Number(restantes.reduce((acc, item) => acc + Number(item.valor_total), 0).toFixed(2));
        await this.osRepo.patch(ordemServicoId, { valor_gasto: somaTotal }, empresaId);

        return { valor_gasto_atualizado: somaTotal };
    }
}
