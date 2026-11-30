import { InspecaoRepository } from "../repositories/InspecaoRepository";
import { InspecaoModeloRepository } from "../repositories/InspecaoModeloRepository";
import { MaquinaRepository } from "../repositories/MaquinaRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { OrdemServicoService } from "./OrdemServicoService";
import { NotificacaoService } from "./NotificacaoService";
import { PushNotificationService } from "./PushNotificationService";
import { NotificacaoSistemaService } from "./notificacaoSistemaService";
import { INovaInspecao } from "../interfaces/Iinspecao";
import { invalido, naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "inspecao" });

export class InspecaoService {

    private repo = new InspecaoRepository();
    private modeloRepo = new InspecaoModeloRepository();
    private maquinaRepository = new MaquinaRepository();
    private usuarioRepository = new UsuarioRepository();
    private notificacaoSistemaService = new NotificacaoSistemaService(new NotificacaoService(), new PushNotificationService());
    private osService = new OrdemServicoService(
        new OrdemServicoRepository(),
        new UsuarioRepository(),
        new NotificacaoSistemaService(new NotificacaoService(), new PushNotificationService()),
        new MaquinaRepository()
    );

    listar(empresaId: string, filtro: { maquinaId?: number; de?: string; ate?: string }) {
        return this.repo.listar(empresaId, filtro);
    }

    async detalhar(id: number, empresaId: string) {
        const inspecao = await this.repo.detalhar(id, empresaId);
        if (!inspecao) throw naoEncontrado("Inspeção não encontrada");
        return inspecao;
    }

    /** Consultado pelo front ANTES de abrir o formulário de nova inspeção —
     * se tiver pendência, bloqueia; se não tiver mas já foi feita esse mês
     * sem reprovados, só avisa (nunca bloqueia esse segundo caso). */
    async statusParaNovaInspecao(maquinaId: number, empresaId: string) {
        const [pendencia, jaFeitaNoMes] = await Promise.all([
            this.repo.buscarPendenciaAberta(maquinaId, empresaId),
            this.repo.buscarUltimaInspecaoOkNoMes(maquinaId, empresaId),
        ]);
        return {
            pendencia: pendencia
                ? { resposta_id: pendencia.resposta_id, pergunta: pendencia.pergunta, ordem_servico_id: pendencia.ordem_servico_id, os_status: pendencia.os_status }
                : null,
            ja_feita_no_mes_em: jaFeitaNoMes?.criado_em ?? null,
        };
    }

    async criar(dados: INovaInspecao, tecnicoId: number, empresaId: string) {
        const maquina = await this.maquinaRepository.buscarPorId(dados.maquina_id, empresaId);
        if (!maquina) throw naoEncontrado("Máquina não encontrada");
        if (!maquina.inspecao_ativo) throw invalido("Inspeção não está ativa nessa máquina");

        const modelo = await this.modeloRepo.buscarPorId(dados.modelo_id, empresaId);
        if (!modelo) throw naoEncontrado("Modelo de checklist não encontrado");

        // mesma regra aplicada no backend (não só na tela): enquanto um item
        // reprovado anterior não tiver a O.S. resolvida, não deixa "lavar"
        // o problema fazendo um checklist novo
        const pendencia = await this.repo.buscarPendenciaAberta(dados.maquina_id, empresaId);
        if (pendencia) {
            throw invalido(
                `Essa máquina tem um item reprovado ainda não corrigido ("${pendencia.pergunta}", O.S. #${pendencia.ordem_servico_id}) — resolva antes de inspecionar de novo`
            );
        }

        const respostas = dados.respostas.map((r) => ({
            pergunta: r.pergunta,
            resposta: r.resposta,
            observacao: r.observacao ?? null,
        }));

        const inspecao = await this.repo.criar(
            {
                maquina_id: dados.maquina_id,
                modelo_id: dados.modelo_id,
                modelo_nome: modelo.nome,
                tecnico_id: tecnicoId,
            },
            respostas,
            empresaId
        );

        // política do MODELO (não depende de permissão de quem respondeu —
        // ver comentário em IInspecaoModelo.abrir_os_automatico): cada item
        // reprovado já sai com O.S. CORRETIVA aberta e vinculada. Falha em
        // uma O.S. não derruba a inspeção, que já está salva de qualquer forma.
        if (modelo.abrir_os_automatico) {
            for (const resposta of inspecao.respostas ?? []) {
                if (resposta.resposta !== "nao_ok") continue;
                try {
                    const resultado = await this.abrirOSDoResposta(resposta.id!, empresaId, tecnicoId);
                    resposta.ordem_servico_id = resultado.ordem_servico_id;
                } catch (error) {
                    log.error({ err: error, respostaId: resposta.id }, "erro ao abrir O.S. automática de item reprovado");
                }
            }
        }

        return inspecao;
    }

    /** Cria uma O.S. a partir de um item reprovado (pré-preenchida) e vincula. */
    async abrirOSDoResposta(respostaId: number, empresaId: string, solicitanteId?: number) {
        const resposta = await this.repo.buscarResposta(respostaId, empresaId);
        if (!resposta) throw naoEncontrado("Resposta não encontrada");
        if (resposta.resposta !== "nao_ok") throw invalido("Só dá pra abrir O.S. de um item reprovado");
        if (resposta.ordem_servico_id) throw invalido("Esse item já virou O.S.");

        const descricao =
            `Inspeção de segurança — item reprovado: "${resposta.pergunta}" na máquina ${resposta.maquina_nome}.` +
            (resposta.observacao ? ` Observação: ${resposta.observacao}` : "");

        const os: any = await this.osService.criar({
            maquina_id: resposta.maquina_id,
            descricao,
            status: "ABERTA",
            tipo_manutencao: "CORRETIVA",
            prioridade: "MEDIA",
            id_solicitante: solicitanteId,
        } as any, empresaId);

        const ordemId = os?.id ?? os?.ordem?.id;
        if (ordemId) await this.repo.vincularOrdemServico(respostaId, ordemId);

        return { resposta_id: respostaId, ordem_servico_id: ordemId };
    }

    /**
     * Varredura do cron: avisa gestores/técnicos quando uma máquina com
     * Inspeção ativa venceu o prazo configurado. Diferente da preventiva,
     * NÃO abre O.S. nenhuma — só o aviso (decisão do usuário: quem decide
     * abrir O.S. continua sendo uma pessoa, não o sistema sozinho).
     */
    async notificarInspecoesVencidas(): Promise<void> {
        const maquinas = await this.repo.buscarMaquinasComInspecaoVencida();
        log.info({ total: maquinas.length }, "varredura de inspeções vencidas");

        for (const maquina of maquinas) {
            try {
                const empresaId: string = maquina.empresa_id;
                const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);

                for (const usuario of usuarios) {
                    try {
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "Inspeção vencida",
                            `A inspeção de segurança da máquina "${maquina.nome}" venceu.`,
                            "INSPECAO_ATRASADA",
                            `/machines/${maquina.id}`
                        );
                    } catch (error) {
                        log.error({ err: error, usuarioId: usuario.id, maquinaId: maquina.id }, "erro ao notificar usuário sobre inspeção vencida");
                    }
                }

                await this.repo.marcarInspecaoNotificada(maquina.id, empresaId);
            } catch (error) {
                log.error({ err: error, maquinaId: maquina.id }, "erro ao processar máquina na varredura de inspeções vencidas");
            }
        }
    }
}
