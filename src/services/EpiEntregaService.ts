import { supabase } from "../config/supabase";
import { EpiEntregaRepository } from "../repositories/EpiEntregaRepository";
import { ColaboradorRepository } from "../repositories/ColaboradorRepository";
import { EpiTipoRepository } from "../repositories/EpiTipoRepository";
import { EpiTipoService } from "./EpiTipoService";
import { UsuarioRepository } from "../repositories/UsuarioRepository";
import { NotificacaoSistemaService } from "./notificacaoSistemaService";
import { NotificacaoService } from "./NotificacaoService";
import { PushNotificationService } from "./PushNotificationService";
import { INovaEpiEntrega } from "../interfaces/Iepi";
import { invalido, naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "epi" });

/**
 * Termo de responsabilidade mostrado na tela de assinatura — versionado por
 * constante (não vem do banco) pra cada ficha guardar, em `termo_texto`,
 * EXATAMENTE o texto que a pessoa viu e assinou naquele dia, mesmo que esta
 * constante seja reescrita no futuro.
 */
export const TERMO_EPI_V1 =
    "Declaro ter recebido o(s) Equipamento(s) de Proteção Individual (EPI) descrito(s) nesta ficha, " +
    "em perfeito estado de conservação, e estou ciente de que: (1) o uso é obrigatório durante toda a " +
    "jornada de trabalho na função a que se destina; (2) devo zelar pela guarda e conservação do(s) item(ns); " +
    "(3) devo comunicar imediatamente qualquer dano, extravio ou necessidade de troca.";

export class EpiEntregaService {

    private repo = new EpiEntregaRepository();
    private colaboradorRepository = new ColaboradorRepository();
    private tipoRepository = new EpiTipoRepository();
    private tipoService = new EpiTipoService();
    private usuarioRepository = new UsuarioRepository();
    private notificacaoSistemaService = new NotificacaoSistemaService(new NotificacaoService(), new PushNotificationService());

    listar(empresaId: string, filtro: { colaboradorId?: number; tipoId?: number; de?: string; ate?: string }) {
        return this.repo.listar(empresaId, filtro);
    }

    async detalhar(id: number, empresaId: string) {
        const entrega = await this.repo.buscarPorId(id, empresaId);
        if (!entrega) throw naoEncontrado("Entrega não encontrada");
        return entrega;
    }

    async buscarUltimaParaRepetir(colaboradorId: number, empresaId: string) {
        await this.colaboradorRepository
            .buscarPorId(colaboradorId, empresaId)
            .then((c) => {
                if (!c) throw naoEncontrado("Colaborador não encontrado");
            });
        return this.repo.buscarUltimaEntregaDoColaborador(colaboradorId, empresaId);
    }

    /**
     * Registra a ficha + itens. A assinatura sobe DIRETO pro Storage aqui —
     * nunca pela tabela de anexos (essa não tem rota de excluir, a de anexos
     * tem) — então a prova de recebimento não pode ser apagada por quem só
     * tem permissão de anexos.
     */
    async criar(dados: INovaEpiEntrega, usuarioId: number, empresaId: string) {
        const colaborador = await this.colaboradorRepository.buscarPorId(dados.colaborador_id, empresaId);
        if (!colaborador) throw naoEncontrado("Colaborador não encontrado");
        if (!colaborador.ativo) throw invalido("Colaborador está inativo");

        for (const item of dados.itens) {
            const tipo = await this.tipoRepository.buscarPorId(item.tipo_id, empresaId);
            if (!tipo) throw naoEncontrado(`Tipo de EPI #${item.tipo_id} não encontrado`);
            if (!tipo.ativo) throw invalido(`Tipo de EPI "${tipo.nome}" está inativo`);
        }

        const assinaturaUrl = await this.subirImagem(dados.assinatura, "epi-assinatura", "png", "image/png");
        // foto tirada na hora, ao lado da assinatura — mesmo tratamento de
        // imutabilidade (upload direto aqui, nunca pela tabela de anexos)
        const fotoIdentidadeUrl = await this.subirImagem(dados.foto_identidade, "epi-foto-identidade", "jpg", "image/jpeg");

        const entrega = await this.repo.criar(
            {
                colaborador_id: dados.colaborador_id,
                termo_texto: TERMO_EPI_V1,
                assinatura_url: assinaturaUrl,
                foto_identidade_url: fotoIdentidadeUrl,
                treinamento_realizado: dados.treinamento_realizado ?? false,
                entregue_por: usuarioId,
            },
            dados.itens,
            empresaId
        );

        // cada item baixou estoque (saída) dentro de repo.criar — confere
        // depois do commit se alguma dessas baixas cruzou o mínimo (uma vez
        // por tipo, mesmo que a ficha tenha repetido o mesmo tipo)
        const tiposUnicos = [...new Set(dados.itens.map((i) => i.tipo_id))];
        for (const tipoId of tiposUnicos) {
            await this.tipoService.verificarEstoqueBaixo(tipoId, empresaId);
        }

        return entrega;
    }

    private async subirImagem(dataUrl: string, pasta: string, ext: string, contentType: string): Promise<string> {
        const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
        const buffer = Buffer.from(base64, "base64");
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${ext}`;
        const filePath = `${pasta}/${fileName}`;

        const { error } = await supabase.storage.from("attachments").upload(filePath, buffer, { contentType });

        if (error) {
            log.error({ err: error, filePath, tamanho: buffer.length }, "erro ao enviar imagem pro storage");
            throw new Error(`Erro ao enviar imagem: ${error.message}`);
        }

        const { data } = supabase.storage.from("attachments").getPublicUrl(filePath);
        return data.publicUrl;
    }

    async cancelarItem(itemId: number, motivo: string, empresaId: string) {
        const item = await this.repo.buscarItemPorId(itemId, empresaId);
        if (!item) throw naoEncontrado("Item não encontrado");
        if (item.cancelada_em) throw invalido("Esse item já estava cancelado");

        const cancelado = await this.repo.cancelarItem(itemId, motivo, empresaId);
        return cancelado;
    }

    /**
     * Varredura do cron: avisa gestores/técnicos quando (a) um item de EPI
     * passou da data de troca, ou (b) o CA de um tipo do catálogo venceu.
     * Mesma filosofia de InspecaoService.notificarInspecoesVencidas — só o
     * aviso, nenhuma ação automática além dele.
     */
    async notificarEpiVencido(): Promise<void> {
        const itens = await this.repo.buscarItensVencidos();
        log.info({ total: itens.length }, "varredura de itens de EPI vencidos");

        for (const item of itens) {
            try {
                const empresaId: string = item.empresa_id;
                const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);

                for (const usuario of usuarios) {
                    try {
                        const identificacao = item.colaborador_matricula
                            ? `${item.colaborador_nome} (matrícula ${item.colaborador_matricula})`
                            : item.colaborador_nome;
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "Troca de EPI vencida",
                            `A troca do EPI "${item.tipo_nome}" de ${identificacao} venceu.`,
                            "EPI_ATRASADO",
                            "/epi"
                        );
                    } catch (error) {
                        log.error({ err: error, usuarioId: usuario.id, itemId: item.id }, "erro ao notificar usuário sobre EPI vencido");
                    }
                }

                await this.repo.marcarItemNotificado(item.id);
            } catch (error) {
                log.error({ err: error, itemId: item.id }, "erro ao processar item na varredura de EPI vencido");
            }
        }

        const tipos = await this.tipoRepository.buscarTiposComCaVencido();
        log.info({ total: tipos.length }, "varredura de CA de EPI vencido");

        for (const tipo of tipos) {
            try {
                const empresaId = tipo.empresa_id!;
                const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);

                for (const usuario of usuarios) {
                    try {
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "CA de EPI vencido",
                            `O Certificado de Aprovação (CA) do tipo de EPI "${tipo.nome}" venceu.`,
                            "EPI_ATRASADO",
                            "/epi"
                        );
                    } catch (error) {
                        log.error({ err: error, usuarioId: usuario.id, tipoId: tipo.id }, "erro ao notificar usuário sobre CA vencido");
                    }
                }

                await this.tipoRepository.marcarCaNotificado(tipo.id!, empresaId);
            } catch (error) {
                log.error({ err: error, tipoId: tipo.id }, "erro ao processar tipo na varredura de CA vencido");
            }
        }

        // ---- avisos antecipados (1 dia antes), dedup separado dos de cima ----
        const itensVencendoAmanha = await this.repo.buscarItensVencendoAmanha();
        log.info({ total: itensVencendoAmanha.length }, "varredura de itens de EPI vencendo amanhã");

        for (const item of itensVencendoAmanha) {
            try {
                const empresaId: string = item.empresa_id;
                const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);
                const identificacao = item.colaborador_matricula
                    ? `${item.colaborador_nome} (matrícula ${item.colaborador_matricula})`
                    : item.colaborador_nome;

                for (const usuario of usuarios) {
                    try {
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "Troca de EPI vence amanhã",
                            `A troca do EPI "${item.tipo_nome}" de ${identificacao} vence amanhã.`,
                            "EPI_VENCENDO",
                            "/epi"
                        );
                    } catch (error) {
                        log.error({ err: error, usuarioId: usuario.id, itemId: item.id }, "erro ao avisar antecipado de EPI vencendo");
                    }
                }

                await this.repo.marcarItemNotificadoVencendo(item.id);
            } catch (error) {
                log.error({ err: error, itemId: item.id }, "erro ao processar item na varredura antecipada de EPI");
            }
        }

        const tiposComCaVencendoAmanha = await this.tipoRepository.buscarTiposComCaVencendoAmanha();
        log.info({ total: tiposComCaVencendoAmanha.length }, "varredura de CA de EPI vencendo amanhã");

        for (const tipo of tiposComCaVencendoAmanha) {
            try {
                const empresaId = tipo.empresa_id!;
                const usuarios = await this.usuarioRepository.buscarGestoresETecnicos(empresaId);

                for (const usuario of usuarios) {
                    try {
                        await this.notificacaoSistemaService.notificar(
                            usuario.id,
                            "CA de EPI vence amanhã",
                            `O Certificado de Aprovação (CA) do tipo de EPI "${tipo.nome}" vence amanhã.`,
                            "EPI_VENCENDO",
                            "/epi"
                        );
                    } catch (error) {
                        log.error({ err: error, usuarioId: usuario.id, tipoId: tipo.id }, "erro ao avisar antecipado de CA vencendo");
                    }
                }

                await this.tipoRepository.marcarCaNotificadoVencendo(tipo.id!, empresaId);
            } catch (error) {
                log.error({ err: error, tipoId: tipo.id }, "erro ao processar tipo na varredura antecipada de CA");
            }
        }
    }
}
