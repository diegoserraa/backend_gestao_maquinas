import { MaquinaRepository } from "../repositories/MaquinaRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";
import { PlanoManutencaoRepository } from "../repositories/PlanoManutencaoRepository";
import { EmpresaCronEstadoRepository } from "../repositories/EmpresaCronEstadoRepository";
import { NotificacaoSistemaService } from "./notificacaoSistemaService";
import { ConfiguracaoService } from "./ConfiguracaoService";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "manutencao-preventiva" });

const JOB = "preventiva";
export const FUSO_PREVENTIVA = "America/Sao_Paulo";

/** Exportadas pra teste poder calcular "a hora de agora" com a mesma fórmula
 * do service, em vez de duplicar (e arriscar divergir) a lógica de fuso. */
export function horaAtualEm(fuso: string): number {
    return Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hour12: false, timeZone: fuso }).format(new Date()));
}

export function diaEm(data: Date, fuso: string): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(data); // yyyy-mm-dd
}

export class ManutencaoPreventivaService {


    constructor(
        private maquinaRepository: MaquinaRepository,
        private ordemServicoRepository: OrdemServicoRepository,
        private usuarioRepository: UsuarioRepository,
        private notificacaoSistemaService: NotificacaoSistemaService,
        private planoManutencaoRepository: PlanoManutencaoRepository = new PlanoManutencaoRepository(),
        private configuracaoService: ConfiguracaoService = new ConfiguracaoService(),
        private cronEstadoRepository: EmpresaCronEstadoRepository = new EmpresaCronEstadoRepository()
    ){}

    /** Decide, por empresa, quem já pode gerar a preventiva de hoje — compara
     * a hora configurada (`os.preventiva_hora_execucao`) com a hora atual e
     * confere se já não rodou hoje (empresa_cron_estado). Chamado pelo cron,
     * que agora "acorda" a cada poucos minutos em vez de uma vez por dia num
     * horário fixo pra todas as empresas — cada uma escolhe o seu. */
    async executarAgendado(): Promise<void> {
        const empresaIds = await this.cronEstadoRepository.listarTodasEmpresaIds();
        const agora = new Date();
        const devidas = new Set<string>();

        for (const empresaId of empresaIds) {
            const horaConfigurada = (await this.configuracaoService.valorInteiro(empresaId, "os.preventiva_hora_execucao")) ?? 19;
            if (horaAtualEm(FUSO_PREVENTIVA) !== horaConfigurada) continue;

            const ultima = await this.cronEstadoRepository.ultimaExecucao(empresaId, JOB);
            const jaRodouHoje = ultima != null && diaEm(ultima, FUSO_PREVENTIVA) === diaEm(agora, FUSO_PREVENTIVA);
            if (!jaRodouHoje) devidas.add(empresaId);
        }

        if (devidas.size === 0) return;

        log.info({ empresas: devidas.size }, "empresas devidas pra gerar preventiva agora");

        await this.gerarOrdensPreventivas(devidas);
        await this.gerarOrdensDosPlanos(devidas);

        await Promise.all([...devidas].map((empresaId) => this.cronEstadoRepository.marcarExecutado(empresaId, JOB, agora)));
    }

    /** `empresasPermitidas` omitido = roda pra todas (comportamento de sempre,
     * usado direto pelos testes); informado = só gera pras empresas da lista
     * (usado pelo `executarAgendado`, que já filtrou quem é a vez de rodar). */
    async gerarOrdensPreventivas(empresasPermitidas?: Set<string>){
        const hoje = new Date();
        const dataProxima =
            hoje.toISOString().split("T")[0];

        const maquinas =
            await this.maquinaRepository
            .buscarPorDataProximaManutencao(
                dataProxima
            );

        log.info({ data: dataProxima, total: maquinas.length }, "varredura de preventivas");

        for(const maquina of maquinas){
            try {
                // varredura global (todas as empresas) — cada linha já
                // carrega seu próprio empresa_id, usado daqui pra baixo
                const empresaId: string = maquina.empresa_id;
                if (empresasPermitidas && !empresasPermitidas.has(empresaId)) continue;

                const ordemExistente =
                    await this.ordemServicoRepository
                    .existePreventivaPendente(
                        maquina.id,
                        empresaId
                    );
                if(ordemExistente){
                    log.debug({ maquinaId: maquina.id }, "já tem preventiva pendente, pulando");
                    continue;

                }
                const ordem =
                    await this.ordemServicoRepository.criar({
                        maquina_id: maquina.id,
                        tipo_manutencao:"PREVENTIVA",
                        prioridade:"MEDIA",
                        status:"ABERTA",
                        descricao:
                        "Manutenção preventiva gerada automaticamente pelo sistema."

                    }, empresaId);

                log.info({ osId: ordem.id, maquinaId: maquina.id, empresaId }, "O.S. preventiva criada automaticamente");

                const usuarios =
                    await this.usuarioRepository
                    .buscarGestoresETecnicos(empresaId);

                for(const usuario of usuarios){
                    try {
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "Nova manutenção preventiva",
                            `A máquina ${maquina.nome} possui uma nova OS preventiva criada automaticamente.`,
                            "PREVENTIVA",
                            `/ordens-servico/${ordem.id}`

                        );
                    } catch(error){
                        log.error({ err: error, usuarioId: usuario.id, osId: ordem.id }, "erro ao notificar usuário sobre preventiva");
                    }
                }
            } catch(error){
                log.error({ err: error, maquinaId: maquina.id }, "erro ao processar máquina na varredura de preventivas");
            }
        }
    }

    /** Mesma ideia de gerarOrdensPreventivas, mas pros planos de manutenção
     * (vários por máquina, cada um gerando sua própria O.S.) — roda em
     * paralelo ao mecanismo legado (campo único da máquina), sem conflito:
     * um plano nunca é bloqueado pela O.S. pendente de outro plano. */
    async gerarOrdensDosPlanos(empresasPermitidas?: Set<string>) {
        const hoje = new Date().toISOString().split("T")[0];

        const [vencidosDias, vencidosHoras] = await Promise.all([
            this.planoManutencaoRepository.buscarVencidosPorDias(hoje),
            this.planoManutencaoRepository.buscarVencidosPorHoras(),
        ]);
        const planos = [...vencidosDias, ...vencidosHoras];

        log.info({ total: planos.length }, "varredura de planos de manutenção");

        for (const plano of planos) {
            try {
                const empresaId = plano.empresa_id!;
                if (empresasPermitidas && !empresasPermitidas.has(empresaId)) continue;

                const jaPendente = await this.ordemServicoRepository.existePendentePorPlano(plano.id!, empresaId);
                if (jaPendente) {
                    log.debug({ planoId: plano.id }, "plano já tem O.S. pendente, pulando");
                    continue;
                }

                const ordem = await this.ordemServicoRepository.criar(
                    {
                        maquina_id: plano.maquina_id,
                        tipo_manutencao: "PREVENTIVA",
                        prioridade: "MEDIA",
                        status: "ABERTA",
                        descricao: plano.descricao,
                        plano_manutencao_id: plano.id,
                    },
                    empresaId
                );

                log.info({ osId: ordem.id, planoId: plano.id, maquinaId: plano.maquina_id, empresaId }, "O.S. preventiva criada a partir de um plano");

                const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);
                for (const usuario of usuarios) {
                    try {
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "Nova manutenção preventiva",
                            `A máquina ${plano.maquina_nome} possui uma nova OS preventiva (${plano.descricao}) criada automaticamente.`,
                            "PREVENTIVA",
                            `/ordens-servico/${ordem.id}`
                        );
                    } catch (error) {
                        log.error({ err: error, usuarioId: usuario.id, osId: ordem.id }, "erro ao notificar usuário sobre plano de preventiva");
                    }
                }
            } catch (error) {
                log.error({ err: error, planoId: plano.id }, "erro ao processar plano na varredura de preventivas");
            }
        }
    }
}
