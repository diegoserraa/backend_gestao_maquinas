import cron from "node-cron";

import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";

import { SlaOrdemServicoService } from "../services/SlaOrdemServicoService";
import { NotificacaoSistemaService } from "../services/notificacaoSistemaService";

import { NotificacaoService } from "../services/NotificacaoService";
import { PushNotificationService } from "../services/PushNotificationService";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "job-sla-os" });

const ordemServicoRepository = new OrdemServicoRepository();
const usuarioRepository = new UsuarioRepository();

const notificacaoSistemaService = new NotificacaoSistemaService(
    new NotificacaoService(),
    new PushNotificationService()
);

const service = new SlaOrdemServicoService(
    ordemServicoRepository,
    usuarioRepository,
    notificacaoSistemaService
);

log.info("job de SLA de O.S. carregado");

// Granularidade mínima do "relógio" — cada empresa configura de quantos em
// quantos minutos quer ser checada (os.sla_intervalo_verificacao_minutos);
// é o service (executarAgendado) quem decide, por empresa, se já passou
// tempo suficiente desde a última checagem.
cron.schedule(
    "*/5 * * * *",
    async () => {

        try {

            await service.executarAgendado();

        } catch (error) {

            log.error({ err: error }, "erro na varredura de SLA de O.S.");

        }

    },
    {
        timezone: "America/Sao_Paulo"
    }
);
