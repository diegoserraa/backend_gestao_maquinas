import { ConfiguracaoRepository } from "../repositories/ConfiguracaoRepository";
import { CATALOGO_CONFIGURACOES, ORDEM_PRIORIDADE, buscarDefinicao } from "../configuracoes/catalogo";
import { invalido } from "../utils/erros";

const TTL_MS = 30_000;

/**
 * Cache em módulo (não por instância): `OrdemServicoService` e
 * `ConfiguracaoController` criam cada um o seu próprio `new
 * ConfiguracaoService()`, então um cache dentro da classe não seria
 * compartilhado entre eles — um `definir()` feito por um nunca invalidaria
 * o que o outro já tinha em memória. Mapa no módulo resolve isso: todas as
 * instâncias enxergam a mesma coisa. Guarda o mapa inteiro resolvido
 * (catálogo + salvo) por empresa — é exatamente o que `listar()` monta, e
 * o que `valorBooleano`/`valorTexto` (chamados a cada O.S. criada/iniciada/
 * finalizada, então em caminho quente) precisam consultar sem ida ao banco
 * a cada chamada.
 */
const cache = new Map<string, { valores: Record<string, string>; expiraEm: number }>();

export class ConfiguracaoService {

    private repo = new ConfiguracaoRepository();

    /** Devolve TODAS as chaves do catálogo, com o valor salvo ou o padrão —
     * nunca falta uma chave só porque a empresa nunca mexeu nela. */
    async listar(empresaId: string): Promise<Record<string, string>> {
        const noCache = cache.get(empresaId);
        if (noCache && noCache.expiraEm > Date.now()) return noCache.valores;

        const salvas = await this.repo.listar(empresaId);
        const porChave = new Map(salvas.map((s) => [s.chave, s.valor]));

        const valores: Record<string, string> = {};
        for (const def of CATALOGO_CONFIGURACOES) {
            valores[def.chave] = porChave.get(def.chave) ?? def.padrao;
        }

        cache.set(empresaId, { valores, expiraEm: Date.now() + TTL_MS });
        return valores;
    }

    async definir(empresaId: string, chave: string, valor: string, usuarioId: number): Promise<void> {
        const def = buscarDefinicao(chave);
        if (!def) throw invalido("Configuração desconhecida");

        if (def.tipo === "boolean" && valor !== "true" && valor !== "false") {
            throw invalido('Valor deve ser "true" ou "false"');
        }
        if (def.tipo === "enum" && !def.opcoes?.includes(valor)) {
            throw invalido(`Valor deve ser um de: ${def.opcoes?.join(", ")}`);
        }
        if (def.tipo === "numero") {
            const n = Number(valor);
            if (!Number.isInteger(n) || (def.min != null && n < def.min) || (def.max != null && n > def.max)) {
                throw invalido(`Valor deve ser um número inteiro entre ${def.min ?? 1} e ${def.max ?? "∞"}`);
            }
        }
        if (def.tipo === "ordem") {
            const partes = valor.split(",");
            const mesmoConjunto =
                partes.length === ORDEM_PRIORIDADE.length &&
                [...partes].sort().join(",") === [...ORDEM_PRIORIDADE].sort().join(",");
            if (!mesmoConjunto) {
                throw invalido(`Valor deve conter cada um desses, uma vez, separados por vírgula: ${ORDEM_PRIORIDADE.join(", ")}`);
            }
        }

        await this.repo.definir(empresaId, chave, valor, usuarioId);
        cache.delete(empresaId);
    }

    /** Só as 2 flags que a tela de ações da O.S. precisa (QR pra iniciar, foto
     * pra finalizar) — técnico/operador agem em O.S. mas não têm
     * "configuracoes.ver", então não podem bater em listar() (traria o
     * catálogo inteiro, inclusive configuração que não é da conta deles). */
    async regrasOrdemServico(empresaId: string): Promise<{ exigirQrIniciar: boolean; exigirFotoFinalizar: boolean; prioridadePadrao: string }> {
        const valores = await this.listar(empresaId);
        return {
            exigirQrIniciar: valores["os.exigir_qr_iniciar"] === "true",
            exigirFotoFinalizar: valores["os.exigir_foto_finalizar"] === "true",
            prioridadePadrao: valores["os.prioridade_padrao"],
        };
    }

    /** Helper pros outros serviços (ex.: OrdemServicoService) consultarem uma
     * chave sem reimplementar o fallback pro padrão do catálogo — passa pelo
     * mesmo cache de listar(), então não bate no banco a cada O.S. criada. */
    async valorBooleano(empresaId: string, chave: string): Promise<boolean> {
        const valores = await this.listar(empresaId);
        return valores[chave] === "true";
    }

    async valorTexto(empresaId: string, chave: string): Promise<string | null> {
        const valores = await this.listar(empresaId);
        return valores[chave] ?? null;
    }

    async valorInteiro(empresaId: string, chave: string): Promise<number | null> {
        const texto = await this.valorTexto(empresaId, chave);
        if (texto == null) return null;
        const n = Number(texto);
        return Number.isInteger(n) ? n : null;
    }
}
