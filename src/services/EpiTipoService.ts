import { EpiTipoRepository } from "../repositories/EpiTipoRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";
import { NotificacaoSistemaService } from "./notificacaoSistemaService";
import { NotificacaoService } from "./NotificacaoService";
import { PushNotificationService } from "./PushNotificationService";
import { IEpiTipo, TipoMovimentoEstoqueEpi } from "../interfaces/Iepi";
import { naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "epi" });

export class EpiTipoService {

    private repo = new EpiTipoRepository();
    private usuarioRepository = new UsuarioRepository();
    private notificacaoSistemaService = new NotificacaoSistemaService(new NotificacaoService(), new PushNotificationService());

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

    async movimentarEstoque(
        tipoId: number,
        movimento: TipoMovimentoEstoqueEpi,
        quantidade: number,
        motivo: string | undefined,
        usuarioId: number,
        empresaId: string,
        novoCa?: string,
        novaValidadeCa?: string,
        encerrarLoteAnterior?: boolean,
        motivoEncerramento?: string
    ): Promise<IEpiTipo> {
        await this.buscarPorId(tipoId, empresaId); // 404 limpo se não existir/for de outra empresa
        // troca de CA só faz sentido numa entrada (lote novo chegando) — em
        // qualquer outro caso esses campos são simplesmente ignorados
        const trocaCa =
            movimento === "entrada" && (novoCa !== undefined || novaValidadeCa !== undefined)
                ? {
                      novoCa: novoCa ?? null,
                      novaValidade: novaValidadeCa ?? null,
                      encerrarLoteAnterior,
                      motivoEncerramento,
                  }
                : undefined;
        const tipo = await this.repo.movimentarManual(tipoId, movimento, quantidade, motivo ?? null, usuarioId, empresaId, trocaCa);
        // seguro chamar sempre: só dispara de verdade quando o estoque FINAL
        // está mesmo no/abaixo do mínimo (ver reivindicarAvisoEstoqueBaixo) —
        // cobre tanto uma saída manual direta quanto o encerramento do lote
        // anterior embutido numa entrada
        await this.verificarEstoqueBaixo(tipoId, empresaId);
        return tipo;
    }

    /**
     * Chamado depois do commit de uma saída (manual ou de uma entrega) — se
     * essa saída fez o tipo cruzar pra baixo do estoque mínimo, avisa
     * gestores e técnicos uma vez só. Dedup em
     * epi_tipos.estoque_baixo_notificado_em, limpo automaticamente quando uma
     * entrada recompõe o estoque (ver aplicarMovimentoEstoque) — permite
     * avisar de novo numa próxima queda. Evento, não cron: dispara na hora,
     * sem esperar a varredura noturna de EpiEntregaService.notificarEpiVencido.
     */
    async verificarEstoqueBaixo(tipoId: number, empresaId: string): Promise<void> {
        const tipo = await this.repo.reivindicarAvisoEstoqueBaixo(tipoId, empresaId);
        if (!tipo) return; // não cruzou o mínimo agora, ou essa queda já tinha sido avisada

        const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);
        for (const usuario of usuarios) {
            try {
                await this.notificacaoSistemaService.notificar(
                    usuario.id,
                    "Estoque baixo de EPI",
                    `O estoque do tipo de EPI "${tipo.nome}" chegou a ${tipo.estoque_atual} (mínimo configurado: ${tipo.estoque_minimo}).`,
                    "EPI_ALERTA_ESTOQUE",
                    "/epi/catalogo"
                );
            } catch (error) {
                log.error({ err: error, usuarioId: usuario.id, tipoId }, "erro ao notificar usuário sobre estoque baixo de EPI");
            }
        }
    }

    async listarMovimentos(tipoId: number, empresaId: string) {
        await this.buscarPorId(tipoId, empresaId);
        return this.repo.listarMovimentos(tipoId, empresaId);
    }

    async listarCaHistorico(tipoId: number, empresaId: string) {
        await this.buscarPorId(tipoId, empresaId);
        return this.repo.listarCaHistorico(tipoId, empresaId);
    }
}
