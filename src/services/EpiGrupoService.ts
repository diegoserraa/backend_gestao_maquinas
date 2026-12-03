import { EpiGrupoRepository } from "../repositories/EpiGrupoRepository";
import { IEpiGrupo } from "../interfaces/Iepi";
import { invalido, naoEncontrado } from "../utils/erros";

export class EpiGrupoService {

    private repo = new EpiGrupoRepository();

    listar(empresaId: string) {
        return this.repo.listar(empresaId);
    }

    async buscarPorId(id: number, empresaId: string): Promise<IEpiGrupo> {
        const grupo = await this.repo.buscarPorId(id, empresaId);
        if (!grupo) throw naoEncontrado("Grupo não encontrado");
        return grupo;
    }

    async criar(dados: IEpiGrupo, empresaId: string): Promise<IEpiGrupo> {
        await this.validarTipos(dados.tipo_ids ?? [], empresaId);
        return this.repo.criar(dados, empresaId);
    }

    async atualizar(id: number, dados: IEpiGrupo, empresaId: string): Promise<IEpiGrupo> {
        await this.validarTipos(dados.tipo_ids ?? [], empresaId);
        const atualizado = await this.repo.atualizar(id, dados, empresaId);
        if (!atualizado) throw naoEncontrado("Grupo não encontrado");
        return atualizado;
    }

    async alternarStatus(id: number, ativo: boolean, empresaId: string): Promise<IEpiGrupo> {
        const atualizado = await this.repo.alternarStatus(id, ativo, empresaId);
        if (!atualizado) throw naoEncontrado("Grupo não encontrado");
        return atualizado;
    }

    /** Garante que nenhum tipo_id informado é de outra empresa — mesmo
     * espírito da conferência de tipo_id em EpiEntregaService.criar. */
    private async validarTipos(tipoIds: number[], empresaId: string): Promise<void> {
        if (tipoIds.length > 0 && !(await this.repo.todosTiposDaEmpresa(tipoIds, empresaId))) {
            throw invalido("Um ou mais tipos de EPI informados não existem");
        }
    }
}
