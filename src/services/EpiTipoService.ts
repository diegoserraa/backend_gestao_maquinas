import { EpiTipoRepository } from "../repositories/EpiTipoRepository";
import { IEpiTipo } from "../interfaces/Iepi";
import { naoEncontrado } from "../utils/erros";

export class EpiTipoService {

    private repo = new EpiTipoRepository();

    listar(empresaId: string) {
        return this.repo.listar(empresaId);
    }

    async buscarPorId(id: number, empresaId: string): Promise<IEpiTipo> {
        const tipo = await this.repo.buscarPorId(id, empresaId);
        if (!tipo) throw naoEncontrado("Tipo de EPI não encontrado");
        return tipo;
    }

    criar(dados: IEpiTipo, empresaId: string) {
        return this.repo.criar(dados, empresaId);
    }

    async atualizar(id: number, dados: IEpiTipo, empresaId: string) {
        const atualizado = await this.repo.atualizar(id, dados, empresaId);
        if (!atualizado) throw naoEncontrado("Tipo de EPI não encontrado");
        return atualizado;
    }

    async alternarStatus(id: number, ativo: boolean, empresaId: string) {
        const atualizado = await this.repo.alternarStatus(id, ativo, empresaId);
        if (!atualizado) throw naoEncontrado("Tipo de EPI não encontrado");
        return atualizado;
    }
}
