import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { MonitoramentoService } from "../src/services/MonitoramentoService";
import { ConfiguracaoService } from "../src/services/ConfiguracaoService";
import { criarFixture, fecharPool, limparTudo, pool, Fixture } from "./helpers/fixture";

/**
 * "Resolver alerta sozinho quando o sensor normalizar" (monitoramento.auto_finalizar_*)
 * + detecção de intermitência (monitoramento.intermitencia_*): ver catalogo.ts.
 *
 * janela_seg = 0 em todo parâmetro criado aqui -> alerta confirma já na
 * primeira leitura fora do limite (mesma convenção de automaticos.test.ts),
 * então o teste controla sozinho quando o alerta abre, sem esperar tempo real.
 */

let fx: Fixture;
const svc = new MonitoramentoService();

async function definirConfig(empresaId: string, adminId: number, chave: string, valor: string) {
  await new ConfiguracaoService().definir(empresaId, chave, valor, adminId);
}

async function novaMaquina(empresaId: string, setorId: number, abrirOsAuto: boolean): Promise<number> {
  const r = await pool.query(
    `INSERT INTO maquinas (nome, modelo, fabricante, ano, setor_id, status, empresa_id)
     VALUES ($1,'Modelo','Fab',2024,$2,'ativa',$3) RETURNING id`,
    [`__teste_auto_resolver_${Math.random().toString(36).slice(2, 9)}`, setorId, empresaId]
  );
  const maquinaId = r.rows[0].id;
  await pool.query(
    `INSERT INTO maquina_parametros
       (maquina_id, chave, unidade, minimo, atencao, alarme, janela_seg, abrir_os_auto, ativo, empresa_id)
     VALUES ($1,'temperatura','C',NULL,60,80,0,$2,true,$3)`,
    [maquinaId, abrirOsAuto, empresaId]
  );
  return maquinaId;
}

async function leitura(maquinaId: number, temperatura: number) {
  await svc.avaliarLeitura(maquinaId, { temperatura, vibracao: null, horas_ligadas: null });
}

async function buscarAlertaAberto(maquinaId: number) {
  const { rows } = await pool.query(
    `SELECT * FROM telemetria_alertas WHERE maquina_id = $1 AND chave = 'temperatura' ORDER BY id DESC LIMIT 1`,
    [maquinaId]
  );
  return rows[0];
}

async function viajarNoTempoNormalDesde(maquinaId: number, minutosAtras: number) {
  await pool.query(
    `UPDATE telemetria_alerta_estado SET normal_desde = now() - ($1 || ' minutes')::interval
     WHERE maquina_id = $2 AND chave = 'temperatura'`,
    [minutosAtras, maquinaId]
  );
}

beforeAll(async () => {
  fx = await criarFixture();
});

afterEach(async () => {
  // cada teste roda numa máquina nova, mas as configs são por empresa —
  // volta tudo pro padrão pra não vazar de um teste pro outro
  await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_ativo", "false");
  await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_minutos", "15");
  await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.intermitencia_limite_ocorrencias", "3");
  await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.intermitencia_janela_horas", "24");
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("monitoramento.auto_finalizar_ativo = false (padrão) — comportamento não muda", () => {
  it("resolve o alerta na hora que a leitura volta ao normal, sem esperar nada", async () => {
    const maquinaId = await novaMaquina(fx.A.empresaId, fx.A.setorId, false);

    await leitura(maquinaId, 95);
    expect((await buscarAlertaAberto(maquinaId)).status).toBe("aberto");

    await leitura(maquinaId, 50);
    const alerta = await buscarAlertaAberto(maquinaId);
    expect(alerta.status).toBe("resolvido");
    expect(alerta.fechado_automaticamente).toBe(false);
  });
});

describe("monitoramento.auto_finalizar_ativo = true", () => {
  it("não resolve antes do mínimo de minutos configurado, e resolve depois", async () => {
    const maquinaId = await novaMaquina(fx.A.empresaId, fx.A.setorId, false);
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_ativo", "true");
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_minutos", "5");

    await leitura(maquinaId, 95);
    await leitura(maquinaId, 50); // primeira leitura normal: só começa a contar

    expect((await buscarAlertaAberto(maquinaId)).status).toBe("aberto");

    await viajarNoTempoNormalDesde(maquinaId, 6);
    await leitura(maquinaId, 50);

    const alerta = await buscarAlertaAberto(maquinaId);
    expect(alerta.status).toBe("resolvido");
    expect(alerta.fechado_automaticamente).toBe(true);
  });

  it("reseta a contagem se a métrica piorar de novo antes de completar os minutos", async () => {
    const maquinaId = await novaMaquina(fx.A.empresaId, fx.A.setorId, false);
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_ativo", "true");
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_minutos", "5");

    await leitura(maquinaId, 95);
    await leitura(maquinaId, 50);

    const { rows: antes } = await pool.query(
      `SELECT normal_desde FROM telemetria_alerta_estado WHERE maquina_id = $1 AND chave = 'temperatura'`,
      [maquinaId]
    );
    expect(antes[0].normal_desde).not.toBeNull();

    await leitura(maquinaId, 95); // piora de novo antes de completar os 5 min

    const { rows: depois } = await pool.query(
      `SELECT normal_desde FROM telemetria_alerta_estado WHERE maquina_id = $1 AND chave = 'temperatura'`,
      [maquinaId]
    );
    expect(depois[0].normal_desde).toBeNull();
    expect((await buscarAlertaAberto(maquinaId)).status).toBe("aberto");
  });

  it("cancela a O.S. gerada automaticamente se ainda ninguém começou a atender", async () => {
    const maquinaId = await novaMaquina(fx.A.empresaId, fx.A.setorId, true);
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_ativo", "true");
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_minutos", "1");

    await leitura(maquinaId, 95);
    const alertaAberto = await buscarAlertaAberto(maquinaId);
    expect(alertaAberto.ordem_servico_id).not.toBeNull();
    expect(alertaAberto.status).toBe("convertido");

    const osAntes = await pool.query(`SELECT status FROM ordens_servico WHERE id = $1`, [alertaAberto.ordem_servico_id]);
    expect(osAntes.rows[0].status).toBe("ABERTA");

    await leitura(maquinaId, 50);
    await viajarNoTempoNormalDesde(maquinaId, 2);
    await leitura(maquinaId, 50);

    const osDepois = await pool.query(`SELECT status, motivo_cancelamento FROM ordens_servico WHERE id = $1`, [
      alertaAberto.ordem_servico_id,
    ]);
    expect(osDepois.rows[0].status).toBe("CANCELADA");
    expect(osDepois.rows[0].motivo_cancelamento).toMatch(/sensor confirmou/i);
  });

  it("NÃO toca na O.S. se um técnico já começou a atender (EM_ANDAMENTO)", async () => {
    const maquinaId = await novaMaquina(fx.A.empresaId, fx.A.setorId, true);
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_ativo", "true");
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_minutos", "1");

    await leitura(maquinaId, 95);
    const alertaAberto = await buscarAlertaAberto(maquinaId);

    await pool.query(
      `UPDATE ordens_servico SET status = 'EM_ANDAMENTO', id_tecnico = $1, data_atribuicao = now() WHERE id = $2`,
      [fx.A.tecnicoId, alertaAberto.ordem_servico_id]
    );

    await leitura(maquinaId, 50);
    await viajarNoTempoNormalDesde(maquinaId, 2);
    await leitura(maquinaId, 50);

    // o alerta resolve sozinho normalmente (mantém o status "convertido" —
    // já tinha virado O.S. — mas fica com resolvido_em preenchido)
    const alertaResolvido = await buscarAlertaAberto(maquinaId);
    expect(alertaResolvido.resolvido_em).not.toBeNull();
    expect(alertaResolvido.fechado_automaticamente).toBe(true);

    // ...mas a O.S. que um humano já começou a atender não é cancelada
    const os = await pool.query(`SELECT status FROM ordens_servico WHERE id = $1`, [alertaAberto.ordem_servico_id]);
    expect(os.rows[0].status).toBe("EM_ANDAMENTO");
  });

  it("intermitência: depois do limite de resoluções automáticas, trava aberto e avisa", async () => {
    const maquinaId = await novaMaquina(fx.A.empresaId, fx.A.setorId, false);
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_ativo", "true");
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.auto_finalizar_minutos", "1");
    await definirConfig(fx.A.empresaId, fx.A.adminId, "monitoramento.intermitencia_limite_ocorrencias", "2");

    // dois ciclos completos: abre, normaliza, resolve sozinho
    for (let i = 0; i < 2; i++) {
      await leitura(maquinaId, 95);
      await leitura(maquinaId, 50);
      await viajarNoTempoNormalDesde(maquinaId, 2);
      await leitura(maquinaId, 50);
      expect((await buscarAlertaAberto(maquinaId)).status).toBe("resolvido");
    }

    // terceiro ciclo: já bateu o limite (2) -> não resolve mais sozinho
    await leitura(maquinaId, 95);
    await leitura(maquinaId, 50);
    await viajarNoTempoNormalDesde(maquinaId, 2);
    await leitura(maquinaId, 50);

    const alerta = await buscarAlertaAberto(maquinaId);
    expect(alerta.status).toBe("aberto");
    expect(alerta.intermitente).toBe(true);

    const { rows: notifs } = await pool.query(
      `SELECT * FROM notificacoes WHERE tipo = 'MONITORAMENTO_INTERMITENTE' AND usuario_id = $1`,
      [fx.A.adminId]
    );
    expect(notifs.length).toBeGreaterThan(0);
  });
});
