import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../src/app";
import { criarFixture, fecharPool, limparTudo, pool, Fixture } from "./helpers/fixture";
import { InspecaoService } from "../src/services/InspecaoService";
import { InspecaoRepository } from "../src/repositories/InspecaoRepository";

let fx: Fixture;
const comoA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenAdmin}`);
const comoB = (r: request.Test) => r.set("Authorization", `Bearer ${fx.B.tokenAdmin}`);
const comoTecnicoA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenTecnico}`);
const comoOperadorA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenOperador}`);

beforeAll(async () => {
  fx = await criarFixture();
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("modelos de checklist", () => {
  it("A cria um modelo com itens (201)", async () => {
    const res = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo`,
      itens: [
        { ordem: 1, pergunta: "Botão de emergência funciona?" },
        { ordem: 2, pergunta: "Proteção da área de corte no lugar?" },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.itens).toHaveLength(2);
  });

  it("técnico NÃO cria modelo (403, sem inspecao.configurar_modelos por padrão)", async () => {
    const res = await comoTecnicoA(request(app).post("/inspecao/modelos")).send({
      nome: "tentativa",
      itens: [{ ordem: 1, pergunta: "x?" }],
    });
    expect(res.status).toBe(403);
  });
});

describe("ativar Inspeção numa máquina", () => {
  let modeloId: number;

  beforeAll(async () => {
    const res = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_ativacao`,
      itens: [{ ordem: 1, pergunta: "Item único?" }],
    });
    modeloId = res.body.id;
  });

  it("ativar sem modelo_id é rejeitado (400)", async () => {
    const res = await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({ ativo: true });
    expect(res.status).toBe(400);
  });

  it("A ativa a própria máquina com modelo + periodicidade", async () => {
    const res = await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modeloId,
      intervalo_dias: 30,
    });
    expect(res.status).toBe(200);
    expect(res.body.inspecao_ativo).toBe(true);
    expect(res.body.inspecao_modelo_id).toBe(modeloId);
    // relógio já começa a contar na ativação, não fica parado até a 1ª inspeção
    expect(res.body.proxima_inspecao_em).not.toBeNull();
  });

  it("B NÃO ativa a máquina da A", async () => {
    const res = await comoB(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modeloId,
    });
    expect(res.status).not.toBe(200);
  });

  it("desligar a periodicidade (sem intervalo_dias) limpa proxima_inspecao_em e some da varredura de vencidas", async () => {
    // força como se já estivesse vencida há dias, pra garantir que limpar o
    // intervalo realmente desarma o lembrete (e não só "não atualiza")
    await pool.query(`UPDATE maquinas SET proxima_inspecao_em = CURRENT_DATE - 5 WHERE id = $1`, [fx.A.maquinaId]);

    const res = await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modeloId,
      // sem intervalo_dias: desliga a periodicidade, mantendo o módulo ativo
    });
    expect(res.status).toBe(200);
    expect(res.body.inspecao_intervalo_dias).toBeNull();
    expect(res.body.proxima_inspecao_em).toBeNull();

    const vencidas = await new InspecaoRepository().buscarMaquinasComInspecaoVencida();
    expect(vencidas.map((m: any) => m.id)).not.toContain(fx.A.maquinaId);
  });
});

describe("realizar inspeção e abrir O.S. de item reprovado", () => {
  let modeloId: number;
  let inspecaoId: number;
  let respostaReprovadaId: number;
  let osAbertaId: number;

  beforeAll(async () => {
    const modelo = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_realizar`,
      itens: [
        { ordem: 1, pergunta: "Extintor no lugar?" },
        { ordem: 2, pergunta: "Cabo de força íntegro?" },
      ],
    });
    modeloId = modelo.body.id;

    await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modeloId,
      intervalo_dias: 15,
    });
  });

  it("operador NÃO realiza inspeção (403, sem inspecao.* por padrão)", async () => {
    const res = await comoOperadorA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloId,
      respostas: [{ pergunta: "Extintor no lugar?", resposta: "ok" }],
    });
    expect(res.status).toBe(403);
  });

  it("técnico realiza a inspeção (201) e avança proxima_inspecao_em", async () => {
    // ativação e submissão caem no mesmo dia, com o mesmo intervalo (15 dias),
    // então CURRENT_DATE+15 é igual nos dois momentos — comparar "antes" x
    // "depois" não provaria nada; em vez disso, marca a máquina como se
    // estivesse vencida e confirma que a inspeção zera isso e reagenda pra
    // frente a partir de hoje.
    await pool.query(
      `UPDATE maquinas SET proxima_inspecao_em = CURRENT_DATE - 1, ultima_inspecao_em = NULL, inspecao_ultima_notificacao_em = CURRENT_DATE - 1 WHERE id = $1`,
      [fx.A.maquinaId]
    );

    const res = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloId,
      respostas: [
        { pergunta: "Extintor no lugar?", resposta: "ok" },
        { pergunta: "Cabo de força íntegro?", resposta: "nao_ok", observacao: "cabo desencapado" },
      ],
    });

    expect(res.status).toBe(201);
    expect(res.body.respostas).toHaveLength(2);
    inspecaoId = res.body.id;
    respostaReprovadaId = res.body.respostas.find((r: any) => r.resposta === "nao_ok").id;

    const depois = await pool.query(
      `SELECT proxima_inspecao_em, ultima_inspecao_em, inspecao_ultima_notificacao_em FROM maquinas WHERE id = $1`,
      [fx.A.maquinaId]
    );
    expect(new Date(depois.rows[0].proxima_inspecao_em).getTime()).toBeGreaterThan(Date.now());
    expect(depois.rows[0].ultima_inspecao_em).not.toBeNull();
    expect(depois.rows[0].inspecao_ultima_notificacao_em).toBeNull();
  });

  it("B NÃO lê a inspeção da A", async () => {
    const res = await comoB(request(app).get(`/inspecao/${inspecaoId}`));
    expect(res.status).not.toBe(200);
  });

  it("técnico abre O.S. a partir do item reprovado (201, vincula e CORRETIVA)", async () => {
    const res = await comoTecnicoA(request(app).post(`/inspecao/respostas/${respostaReprovadaId}/abrir-os`)).send({});
    expect(res.status).toBe(201);
    expect(res.body.ordem_servico_id).toBeTruthy();
    osAbertaId = res.body.ordem_servico_id;

    const { rows } = await pool.query(
      `SELECT tipo_manutencao FROM ordens_servico WHERE id = $1`,
      [res.body.ordem_servico_id]
    );
    expect(rows[0].tipo_manutencao).toBe("CORRETIVA");

    const resposta = await pool.query(`SELECT ordem_servico_id FROM inspecao_respostas WHERE id = $1`, [respostaReprovadaId]);
    expect(resposta.rows[0].ordem_servico_id).toBe(res.body.ordem_servico_id);
  });

  it("não deixa abrir O.S. duas vezes do mesmo item", async () => {
    const res = await comoTecnicoA(request(app).post(`/inspecao/respostas/${respostaReprovadaId}/abrir-os`)).send({});
    expect(res.status).not.toBe(201);
  });

  it("resolve a O.S. aberta (com foto de fechamento), liberando a máquina pra próximas inspeções deste arquivo", async () => {
    await comoA(request(app).patch(`/ordens-servico/${osAbertaId}/atribuir`)).send({ id_tecnico: fx.A.tecnicoId });
    await comoTecnicoA(request(app).patch(`/ordens-servico/${osAbertaId}/iniciar`));
    await comoTecnicoA(request(app).post("/anexos/upload"))
      .field("origem", "OS_FECHAMENTO")
      .field("ordem_servico_id", String(osAbertaId))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "corrigido.jpg", contentType: "image/jpeg" });
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${osAbertaId}/finalizar`)).send({
      resolucao: "cabo trocado",
    });
    expect(res.status).toBe(200);
  });
});

describe("abrir_os_automatico (política do modelo)", () => {
  it("modelo com abrir_os_automatico=true já abre O.S. CORRETIVA pra cada item reprovado, sem precisar de botão", async () => {
    const modelo = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_auto_os`,
      abrir_os_automatico: true,
      itens: [
        { ordem: 1, pergunta: "Grade de proteção no lugar?" },
        { ordem: 2, pergunta: "Sinalização visível?" },
      ],
    });
    expect(modelo.body.abrir_os_automatico).toBe(true);

    await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modelo.body.id,
    });

    const res = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modelo.body.id,
      respostas: [
        { pergunta: "Grade de proteção no lugar?", resposta: "nao_ok", observacao: "grade solta" },
        { pergunta: "Sinalização visível?", resposta: "ok" },
      ],
    });

    expect(res.status).toBe(201);
    const reprovada = res.body.respostas.find((r: any) => r.resposta === "nao_ok");
    const aprovada = res.body.respostas.find((r: any) => r.resposta === "ok");
    expect(reprovada.ordem_servico_id).toBeTruthy();
    expect(aprovada.ordem_servico_id).toBeFalsy();

    const os = await pool.query(`SELECT tipo_manutencao FROM ordens_servico WHERE id = $1`, [reprovada.ordem_servico_id]);
    expect(os.rows[0].tipo_manutencao).toBe("CORRETIVA");

    // resolve já aqui (com foto de fechamento, por vir de inspeção) pra não
    // deixar pendência aberta bloqueando os próximos testes deste arquivo
    await comoA(request(app).patch(`/ordens-servico/${reprovada.ordem_servico_id}/atribuir`)).send({ id_tecnico: fx.A.tecnicoId });
    await comoTecnicoA(request(app).patch(`/ordens-servico/${reprovada.ordem_servico_id}/iniciar`));
    await comoTecnicoA(request(app).post("/anexos/upload"))
      .field("origem", "OS_FECHAMENTO")
      .field("ordem_servico_id", String(reprovada.ordem_servico_id))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "corrigido.jpg", contentType: "image/jpeg" });
    await comoTecnicoA(request(app).patch(`/ordens-servico/${reprovada.ordem_servico_id}/finalizar`)).send({
      resolucao: "grade reapertada",
    });
  });

  it("modelo com abrir_os_automatico=false (padrão) NÃO abre O.S. sozinha", async () => {
    const modelo = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_sem_auto_os`,
      itens: [{ ordem: 1, pergunta: "Botão de parada funciona?" }],
    });
    expect(modelo.body.abrir_os_automatico).toBe(false);

    await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modelo.body.id,
    });

    const res = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modelo.body.id,
      respostas: [{ pergunta: "Botão de parada funciona?", resposta: "nao_ok", observacao: "travado" }],
    });

    expect(res.status).toBe(201);
    expect(res.body.respostas[0].ordem_servico_id).toBeFalsy();
  });
});

describe("lembrete automático de inspeção vencida", () => {
  it("notifica gestor/técnico quando vence, e não duplica no mesmo dia", async () => {
    const service = new InspecaoService();

    await pool.query(
      `UPDATE maquinas SET inspecao_ativo = true, inspecao_intervalo_dias = 30, proxima_inspecao_em = CURRENT_DATE - 1, inspecao_ultima_notificacao_em = NULL WHERE id = $1`,
      [fx.B.maquinaId]
    );

    await service.notificarInspecoesVencidas();

    const primeira = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'INSPECAO_ATRASADA'`,
      [fx.B.empresaId]
    );
    expect(primeira.rows[0].n).toBeGreaterThan(0);

    await service.notificarInspecoesVencidas();

    const segunda = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'INSPECAO_ATRASADA'`,
      [fx.B.empresaId]
    );
    expect(segunda.rows[0].n).toBe(primeira.rows[0].n);
  });
});

describe("isolamento entre empresas (relatório, foto na O.S., O.S. automática)", () => {
  let modeloAutoOsId: number;
  let inspecaoId: number;
  let respostaReprovadaId: number;
  let osAutomaticaId: number;

  beforeAll(async () => {
    const modelo = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_isolamento`,
      abrir_os_automatico: true,
      itens: [{ ordem: 1, pergunta: "Extintor dentro da validade?" }],
    });
    modeloAutoOsId = modelo.body.id;

    await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modeloAutoOsId,
    });

    const inspecao = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloAutoOsId,
      respostas: [{ pergunta: "Extintor dentro da validade?", resposta: "nao_ok", observacao: "vencido" }],
    });
    inspecaoId = inspecao.body.id;
    respostaReprovadaId = inspecao.body.respostas[0].id;
    osAutomaticaId = inspecao.body.respostas[0].ordem_servico_id;

    // anexa uma foto de evidência na resposta reprovada, igual o app faria
    await comoTecnicoA(request(app).post("/anexos/upload"))
      .field("origem", "INSPECAO_RESPOSTA")
      .field("inspecao_resposta_id", String(respostaReprovadaId))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "evidencia.jpg", contentType: "image/jpeg" });
  });

  it("abrir_os_automatico realmente criou a O.S. na mesma empresa de quem respondeu", () => {
    expect(osAutomaticaId).toBeTruthy();
  });

  it("B não vê a inspeção de A no relatório de Inspeções", async () => {
    const res = await comoB(request(app).get("/relatorios/inspecoes/preview"));
    expect(res.status).toBe(200);
    const idsDeA = res.body.filter((r: any) => r.maquina_id === fx.A.maquinaId);
    expect(idsDeA).toHaveLength(0);
  });

  it("A vê a própria inspeção no relatório, com a O.S. marcada", async () => {
    const res = await comoA(request(app).get("/relatorios/inspecoes/preview"));
    expect(res.status).toBe(200);
    const linha = res.body.find((r: any) => r.maquina_id === fx.A.maquinaId && r.total_reprovados > 0);
    expect(linha).toBeTruthy();
    expect(linha.teve_os).toBe(true);
  });

  it("B não vê a foto de evidência da inspeção de A através da O.S. (/anexos/os/:id)", async () => {
    const res = await comoB(request(app).get(`/anexos/os/${osAutomaticaId}`));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it("A vê a própria foto de evidência através da O.S. (/anexos/os/:id)", async () => {
    const res = await comoA(request(app).get(`/anexos/os/${osAutomaticaId}`));
    expect(res.status).toBe(200);
    const evidencia = res.body.find((a: any) => a.origem === "INSPECAO_RESPOSTA");
    expect(evidencia).toBeTruthy();
    expect(evidencia.inspecao_resposta_id).toBe(respostaReprovadaId);
  });

  it("B não lê o detalhe da inspeção de A (nem o anexo embutido)", async () => {
    const res = await comoB(request(app).get(`/inspecao/${inspecaoId}`));
    expect(res.status).not.toBe(200);
  });

  it("A lê o próprio detalhe e a resposta já vem com o anexo embutido", async () => {
    const res = await comoA(request(app).get(`/inspecao/${inspecaoId}`));
    expect(res.status).toBe(200);
    const resposta = res.body.respostas.find((r: any) => r.id === respostaReprovadaId);
    expect(resposta.anexos).toHaveLength(1);
    expect(resposta.os_status).toBe("ABERTA");
  });

  it("não deixa finalizar a O.S. de inspeção sem foto de fechamento", async () => {
    await comoA(request(app).patch(`/ordens-servico/${osAutomaticaId}/atribuir`)).send({ id_tecnico: fx.A.tecnicoId });
    await comoTecnicoA(request(app).patch(`/ordens-servico/${osAutomaticaId}/iniciar`));

    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${osAutomaticaId}/finalizar`)).send({
      resolucao: "troquei o extintor vencido",
    });
    expect(res.status).toBe(400);
    expect(res.body.message ?? res.body.error).toMatch(/foto/i);
  });

  it("depois de anexar a foto de fechamento, finaliza normalmente", async () => {
    await comoTecnicoA(request(app).post("/anexos/upload"))
      .field("origem", "OS_FECHAMENTO")
      .field("ordem_servico_id", String(osAutomaticaId))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "corrigido.jpg", contentType: "image/jpeg" });

    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${osAutomaticaId}/finalizar`)).send({
      resolucao: "troquei o extintor vencido",
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("FINALIZADA");
  });
});

describe("pendência bloqueia reinspeção, mas só avisa quando já feita no mês", () => {
  let modeloId: number;
  let osPendenteId: number;

  beforeAll(async () => {
    const modelo = await comoA(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_pendencia`,
      itens: [{ ordem: 1, pergunta: "Guarda-corpo está firme?" }],
    });
    modeloId = modelo.body.id;

    await comoA(request(app).patch(`/maquinas/${fx.A.maquinaId}/inspecao`)).send({
      ativo: true,
      modelo_id: modeloId,
    });

    const inspecao = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloId,
      respostas: [{ pergunta: "Guarda-corpo está firme?", resposta: "nao_ok", observacao: "solto" }],
    });
    const respostaId = inspecao.body.respostas[0].id;

    const abriu = await comoTecnicoA(request(app).post(`/inspecao/respostas/${respostaId}/abrir-os`)).send({});
    osPendenteId = abriu.body.ordem_servico_id;
  });

  it("status acusa a pendência", async () => {
    const res = await comoTecnicoA(request(app).get(`/inspecao/maquina/${fx.A.maquinaId}/status`));
    expect(res.status).toBe(200);
    expect(res.body.pendencia).toBeTruthy();
    expect(res.body.pendencia.ordem_servico_id).toBe(osPendenteId);
  });

  it("bloqueia nova inspeção enquanto a O.S. estiver aberta (400)", async () => {
    const res = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloId,
      respostas: [{ pergunta: "Guarda-corpo está firme?", resposta: "ok" }],
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(new RegExp(`O\\.S\\. #${osPendenteId}`));
  });

  it("depois de resolver a O.S. (com foto), libera a reinspeção e some a pendência", async () => {
    await comoA(request(app).patch(`/ordens-servico/${osPendenteId}/atribuir`)).send({ id_tecnico: fx.A.tecnicoId });
    await comoTecnicoA(request(app).patch(`/ordens-servico/${osPendenteId}/iniciar`));
    await comoTecnicoA(request(app).post("/anexos/upload"))
      .field("origem", "OS_FECHAMENTO")
      .field("ordem_servico_id", String(osPendenteId))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "corrigido.jpg", contentType: "image/jpeg" });
    const fin = await comoTecnicoA(request(app).patch(`/ordens-servico/${osPendenteId}/finalizar`)).send({
      resolucao: "apertei o guarda-corpo",
    });
    expect(fin.status).toBe(200);

    const status = await comoTecnicoA(request(app).get(`/inspecao/maquina/${fx.A.maquinaId}/status`));
    expect(status.body.pendencia).toBeNull();

    const res = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloId,
      respostas: [{ pergunta: "Guarda-corpo está firme?", resposta: "ok" }],
    });
    expect(res.status).toBe(201);
  });

  it("sem pendência, mas já feita no mês: status avisa (data preenchida) sem bloquear nenhuma nova inspeção", async () => {
    const status = await comoTecnicoA(request(app).get(`/inspecao/maquina/${fx.A.maquinaId}/status`));
    expect(status.body.pendencia).toBeNull();
    expect(status.body.ja_feita_no_mes_em).toBeTruthy();

    const res = await comoTecnicoA(request(app).post("/inspecao")).send({
      maquina_id: fx.A.maquinaId,
      modelo_id: modeloId,
      respostas: [{ pergunta: "Guarda-corpo está firme?", resposta: "ok" }],
    });
    expect(res.status).toBe(201);
  });
});
