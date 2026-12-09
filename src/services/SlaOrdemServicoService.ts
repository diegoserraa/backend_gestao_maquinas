import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";
import { EmpresaCronEstadoRepository } from "../repositories/EmpresaCronEstadoRepository";
import { NotificacaoSistemaService } from "./notificacaoSistemaService";
import { ConfiguracaoService } from "./ConfiguracaoService";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "sla-os" });

const JOB = "sla_os";

export class SlaOrdemServicoService {

    constructor(
        private ordemServicoRepository: OrdemServicoRepository,
        private usuarioRepository: UsuarioRepository,
        private notificacaoSistemaService: NotificacaoSistemaService,
        private configuracaoService = new ConfiguracaoService(),
        private cronEstadoRepository = new EmpresaCronEstadoRepository()
    ) {}

    /** Percorre todas as empresas e só verifica de fato as que já passaram do
     * próprio intervalo configurado (`os.sla_intervalo_verificacao_minutos`)
     * desde a última checagem — chamado pelo cron a cada poucos minutos. */
    async executarAgendado(): Promise<void> {
        const empresaIds = await this.cronEstadoRepository.listarTodasEmpresaIds();

        for (const empresaId of empresaIds) {
            try {
                if (!(await this.estaDevidoAgora(empresaId))) continue;

                await this.verificarEmpresa(empresaId);
                await this.cronEstadoRepository.marcarExecutado(empresaId, JOB, new Date());
            } catch (erro) {
                log.error({ err: erro, empresaId }, "erro ao verificar SLA de O.S. da empresa");
            }
        }
    }

    private async estaDevidoAgora(empresaId: string): Promise<boolean> {
        const intervalo = (await this.configuracaoService.valorInteiro(empresaId, "os.sla_intervalo_verificacao_minutos")) ?? 15;
        const ultima = await this.cronEstadoRepository.ultimaExecucao(empresaId, JOB);
        if (!ultima) return true;

        const minutosPassados = (Date.now() - ultima.getTime()) / 60_000;
        return minutosPassados >= intervalo;
    }

    private async verificarEmpresa(empresaId: string): Promise<void> {
        const [critica, alta, media, baixa] = await Promise.all([
            this.configuracaoService.valorInteiro(empresaId, "os.sla_horas_critica"),
            this.configuracaoService.valorInteiro(empresaId, "os.sla_horas_alta"),
            this.configuracaoService.valorInteiro(empresaId, "os.sla_horas_media"),
            this.configuracaoService.valorInteiro(empresaId, "os.sla_horas_baixa"),
        ]);

        const vencidas = await this.ordemServicoRepository.buscarSlaVencidas(empresaId, {
            CRITICA: critica ?? 1,
            ALTA: alta ?? 4,
            MEDIA: media ?? 24,
            BAIXA: baixa ?? 72,
        });

        if (vencidas.length === 0) return;

        const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);
        const gestoresIds = usuarios.filter((u) => u.role === "GESTOR").map((u) => u.id);

        for (const os of vencidas) {
            try {
                for (const gestorId of gestoresIds) {
                    await this.notificacaoSistemaService.notificar(
                        gestorId,
                        "SLA de atendimento estourado",
                        `A O.S. #${os.id} (prioridade ${os.prioridade}) ainda não foi iniciada e já passou do prazo configurado.`,
                        "OS_SLA_VENCIDO",
                        `/ordens-servico/${os.id}`
                    );
                }

                await this.ordemServicoRepository.marcarSlaNotificado(os.id!, empresaId);

                log.info({ osId: os.id, empresaId, gestoresAvisados: gestoresIds.length }, "SLA de O.S. estourado — gestor avisado");
            } catch (erro) {
                log.error({ err: erro, osId: os.id, empresaId }, "erro ao notificar SLA vencido de uma O.S.");
            }
        }
    }
}
