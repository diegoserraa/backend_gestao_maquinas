import cron from "node-cron";

import { MaquinaRepository } from "../repositories/MaquinaRepository";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";

import { ManutencaoPreventivaService } from "../services/ManutencaoPreventivaService";
import { NotificacaoSistemaService } from "../services/notificacaoSistemaService";

import { NotificacaoService } from "../services/NotificacaoService";
import { PushNotificationService } from "../services/PushNotificationService";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "job-preventiva" });

const maquinaRepository =
    new MaquinaRepository();

const ordemServicoRepository =
    new OrdemServicoRepository();

const usuarioRepository =
    new UsuarioRepository();


const notificacaoService =
    new NotificacaoService();

const pushNotificationService =
    new PushNotificationService();


const notificacaoSistemaService =
    new NotificacaoSistemaService(
        notificacaoService,
        pushNotificationService
    );


const service =
    new ManutencaoPreventivaService(
        maquinaRepository,
        ordemServicoRepository,
        usuarioRepository,
        notificacaoSistemaService
    );


log.info("job de manutenção preventiva carregado");

// Cada empresa escolhe seu próprio horário (Configurações > Manutenção,
// "os.preventiva_hora_execucao") — então o job "acorda" com frequência, e é
// o service (executarAgendado) quem decide, por empresa, se já é a vez dela.
cron.schedule(
    "*/5 * * * *",
    async()=>{

        try{

            await service.executarAgendado();

        }catch(error){

            log.error({ err: error }, "erro na varredura agendada de preventivas");

        }

    },
    {
        timezone:"America/Sao_Paulo"
    }
);