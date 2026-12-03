import cron from "node-cron";

import { EpiEntregaService } from "../services/EpiEntregaService";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "job-epi" });

const service = new EpiEntregaService();

log.info("job de EPI vencendo carregado");

// 5 min depois do job de inspeção (45 19 * * *) de propósito, pra não
// disputar recursos no mesmo segundo.
cron.schedule(
    "50 19 * * *",
    async () => {
        try {
            await service.notificarEpiVencido();
        } catch (error) {
            log.error({ err: error }, "erro ao notificar EPI vencido");
        }
    },
    {
        timezone: "America/Sao_Paulo"
    }
);
