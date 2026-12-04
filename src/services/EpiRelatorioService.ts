import { EpiRelatorioRepository } from "../repositories/EpiRelatorioRepository";
import { EpiConformidadeService } from "./EpiConformidadeService";
import { IEpiRelatorio } from "../interfaces/Iepi";

export class EpiRelatorioService {

    private repo = new EpiRelatorioRepository();
    private conformidadeService = new EpiConformidadeService();

    async gerar(empresaId: string): Promise<IEpiRelatorio> {
        const [
            conformidadePorColaborador,
            vencendoEm30Dias,
            caVencidoOuVencendo,
            colaboradoresSemGrupo,
            entregasPorMesBrutas,
            itensCancelados,
            estoqueBaixo,
        ] = await Promise.all([
            this.conformidadeService.listar(empresaId),
            this.repo.vencendoEm30Dias(empresaId),
            this.repo.caVencidoOuVencendo(empresaId),
            this.repo.colaboradoresSemGrupo(empresaId),
            this.repo.entregasPorMes(empresaId),
            this.repo.itensCancelados(empresaId),
            this.repo.estoqueBaixo(empresaId),
        ]);

        return {
            conformidade: this.montarConformidade(conformidadePorColaborador),
            vencendoEm30Dias,
            caVencidoOuVencendo,
            colaboradoresSemGrupo,
            entregasPorMes: this.preencherUltimosMeses(entregasPorMesBrutas, 6),
            itensCancelados,
            estoqueBaixo,
        };
    }

    private montarConformidade(registros: Awaited<ReturnType<EpiConformidadeService["listar"]>>): IEpiRelatorio["conformidade"] {
        const totalAvaliados = registros.length;
        const completos = registros.filter((r) => r.completo).length;

        const porGrupoMap = new Map<number, { grupo_id: number; grupo_nome: string; total: number; completos: number }>();
        for (const r of registros) {
            let grupo = porGrupoMap.get(r.grupo_id);
            if (!grupo) {
                grupo = { grupo_id: r.grupo_id, grupo_nome: r.grupo_nome, total: 0, completos: 0 };
                porGrupoMap.set(r.grupo_id, grupo);
            }
            grupo.total++;
            if (r.completo) grupo.completos++;
        }

        return {
            totalAvaliados,
            completos,
            percentual: totalAvaliados > 0 ? Math.round((completos / totalAvaliados) * 100) : 100,
            porGrupo: [...porGrupoMap.values()]
                .map((g) => ({ ...g, percentual: g.total > 0 ? Math.round((g.completos / g.total) * 100) : 100 }))
                .sort((a, b) => a.grupo_nome.localeCompare(b.grupo_nome)),
        };
    }

    /** O banco só devolve mês que teve pelo menos 1 entrega — aqui preenche
     * com 0 os meses "quietos", senão o gráfico mostraria um buraco em vez
     * de uma barra zerada (informação diferente: "sem dado" x "zero de verdade"). */
    private preencherUltimosMeses(porMes: { mes: string; total: number }[], quantidade: number): { mes: string; total: number }[] {
        const porChave = new Map(porMes.map((m) => [m.mes, m.total]));
        const resultado: { mes: string; total: number }[] = [];
        const hoje = new Date();
        for (let i = quantidade - 1; i >= 0; i--) {
            const data = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
            const chave = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}`;
            resultado.push({ mes: chave, total: porChave.get(chave) ?? 0 });
        }
        return resultado;
    }
}
