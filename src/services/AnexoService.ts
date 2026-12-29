import { supabase } from "../config/supabase";
import { AnexoRepository } from "../repositories/AnexoRepository";
import { MaquinaRepository } from "../repositories/MaquinaRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { InspecaoRepository } from "../repositories/InspecaoRepository";
import { EpiEntregaRepository } from "../repositories/EpiEntregaRepository";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "anexo" });

export class AnexoService {
    private repository = new AnexoRepository();
    private maquinaRepository = new MaquinaRepository();
    private ordemServicoRepository = new OrdemServicoRepository();
    private inspecaoRepository = new InspecaoRepository();
    private epiEntregaRepository = new EpiEntregaRepository();

    // o anexo só pode apontar pra máquina/O.S./resposta de inspeção/ficha de EPI da mesma empresa
    private async validarAlvo(
        dados: { maquina_id?: number; ordem_servico_id?: number; inspecao_resposta_id?: number; epi_entrega_id?: number },
        empresaId: string
    ) {
        if (dados.maquina_id != null) {
            const m = await this.maquinaRepository.buscarPorId(Number(dados.maquina_id), empresaId);
            if (!m) throw new Error("Máquina não encontrada");
        }

        if (dados.ordem_servico_id != null) {
            const os = await this.ordemServicoRepository.buscarPorId(Number(dados.ordem_servico_id), empresaId);
            if (!os) throw new Error("Ordem de serviço não encontrada");
        }

        if (dados.inspecao_resposta_id != null) {
            const resposta = await this.inspecaoRepository.buscarResposta(Number(dados.inspecao_resposta_id), empresaId);
            if (!resposta) throw new Error("Resposta de inspeção não encontrada");
        }

        if (dados.epi_entrega_id != null) {
            const entrega = await this.epiEntregaRepository.buscarPorId(Number(dados.epi_entrega_id), empresaId);
            if (!entrega) throw new Error("Ficha de EPI não encontrada");
        }
    }

    private montarPasta(origem: string, dados: any) {
        switch (origem) {
            case "MAQUINA":
                return `maquina/${dados.maquina_id}`;

            case "OS_ABERTURA":
                return `os-abertura/${dados.ordem_servico_id}`;

            case "OS_FECHAMENTO":
                return `os-fechamento/${dados.ordem_servico_id}`;

            case "INSPECAO_RESPOSTA":
                return `inspecao-resposta/${dados.inspecao_resposta_id}`;

            case "EPI_ENTREGA":
                return `epi-entrega/${dados.epi_entrega_id}`;

            case "OS_RECIBO":
                return `os-recibo/${dados.ordem_servico_id}`;

            default:
                throw new Error("Origem inválida");
        }
    }

    async buscarPorId(id: number, empresaId: string) {
        const anexo = await this.repository.buscarPorId(id, empresaId);

        if (!anexo) {
            throw new Error("Anexo não encontrado");
        }

        return anexo;
    }

    async upload(
        dados: {
            maquina_id?: number;
            ordem_servico_id?: number;
            inspecao_resposta_id?: number;
            epi_entrega_id?: number;
            origem: "MAQUINA" | "OS_ABERTURA" | "OS_FECHAMENTO" | "INSPECAO_RESPOSTA" | "EPI_ENTREGA" | "OS_RECIBO";
        },
        file: Express.Multer.File,
        empresaId: string
    ) {
        const permitidos = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf",

            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",

            "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ];

        if (!permitidos.includes(file.mimetype)) {
            log.warn({ mimetype: file.mimetype, originalname: file.originalname, origem: dados.origem }, "upload rejeitado: tipo de arquivo não permitido");
            throw new Error(`Tipo de arquivo não permitido: ${file.mimetype}`);
        }

        await this.validarAlvo(dados, empresaId);

        const ext = file.originalname.split(".").pop();

        const fileName = `${Date.now()}-${Math.random()
            .toString(36)
            .substring(2)}.${ext}`;

        const pasta = this.montarPasta(dados.origem, dados);

        const filePath = `${pasta}/${fileName}`;

        const { error } = await supabase.storage
            .from("attachments")
            .upload(filePath, file.buffer, {
                contentType: file.mimetype
            });

        if (error) {
            // antes isso descartava a mensagem real do Supabase Storage (mime
            // bloqueado no bucket, payload grande demais, policy de RLS etc.)
            // e trocava por um genérico — impossível diagnosticar de fora
            log.error({ err: error, filePath, mimetype: file.mimetype, tamanho: file.buffer.length }, "erro ao enviar arquivo pro storage");
            throw new Error(`Erro ao enviar arquivo: ${error.message}`);
        }

        const { data } = supabase.storage
            .from("attachments")
            .getPublicUrl(filePath);

        return this.repository.criar({
            maquina_id: dados.maquina_id ?? null,
            ordem_servico_id: dados.ordem_servico_id ?? null,
            inspecao_resposta_id: dados.inspecao_resposta_id ?? null,
            epi_entrega_id: dados.epi_entrega_id ?? null,

            nome_arquivo: file.originalname,
            caminho_arquivo: filePath,
            url_arquivo: data.publicUrl,
            tipo_arquivo: file.mimetype,

            origem: dados.origem
        }, empresaId);
    }

    async listarPorMaquina(maquinaId: number, empresaId: string) {
        return this.repository.listarPorMaquina(maquinaId, empresaId);
    }

    async listarPorOS(osId: number, empresaId: string) {
        return this.repository.listarPorOS(osId, empresaId);
    }

    async excluir(id: number, empresaId: string) {
        const anexo = await this.repository.buscarPorId(id, empresaId);

        if (!anexo) {
            throw new Error("Anexo não encontrado");
        }

        const { error } = await supabase.storage
            .from("attachments")
            .remove([anexo.caminho_arquivo]);

        if (error) {
            throw new Error("Erro ao remover arquivo do bucket");
        }

        await this.repository.excluir(id, empresaId);
    }
}