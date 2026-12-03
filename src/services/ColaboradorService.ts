import QRCode from "qrcode";
import { supabase } from "../config/supabase";
import { ColaboradorRepository } from "../repositories/ColaboradorRepository";
import { IColaborador, IColaboradorImportacao, IResultadoImportacao } from "../interfaces/Iepi";
import { baseDoFront, enderecoDeTeste, urlDoColaborador } from "../utils/urlFront";
import { ErroHttp, invalido, naoEncontrado } from "../utils/erros";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "epi" });

const TIPOS_FOTO_PERMITIDOS = ["image/jpeg", "image/png", "image/webp"];

/** Mesmo teto de MaquinaService.LIMITE_ETIQUETAS — uma folha A4 de crachás tem dezenas. */
export const LIMITE_CRACHAS = 500;

export class ColaboradorService {

    private repo = new ColaboradorRepository();

    listar(empresaId: string) {
        return this.repo.listar(empresaId);
    }

    async buscarPorId(id: number, empresaId: string): Promise<IColaborador> {
        const colaborador = await this.repo.buscarPorId(id, empresaId);
        if (!colaborador) throw naoEncontrado("Colaborador não encontrado");
        return colaborador;
    }

    criar(dados: IColaborador, empresaId: string) {
        return this.repo.criar(dados, empresaId);
    }

    importarLote(itens: IColaboradorImportacao[], empresaId: string): Promise<IResultadoImportacao> {
        return this.repo.importarLote(itens, empresaId);
    }

    async atualizar(id: number, dados: IColaborador, empresaId: string) {
        const atualizado = await this.repo.atualizar(id, dados, empresaId);
        if (!atualizado) throw naoEncontrado("Colaborador não encontrado");
        return atualizado;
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

    /**
     * Crachás com QR Code pra imprimir — mesma técnica de
     * MaquinaService.gerarEtiquetas: o QR é gerado AGORA a partir do
     * endereço configurado (FRONTEND_URL), nunca reaproveitado do cadastro.
     */
    async gerarCrachas(empresaId: string, filtro: { ids?: number[]; setor?: string }) {
        const base = baseDoFront();

        if (!base) {
            throw new ErroHttp(503, "O endereço do sistema (FRONTEND_URL) não está configurado no servidor.");
        }

        const colaboradores = await this.repo.listarParaCrachas(empresaId, filtro, LIMITE_CRACHAS + 1);

        if (colaboradores.length > LIMITE_CRACHAS) {
            throw invalido(`Muitos colaboradores de uma vez (máximo ${LIMITE_CRACHAS}). Filtre por setor.`);
        }

        if (filtro.ids && colaboradores.length === 0) throw naoEncontrado("Colaborador não encontrado");

        const itens = await Promise.all(
            colaboradores.map(async (c) => {
                const url = urlDoColaborador(base, c.id);

                return {
                    id: c.id,
                    nome: c.nome,
                    matricula: c.matricula,
                    cargo: c.cargo,
                    setor: c.setor,
                    foto_url: c.foto_url,
                    url,
                    qr: await QRCode.toDataURL(url, { errorCorrectionLevel: "H", margin: 1, width: 400 }),
                };
            })
        );

        return {
            base_url: base,
            endereco_de_teste: enderecoDeTeste(base),
            itens,
        };
    }
}
