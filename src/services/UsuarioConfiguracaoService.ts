import { UsuarioConfiguracaoRepository } from "../repositories/UsuarioConfiguracaoRepository";
import { EmpresaModuloRepository } from "../repositories/EmpresaModuloRepository";
import { MODULOS_OPCIONAIS } from "../modulos/catalogo";
import { invalido } from "../utils/erros";

const CHAVE_WIDGETS_DASHBOARD = "dashboard.widgets";

/**
 * Preferência pessoal de dashboard: cada gestor escolhe quais módulos
 * (dentre os que a EMPRESA contratou) aparecem no dashboard dele — um pode
 * ser de segurança do trabalho e só querer Inspeção + EPI, outro só quer
 * Manutenção. Guardado por usuário, não por empresa.
 */
export class UsuarioConfiguracaoService {

    constructor(
        private repo = new UsuarioConfiguracaoRepository(),
        private moduloRepo = new EmpresaModuloRepository()
    ) {}

    /**
     * Nunca escolheu ainda = todos os módulos contratados (mesmo
     * comportamento de antes de existir essa preferência). Se a empresa
     * cancelou um módulo que o usuário tinha marcado, ele some da lista em
     * vez de aparecer vazio ou dar erro — e se isso esvaziar tudo, volta ao
     * padrão (todos os contratados) também.
     */
    async widgetsDoDashboard(usuarioId: number, empresaId: string): Promise<string[]> {
        const contratados = await this.moduloRepo.ativos(empresaId);
        const salvo = await this.repo.buscar(usuarioId, CHAVE_WIDGETS_DASHBOARD);

        if (salvo == null) return [...contratados];

        const escolhidos = salvo.split(",").filter(Boolean);
        const validos = escolhidos.filter((m) => contratados.has(m));

        return validos.length > 0 ? validos : [...contratados];
    }

    async definirWidgetsDoDashboard(usuarioId: number, empresaId: string, modulos: string[]): Promise<string[]> {
        const unicos = [...new Set(modulos)];

        const invalidos = unicos.filter((m) => !MODULOS_OPCIONAIS.includes(m as never));
        if (invalidos.length > 0) {
            throw invalido(`Módulo inválido: ${invalidos.join(", ")}. Use um de: ${MODULOS_OPCIONAIS.join(", ")}`);
        }

        const contratados = await this.moduloRepo.ativos(empresaId);
        const naoContratados = unicos.filter((m) => !contratados.has(m));
        if (naoContratados.length > 0) {
            throw invalido(`Módulo não contratado pela empresa: ${naoContratados.join(", ")}`);
        }

        await this.repo.definir(usuarioId, CHAVE_WIDGETS_DASHBOARD, unicos.join(","));
        return unicos;
    }
}
