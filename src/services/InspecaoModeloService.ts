import { InspecaoModeloRepository } from "../repositories/InspecaoModeloRepository";
import { IInspecaoModelo } from "../interfaces/Iinspecao";
import { naoEncontrado } from "../utils/erros";

export class InspecaoModeloService {

    private repo = new InspecaoModeloRepository();

    listar(empresaId: string) {
        return this.repo.listar(empresaId);
    }

    async buscarPorId(id: number, empresaId: string): Promise<IInspecaoModelo> {
        const modelo = await this.repo.buscarPorId(id, empresaId);
        if (!modelo) throw naoEncontrado("Modelo de checklist não encontrado");
        return modelo;
    }

    criar(dados: IInspecaoModelo, empresaId: string) {
        return this.repo.criar(dados, empresaId);
    }

    async atualizar(id: number, dados: IInspecaoModelo, empresaId: string) {
        const atualizado = await this.repo.atualizar(id, dados, empresaId);
        if (!atualizado) throw naoEncontrado("Modelo de checklist não encontrado");
        return atualizado;
    }

    async excluir(id: number, empresaId: string) {
        await this.buscarPorId(id, empresaId); // garante que é da empresa antes de apagar
        await this.repo.excluir(id, empresaId);
    }
}
