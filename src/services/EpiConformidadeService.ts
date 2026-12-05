import { EpiConformidadeRepository } from "../repositories/EpiConformidadeRepository";
import { IConformidadeColaborador } from "../interfaces/Iepi";

export class EpiConformidadeService {

    private repo = new EpiConformidadeRepository();

    /**
     * Agrupa as linhas (colaborador × tipo) num registro por colaborador,
     * com a lista de itens exigidos e se está tudo "ok" ou tem pendência.
     */
    async listar(empresaId: string, colaboradorId: number | null = null): Promise<IConformidadeColaborador[]> {
        const linhas = await this.repo.buscar(empresaId, colaboradorId);

        const porColaborador = new Map<number, IConformidadeColaborador>();
        for (const linha of linhas) {
            let registro = porColaborador.get(linha.colaborador_id);
            if (!registro) {
                registro = {
                    colaborador_id: linha.colaborador_id,
                    colaborador_nome: linha.colaborador_nome,
                    matricula: linha.matricula,
                    foto_url: linha.foto_url,
                    grupo_id: linha.grupo_id,
                    grupo_nome: linha.grupo_nome,
                    itens: [],
                    completo: true,
                };
                porColaborador.set(linha.colaborador_id, registro);
            }
            registro.itens.push({ tipo_id: linha.tipo_id, tipo_nome: linha.tipo_nome, status: linha.status });
            if (linha.status !== "ok") registro.completo = false;
        }

        return [...porColaborador.values()];
    }
}
