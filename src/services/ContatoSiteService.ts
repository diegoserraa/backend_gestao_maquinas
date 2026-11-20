import { ContatoSiteRepository } from "../repositories/ContatoSiteRepository";
import { INovoContatoSite } from "../interfaces/IContatoSite";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "contato-site" });

export class ContatoSiteService {

    private repository = new ContatoSiteRepository();

    async criar(dados: INovoContatoSite) {
        const criado = await this.repository.criar(dados);
        log.info({ id: criado.id, origem: dados.origem }, "novo contato pelo site");
        return criado;
    }

    listar() {
        return this.repository.listar();
    }

    async marcarComoLido(id: number, lido: boolean) {
        const atualizado = await this.repository.marcarComoLido(id, lido);
        if (!atualizado) throw new Error("Contato não encontrado");
        return atualizado;
    }
}
