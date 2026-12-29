import { OsMaterialRepository } from "../repositories/OsMaterialRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { ReciboIAService } from "./ReciboIAService";
import { AnexoService } from "./AnexoService";
import { IOsMaterialNovo, IRascunhoRecibo } from "../interfaces/IosMaterial";
import { naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "os-material" });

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
