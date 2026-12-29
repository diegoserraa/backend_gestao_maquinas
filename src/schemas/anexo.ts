import { z } from "zod";
import { inteiroPositivoOpcional } from "./comum";

export const anexoUploadSchema = z.object({
    origem: z.enum(["MAQUINA", "OS_ABERTURA", "OS_FECHAMENTO", "INSPECAO_RESPOSTA", "EPI_ENTREGA", "OS_RECIBO"]),
    maquina_id: inteiroPositivoOpcional,
    ordem_servico_id: inteiroPositivoOpcional,
    inspecao_resposta_id: inteiroPositivoOpcional,
    epi_entrega_id: inteiroPositivoOpcional,
});
