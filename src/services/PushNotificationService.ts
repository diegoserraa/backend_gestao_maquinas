import webpush from "web-push";

import { PushSubscriptionRepository }
from "../repositories/PushSubscriptionRepository";
import { logger } from "../config/logger";

const log = logger.child({ modulo: "push" });

webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!,
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
);

export class PushNotificationService {

    private repository =
        new PushSubscriptionRepository();

    async enviarParaUsuario(
        usuario_id: number,
        titulo: string,
        mensagem: string,
        url?: string
    ): Promise<void> {

        const subscriptions =
            await this.repository
                .listarPorUsuario(usuario_id);

        if (!subscriptions.length) {
            // comum (usuário nunca ativou push) — não é um problema, não
            // vale poluir o log em nível info/warn
            log.debug({ usuarioId: usuario_id }, "sem subscription de push");
            return;
        }

        const payload = JSON.stringify({
            title: titulo,
            body: mensagem,
            url: url ?? "/"
        });

        // em paralelo (não em série): um usuário com várias inscrições velhas
        // (celular trocado, PWA reinstalado) não pode fazer a notificação de
        // todo mundo demorar — cada envio já tem o próprio try/catch
        await Promise.allSettled(subscriptions.map(async (subscription) => {

            try {

                await webpush.sendNotification(
                    {
                        endpoint: subscription.endpoint,
                        keys: {
                            p256dh: subscription.p256dh,
                            auth: subscription.auth
                        }
                    },
                    payload
                );

                log.debug({ usuarioId: usuario_id }, "push enviado");

            } catch (error: any) {

                // 410 Gone / 404: a inscrição morreu de vez (app desinstalado,
                // dados do navegador limpos) — sem apagar, toda notificação
                // futura pra esse usuário paga de novo o custo de tentar essa
                // mesma inscrição morta, pra sempre
                if ((error?.statusCode === 410 || error?.statusCode === 404) && subscription.id) {
                    await this.repository.excluir(subscription.id, usuario_id).catch(() => undefined);
                    log.info({ usuarioId: usuario_id }, "inscrição de push expirada removida");
                } else {
                    log.error({ err: error, usuarioId: usuario_id }, "erro ao enviar push");
                }

            }

        }));

    }

}