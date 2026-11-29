import cron from "node-cron";

import { InspecaoService } from "../services/InspecaoService";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "job-inspecao" });

const service = new InspecaoService();

log.info("job de inspeção vencendo carregado");

// 7 min depois do job de preventiva (38 19 * * *) de propósito, pra não
// disputar recursos no mesmo segundo.
cron.schedule(
    "45 19 * * *",
    async () => {
        try {
            await service.notificarInspecoesVencidas();
        } catch (error) {
            log.error({ err: error }, "erro ao notificar inspeções vencidas");
        }
    },
    {
        timezone: "America/Sao_Paulo"
    }
);
