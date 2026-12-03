import { supabase } from "../config/supabase";
import { ColaboradorRepository } from "../repositories/ColaboradorRepository";
import { EpiGrupoRepository } from "../repositories/EpiGrupoRepository";
import { IColaborador, IColaboradorImportacao, IResultadoImportacao } from "../interfaces/Iepi";
import { invalido, naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "epi" });

const TIPOS_FOTO_PERMITIDOS = ["image/jpeg", "image/png", "image/webp"];

export class ColaboradorService {

    private repo = new ColaboradorRepository();
    private repoGrupo = new EpiGrupoRepository();

    listar(empresaId: string) {
        return this.repo.listar(empresaId);
    }

    async buscarPorId(id: number, empresaId: string): Promise<IColaborador> {
        const colaborador = await this.repo.buscarPorId(id, empresaId);
        if (!colaborador) throw naoEncontrado("Colaborador não encontrado");
        return colaborador;
    }

    async criar(dados: IColaborador, empresaId: string) {
        await this.validarGrupo(dados.grupo_id, empresaId);
        return this.repo.criar(dados, empresaId);
    }

    importarLote(itens: IColaboradorImportacao[], empresaId: string): Promise<IResultadoImportacao> {
        return this.repo.importarLote(itens, empresaId);
    }

    async atualizar(id: number, dados: IColaborador, empresaId: string) {
        await this.validarGrupo(dados.grupo_id, empresaId);
        const atualizado = await this.repo.atualizar(id, dados, empresaId);
        if (!atualizado) throw naoEncontrado("Colaborador não encontrado");
        return atualizado;
    }

    /** Garante que o GHE informado existe e é da mesma empresa (mesmo
     * espírito da conferência de tipo_id em outros pontos do módulo). */
    private async validarGrupo(grupoId: number | null | undefined, empresaId: string): Promise<void> {
        if (grupoId == null) return;
        if (!(await this.repoGrupo.existe(grupoId, empresaId))) {
            throw invalido("Grupo (GHE) informado não existe");
        }
    }

    async alternarStatus(id: number, ativo: boolean, empresaId: string) {
        const atualizado = await this.repo.alternarStatus(id, ativo, empresaId);
        if (!atualizado) throw naoEncontrado("Colaborador não encontrado");
        return atualizado;
    }

    /**
     * Foto de perfil — diferente da assinatura da entrega (essa é mutável de
     * propósito: o colaborador pode trocar quando quiser). Caminho FIXO por
     * colaborador (`colaborador-foto/{id}.{ext}`) com upsert: trocar a foto
     * sobrescreve o arquivo anterior, sem acumular lixo no Storage.
     */
    async atualizarFoto(id: number, file: Express.Multer.File, empresaId: string) {
        const colaborador = await this.repo.buscarPorId(id, empresaId);
        if (!colaborador) throw naoEncontrado("Colaborador não encontrado");

        if (!TIPOS_FOTO_PERMITIDOS.includes(file.mimetype)) {
            throw invalido(`Tipo de arquivo não permitido: ${file.mimetype}`);
        }

        const ext = file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
        const filePath = `colaborador-foto/${id}.${ext}`;

        const { error } = await supabase.storage
            .from("attachments")
            .upload(filePath, file.buffer, { contentType: file.mimetype, upsert: true });

        if (error) {
            log.error({ err: error, filePath }, "erro ao enviar foto de colaborador pro storage");
            throw new Error(`Erro ao enviar foto: ${error.message}`);
        }

        const { data } = supabase.storage.from("attachments").getPublicUrl(filePath);
        // cache-busting: o path é fixo (upsert), então sem isso o navegador continuaria
        // mostrando a foto antiga em cache depois de trocar
        const fotoUrl = `${data.publicUrl}?v=${Date.now()}`;

        const atualizado = await this.repo.atualizarFoto(id, fotoUrl, empresaId);
        if (!atualizado) throw naoEncontrado("Colaborador não encontrado");
        return atualizado;
    }
}
