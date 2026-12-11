/**
 * Módulos vendáveis — o que o dono do sistema liga/desliga por empresa no
 * painel admin. Todos são opcionais, inclusive Manutenção ("os") — uma
 * empresa pode querer só EPI ou só Monitoramento, por exemplo. Quando um
 * módulo é desligado, qualquer permissão de OUTRO módulo que dependa dele
 * (ex.: "inspecao.abrir_os" precisa de "os.criar") cai em cascata — ver
 * `podar()` em permissoes/catalogo.ts, chamado logo depois do filtro por
 * módulo em PermissaoService.
 */
export const MODULOS_OPCIONAIS = ["os", "monitoramento", "inspecao", "epi"] as const;

export type ModuloOpcional = (typeof MODULOS_OPCIONAIS)[number];

export const ehModuloOpcionalValido = (valor: string): valor is ModuloOpcional =>
    (MODULOS_OPCIONAIS as readonly string[]).includes(valor);
