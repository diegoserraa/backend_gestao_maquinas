import ExcelJS from "exceljs";

import { OsMaterialRepository } from "../repositories/OsMaterialRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { ReciboIAService } from "./ReciboIAService";
import { AnexoService } from "./AnexoService";
import { IOsMaterialNovo, IRascunhoRecibo } from "../interfaces/IosMaterial";
import { naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "os-material" });

const MESES_PT = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/** "2026-12" -> "Dezembro/2026" — só pro Excel, o front formata o dele próprio. */
function formatarMesExtenso(mes: string): string {
    const [ano, mesNum] = mes.split("-");
    const indice = Number(mesNum) - 1;
    return MESES_PT[indice] ? `${MESES_PT[indice]}/${ano}` : mes;
}

export class OsMaterialService {

    private repo = new OsMaterialRepository();
    private osRepo = new OrdemServicoRepository();
    private ia = new ReciboIAService();
    private anexos = new AnexoService();

    private async confirmarOsExiste(ordemServicoId: number, empresaId: string) {
        const os = await this.osRepo.buscarPorId(ordemServicoId, empresaId);
        if (!os) throw naoEncontrado("Ordem de serviço não encontrada");
        return os;
    }

    async listar(ordemServicoId: number, empresaId: string) {
        await this.confirmarOsExiste(ordemServicoId, empresaId);
        return this.repo.listarPorOS(ordemServicoId, empresaId);
    }

    /** Lê a foto e devolve o rascunho — os ITENS só são gravados quando o
     * técnico confirma via confirmarItens(). A FOTO em si já é salva como
     * anexo aqui (origem OS_RECIBO), pra poder comparar depois visitando a
     * O.S. — guardamos mesmo que o técnico ainda vá editar os itens, já
     * que a leitura deu certo e a foto em si não muda com a edição. Se o
     * upload do anexo falhar, não derruba a leitura (o rascunho já foi
     * extraído com sucesso) — só loga, pra não perder o trabalho da I.A.
     * por causa de um problema no Storage. */
    async extrairDeRecibo(ordemServicoId: number, empresaId: string, foto: Express.Multer.File): Promise<IRascunhoRecibo> {
        await this.confirmarOsExiste(ordemServicoId, empresaId);
        const rascunho = await this.ia.extrairDeFoto(foto.buffer, foto.mimetype);

        this.anexos
            .upload({ ordem_servico_id: ordemServicoId, origem: "OS_RECIBO" }, foto, empresaId)
            .catch((erro) => log.error({ err: erro, ordemServicoId }, "falha ao salvar foto do recibo como anexo"));

        return rascunho;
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

    /** Alimenta a página de relatório e o card do dashboard — mesmo payload
     * pros dois, cada um mostra o quanto quiser dele. */
    async relatorio(empresaId: string, dataInicio?: string, dataFim?: string, setorId?: string, maquinaId?: string) {
        return this.repo.relatorio(empresaId, dataInicio, dataFim, setorId, maquinaId);
    }

    /** Mesma ideia, filtrado numa máquina só — card da tela de detalhes. */
    async relatorioPorMaquina(maquinaId: number, empresaId: string, dataInicio?: string, dataFim?: string) {
        return this.repo.relatorioPorMaquina(maquinaId, empresaId, dataInicio, dataFim);
    }

    /** Exporta o mesmo payload do relatorio() em Excel — uma aba por seção
     * (resumo, categoria, máquina, evolução), já que aqui não é uma lista
     * de linhas só como nos outros relatórios. */
    async exportar(
        empresaId: string,
        dataInicio?: string,
        dataFim?: string,
        setorId?: string,
        maquinaId?: string
    ): Promise<ExcelJS.Buffer> {
        const dados = await this.repo.relatorio(empresaId, dataInicio, dataFim, setorId, maquinaId);
        const totalGasto = Number(dados.resumo.total_gasto) || 0;

        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Sistema de Manutenção";
        workbook.created = new Date();

        // ── RESUMO ──────────────────────────────────────────
        const resumo = workbook.addWorksheet("Resumo");
        resumo.mergeCells("A1:B1");
        const tituloResumo = resumo.getCell("A1");
        tituloResumo.value = "Materiais Utilizados — Resumo do Período";
        tituloResumo.font = { bold: true, size: 16 };
        tituloResumo.alignment = { horizontal: "center", vertical: "middle" };
        resumo.getRow(1).height = 28;

        resumo.columns = [{ key: "campo", width: 28 }, { key: "valor", width: 20 }];
        const linhasResumo: [string, number | string][] = [
            ["Total gasto", totalGasto],
            ["Itens lançados", Number(dados.resumo.total_itens) || 0],
            ["O.S. com materiais", Number(dados.resumo.total_os) || 0],
        ];
        linhasResumo.forEach(([campo, valor]) => {
            const row = resumo.addRow({ campo, valor });
            row.getCell("campo").font = { bold: true };
            if (campo === "Total gasto") row.getCell("valor").numFmt = "R$ #,##0.00";
        });

        // ── POR CATEGORIA ───────────────────────────────────
        const categoria = workbook.addWorksheet("Por Categoria");
        categoria.mergeCells("A1:D1");
        const tituloCategoria = categoria.getCell("A1");
        tituloCategoria.value = "Gasto por Categoria";
        tituloCategoria.font = { bold: true, size: 16 };
        tituloCategoria.alignment = { horizontal: "center", vertical: "middle" };
        categoria.getRow(1).height = 28;

        categoria.columns = [
            { key: "categoria", width: 28 },
            { key: "itens", width: 14 },
            { key: "pct", width: 14 },
            { key: "valor", width: 18 },
        ];
        const headerCategoria = categoria.getRow(2);
        headerCategoria.values = ["Categoria", "Itens", "% do Total", "Valor"];
        headerCategoria.font = { bold: true };
        headerCategoria.alignment = { horizontal: "center", vertical: "middle" };
        dados.porCategoria.forEach((c: any) => {
            const valor = Number(c.total_gasto) || 0;
            const pct = totalGasto > 0 ? valor / totalGasto : 0;
            const row = categoria.addRow({
                categoria: c.categoria,
                itens: Number(c.total_itens) || 0,
                pct,
                valor,
            });
            row.getCell("pct").numFmt = "0.0%";
            row.getCell("valor").numFmt = "R$ #,##0.00";
        });
        categoria.autoFilter = { from: "A2", to: "D2" };
        categoria.views = [{ state: "frozen", ySplit: 2 }];

        // ── POR MÁQUINA ─────────────────────────────────────
        const maquina = workbook.addWorksheet("Por Máquina");
        maquina.mergeCells("A1:E1");
        const tituloMaquina = maquina.getCell("A1");
        tituloMaquina.value = "Máquinas que Mais Consomem Material";
        tituloMaquina.font = { bold: true, size: 16 };
        tituloMaquina.alignment = { horizontal: "center", vertical: "middle" };
        maquina.getRow(1).height = 28;

        maquina.columns = [
            { key: "posicao", width: 8 },
            { key: "maquina", width: 30 },
            { key: "itens", width: 14 },
            { key: "pct", width: 14 },
            { key: "valor", width: 18 },
        ];
        const headerMaquina = maquina.getRow(2);
        headerMaquina.values = ["#", "Máquina", "Itens", "% do Total", "Valor"];
        headerMaquina.font = { bold: true };
        headerMaquina.alignment = { horizontal: "center", vertical: "middle" };
        dados.porMaquina.forEach((m: any, idx: number) => {
            const valor = Number(m.total_gasto) || 0;
            const pct = totalGasto > 0 ? valor / totalGasto : 0;
            const row = maquina.addRow({
                posicao: idx + 1,
                maquina: m.maquina_nome,
                itens: Number(m.total_itens) || 0,
                pct,
                valor,
            });
            row.getCell("pct").numFmt = "0.0%";
            row.getCell("valor").numFmt = "R$ #,##0.00";
        });
        maquina.autoFilter = { from: "A2", to: "E2" };
        maquina.views = [{ state: "frozen", ySplit: 2 }];

        // ── EVOLUÇÃO MENSAL ─────────────────────────────────
        const evolucao = workbook.addWorksheet("Evolução Mensal");
        evolucao.mergeCells("A1:B1");
        const tituloEvolucao = evolucao.getCell("A1");
        tituloEvolucao.value = "Evolução Mensal do Gasto com Materiais";
        tituloEvolucao.font = { bold: true, size: 16 };
        tituloEvolucao.alignment = { horizontal: "center", vertical: "middle" };
        evolucao.getRow(1).height = 28;

        evolucao.columns = [{ key: "mes", width: 22 }, { key: "valor", width: 18 }];
        const headerEvolucao = evolucao.getRow(2);
        headerEvolucao.values = ["Mês", "Valor"];
        headerEvolucao.font = { bold: true };
        headerEvolucao.alignment = { horizontal: "center", vertical: "middle" };
        dados.evolucaoMensal.forEach((p: any) => {
            const row = evolucao.addRow({
                mes: formatarMesExtenso(p.mes),
                valor: Number(p.total_gasto) || 0,
            });
            row.getCell("valor").numFmt = "R$ #,##0.00";
        });

        return workbook.xlsx.writeBuffer();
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
