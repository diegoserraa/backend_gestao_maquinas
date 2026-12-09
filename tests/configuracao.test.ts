import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { criarFixture, criarUsuarioTeste, fecharPool, limparTudo, pool, Fixture } from "./helpers/fixture";

/**
 * Módulo "Configurações" (etapa 1: Manutenção) — CRUD das chaves por
 * empresa, e os dois comportamentos que elas acionam na O.S.: exigir leitura
 * do QR da máquina pra iniciar o atendimento, e exigir foto pra finalizar
 * qualquer O.S. (não só as que vieram de inspeção reprovada). Também a
 * prioridade padrão sugerida em nova O.S.
 */

let fx: Fixture;

const comoGestorA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenGestor}`);
const comoTecnicoA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenTecnico}`);
const comoGestorB = (r: request.Test) => r.set("Authorization", `Bearer ${fx.B.tokenGestor}`);

async function novaOS(
  status = "ATRIBUIDA",
  tecnicoId: number | null = null,
  maquinaId?: number,
  prioridade = "ALTA"
): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO ordens_servico
       (maquina_id, descricao, status, tipo_manutencao, prioridade, data_abertura, data_inicio_atendimento,
        id_solicitante, id_tecnico, id_atribuido_por, empresa_id)
     VALUES ($1,$2,$3::varchar,'CORRETIVA',$4, NOW(), CASE WHEN $3::varchar = 'EM_ANDAMENTO' THEN NOW() ELSE NULL END, $5, $6, $7, $8)
     RETURNING id`,
    [
      maquinaId ?? fx.A.maquinaId,
      `${fx.A.marcador}_os_config`,
      status,
      prioridade,
      fx.A.adminId,
      tecnicoId,
      tecnicoId ? fx.A.gestorId : null,
      fx.A.empresaId,
    ]
  );
  return rows[0].id;
}

async function anexarFotoFechamento(osId: number) {
  await pool.query(
    `INSERT INTO anexos (ordem_servico_id, nome_arquivo, caminho_arquivo, url_arquivo, tipo_arquivo, origem, empresa_id)
     VALUES ($1, 'foto.jpg', 'foto.jpg', 'https://exemplo.com/foto.jpg', 'image/jpeg', 'OS_FECHAMENTO', $2)`,
    [osId, fx.A.empresaId]
  );
}

async function definir(chave: string, valor: string, como = comoGestorA) {
  return como(request(app).put(`/configuracoes/${chave}`)).send({ valor });
}

beforeAll(async () => {
  fx = await criarFixture();
});

afterEach(async () => {
  // volta tudo pro padrão entre testes, pra um não vazar efeito no outro
  await definir("os.exigir_qr_iniciar", "false");
  await definir("os.exigir_foto_finalizar", "false");
  await definir("os.prioridade_padrao", "MEDIA");
  await definir("os.limite_os_por_tecnico", "5");
  await definir("os.exigir_ordem_prioridade", "false");
  await definir("os.ordem_prioridade", "CRITICA,ALTA,MEDIA,BAIXA");
  await definir("os.sla_horas_critica", "1");
  await definir("os.sla_horas_alta", "4");
  await definir("os.sla_horas_media", "24");
  await definir("os.sla_horas_baixa", "72");
  await definir("os.sla_intervalo_verificacao_minutos", "15");
  await definir("os.preventiva_hora_execucao", "19");
  await definir("monitoramento.auto_finalizar_ativo", "false");
  await definir("monitoramento.auto_finalizar_minutos", "15");
  await definir("monitoramento.intermitencia_limite_ocorrencias", "3");
  await definir("monitoramento.intermitencia_janela_horas", "24");
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("GET /configuracoes", () => {
  it("devolve o valor padrão do catálogo quando a empresa nunca salvou nada", async () => {
    const res = await comoGestorB(request(app).get("/configuracoes"));
    expect(res.status).toBe(200);
    expect(res.body["os.exigir_qr_iniciar"]).toBe("false");
    expect(res.body["os.exigir_foto_finalizar"]).toBe("false");
    expect(res.body["os.prioridade_padrao"]).toBe("MEDIA");
    expect(res.body["os.limite_os_por_tecnico"]).toBe("5");
    expect(res.body["os.exigir_ordem_prioridade"]).toBe("false");
    expect(res.body["os.ordem_prioridade"]).toBe("CRITICA,ALTA,MEDIA,BAIXA");
    expect(res.body["os.sla_horas_critica"]).toBe("1");
    expect(res.body["os.sla_horas_alta"]).toBe("4");
    expect(res.body["os.sla_horas_media"]).toBe("24");
    expect(res.body["os.sla_horas_baixa"]).toBe("72");
    expect(res.body["os.sla_intervalo_verificacao_minutos"]).toBe("15");
    expect(res.body["os.preventiva_hora_execucao"]).toBe("19");
    expect(res.body["monitoramento.auto_finalizar_ativo"]).toBe("false");
    expect(res.body["monitoramento.auto_finalizar_minutos"]).toBe("15");
    expect(res.body["monitoramento.intermitencia_limite_ocorrencias"]).toBe("3");
    expect(res.body["monitoramento.intermitencia_janela_horas"]).toBe("24");
  });

  it("técnico sem permissão recebe 403", async () => {
    const res = await comoTecnicoA(request(app).get("/configuracoes"));
    expect(res.status).toBe(403);
  });
});

describe("PUT /configuracoes/:chave", () => {
  it("gestor salva um valor booleano e o GET subsequente reflete", async () => {
    const put = await definir("os.exigir_foto_finalizar", "true");
    expect(put.status).toBe(204);

    const get = await comoGestorA(request(app).get("/configuracoes"));
    expect(get.body["os.exigir_foto_finalizar"]).toBe("true");
  });

  it("rejeita valor fora do enum", async () => {
    const res = await definir("os.prioridade_padrao", "URGENTISSIMA");
    expect(res.status).toBe(400);
  });

  it("rejeita valor não-booleano numa chave boolean", async () => {
    const res = await definir("os.exigir_qr_iniciar", "talvez");
    expect(res.status).toBe(400);
  });

  it("rejeita valor não-inteiro numa chave numero", async () => {
    const res = await definir("os.limite_os_por_tecnico", "abc");
    expect(res.status).toBe(400);
  });

  it("rejeita valor fora do intervalo numa chave numero", async () => {
    const res = await definir("os.limite_os_por_tecnico", "0");
    expect(res.status).toBe(400);
  });

  it("aceita um inteiro válido numa chave numero", async () => {
    const res = await definir("os.limite_os_por_tecnico", "3");
    expect(res.status).toBe(204);
  });

  it("rejeita ordem de prioridade com nível faltando", async () => {
    const res = await definir("os.ordem_prioridade", "CRITICA,ALTA,MEDIA");
    expect(res.status).toBe(400);
  });

  it("rejeita ordem de prioridade com nível repetido", async () => {
    const res = await definir("os.ordem_prioridade", "CRITICA,CRITICA,ALTA,BAIXA");
    expect(res.status).toBe(400);
  });

  it("rejeita ordem de prioridade com nível desconhecido", async () => {
    const res = await definir("os.ordem_prioridade", "CRITICA,ALTA,MEDIA,URGENTISSIMA");
    expect(res.status).toBe(400);
  });

  it("aceita uma ordem de prioridade customizada (mesmos 4 níveis, qualquer ordem)", async () => {
    const res = await definir("os.ordem_prioridade", "BAIXA,MEDIA,ALTA,CRITICA");
    expect(res.status).toBe(204);
  });

  it("rejeita intervalo de verificação do SLA abaixo do mínimo (5)", async () => {
    const res = await definir("os.sla_intervalo_verificacao_minutos", "1");
    expect(res.status).toBe(400);
  });

  it("rejeita hora de preventiva fora de 0-23", async () => {
    const res = await definir("os.preventiva_hora_execucao", "24");
    expect(res.status).toBe(400);
  });

  it("aceita hora de preventiva no limite (23)", async () => {
    const res = await definir("os.preventiva_hora_execucao", "23");
    expect(res.status).toBe(204);
  });

  it("aceita ligar monitoramento.auto_finalizar_ativo", async () => {
    const res = await definir("monitoramento.auto_finalizar_ativo", "true");
    expect(res.status).toBe(204);
  });

  it("rejeita monitoramento.auto_finalizar_minutos abaixo do mínimo (1)", async () => {
    const res = await definir("monitoramento.auto_finalizar_minutos", "0");
    expect(res.status).toBe(400);
  });

  it("rejeita monitoramento.intermitencia_limite_ocorrencias acima do máximo (50)", async () => {
    const res = await definir("monitoramento.intermitencia_limite_ocorrencias", "51");
    expect(res.status).toBe(400);
  });

  it("rejeita chave desconhecida", async () => {
    const res = await definir("os.chave_que_nao_existe", "true");
    expect(res.status).toBe(400);
  });

  it("técnico sem permissão recebe 403 ao tentar salvar", async () => {
    const res = await definir("os.exigir_foto_finalizar", "true", comoTecnicoA);
    expect(res.status).toBe(403);
  });

  it("isolamento: o que a empresa A salva não aparece pra empresa B", async () => {
    await definir("os.exigir_foto_finalizar", "true");
    const getB = await comoGestorB(request(app).get("/configuracoes"));
    expect(getB.body["os.exigir_foto_finalizar"]).toBe("false");
  });
});

describe("os.exigir_qr_iniciar", () => {
  it("desligado (padrão): inicia sem precisar informar a máquina confirmada", async () => {
    const id = await novaOS("ATRIBUIDA", fx.A.tecnicoId);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/iniciar`));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("EM_ANDAMENTO");
  });

  it("ligado: iniciar sem escanear nenhuma máquina é bloqueado", async () => {
    await definir("os.exigir_qr_iniciar", "true");
    const id = await novaOS("ATRIBUIDA", fx.A.tecnicoId);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/iniciar`)).send({});
    expect(res.status).toBe(400);
  });

  it("ligado: iniciar escaneando a máquina ERRADA é bloqueado", async () => {
    await definir("os.exigir_qr_iniciar", "true");
    const outraMaquina = await pool.query(
      `INSERT INTO maquinas (nome, modelo, setor_id, status, empresa_id) VALUES ($1, 'Modelo', $2, 'ativa', $3) RETURNING id`,
      [`${fx.A.marcador}_outra_maquina`, fx.A.setorId, fx.A.empresaId]
    );
    const id = await novaOS("ATRIBUIDA", fx.A.tecnicoId);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/iniciar`)).send({
      maquina_confirmada_id: outraMaquina.rows[0].id,
    });
    expect(res.status).toBe(400);
  });

  it("ligado: iniciar escaneando a máquina CERTA funciona", async () => {
    await definir("os.exigir_qr_iniciar", "true");
    const id = await novaOS("ATRIBUIDA", fx.A.tecnicoId);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/iniciar`)).send({
      maquina_confirmada_id: fx.A.maquinaId,
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("EM_ANDAMENTO");
  });
});

describe("os.exigir_foto_finalizar", () => {
  it("desligado (padrão): finaliza uma O.S. comum sem foto", async () => {
    const id = await novaOS("EM_ANDAMENTO", fx.A.tecnicoId);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/finalizar`)).send({ resolucao: "resolvido" });
    expect(res.status).toBe(200);
  });

  it("ligado: bloqueia finalizar sem foto", async () => {
    await definir("os.exigir_foto_finalizar", "true");
    const id = await novaOS("EM_ANDAMENTO", fx.A.tecnicoId);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/finalizar`)).send({ resolucao: "resolvido" });
    expect(res.status).toBe(400);
  });

  it("ligado: libera finalizar quando tem a foto de fechamento", async () => {
    await definir("os.exigir_foto_finalizar", "true");
    const id = await novaOS("EM_ANDAMENTO", fx.A.tecnicoId);
    await anexarFotoFechamento(id);
    const res = await comoTecnicoA(request(app).patch(`/ordens-servico/${id}/finalizar`)).send({ resolucao: "resolvido" });
    expect(res.status).toBe(200);
  });
});

describe("os.prioridade_padrao", () => {
  it("nova O.S. sem prioridade informada usa o padrão da empresa", async () => {
    await definir("os.prioridade_padrao", "CRITICA");
    const res = await comoGestorA(request(app).post("/ordens-servico")).send({
      maquina_id: fx.A.maquinaId,
      descricao: `${fx.A.marcador}_os_prioridade_padrao`,
    });
    expect(res.status).toBe(201);
    expect(res.body.prioridade).toBe("CRITICA");
  });

  it("prioridade explícita no payload continua prevalecendo sobre o padrão", async () => {
    await definir("os.prioridade_padrao", "CRITICA");
    const res = await comoGestorA(request(app).post("/ordens-servico")).send({
      maquina_id: fx.A.maquinaId,
      descricao: `${fx.A.marcador}_os_prioridade_explicita`,
      prioridade: "BAIXA",
    });
    expect(res.status).toBe(201);
    expect(res.body.prioridade).toBe("BAIXA");
  });
});

describe("os.limite_os_por_tecnico", () => {
  // técnico novo e isolado em cada teste — sem isso, O.S. deixadas em aberto
  // por outros testes deste arquivo contaminariam a contagem.
  async function tecnicoNovo() {
    return criarUsuarioTeste(fx.A, { role: "TECNICO", permissoes: ["os.ver", "os.assumir"] });
  }

  it("técnico dentro do limite consegue assumir normalmente", async () => {
    await definir("os.limite_os_por_tecnico", "2");
    const tecnico = await tecnicoNovo();
    const id = await novaOS("ABERTA", null);
    const res = await request(app)
      .patch(`/ordens-servico/${id}/atribuir`)
      .set("Authorization", `Bearer ${tecnico.token}`)
      .send({ id_tecnico: tecnico.id });
    expect(res.status).toBe(200);
  });

  it("técnico no limite é bloqueado de assumir mais uma", async () => {
    await definir("os.limite_os_por_tecnico", "2");
    const tecnico = await tecnicoNovo();
    const auth = (r: request.Test) => r.set("Authorization", `Bearer ${tecnico.token}`);

    const id1 = await novaOS("ABERTA", null);
    const id2 = await novaOS("ABERTA", null);
    const id3 = await novaOS("ABERTA", null);

    await auth(request(app).patch(`/ordens-servico/${id1}/atribuir`)).send({ id_tecnico: tecnico.id });
    await auth(request(app).patch(`/ordens-servico/${id2}/atribuir`)).send({ id_tecnico: tecnico.id });

    const res = await auth(request(app).patch(`/ordens-servico/${id3}/atribuir`)).send({ id_tecnico: tecnico.id });
    expect(res.status).toBe(400);
  });

  it("gestor atribuindo manualmente ignora o limite", async () => {
    await definir("os.limite_os_por_tecnico", "1");
    const tecnico = await tecnicoNovo();
    const id1 = await novaOS("ABERTA", null);
    const id2 = await novaOS("ABERTA", null);

    await comoGestorA(request(app).patch(`/ordens-servico/${id1}/atribuir`)).send({ id_tecnico: tecnico.id });
    const res = await comoGestorA(request(app).patch(`/ordens-servico/${id2}/atribuir`)).send({ id_tecnico: tecnico.id });
    expect(res.status).toBe(200);
  });
});

describe("os.exigir_ordem_prioridade", () => {
  async function tecnicoNovo() {
    return criarUsuarioTeste(fx.A, { role: "TECNICO", permissoes: ["os.ver", "os.assumir"] });
  }

  it("desligado (padrão): técnico assume fora de ordem livremente", async () => {
    const tecnico = await tecnicoNovo();
    const baixa = await novaOS("ABERTA", null, undefined, "BAIXA");
    await novaOS("ABERTA", null, undefined, "CRITICA");

    const res = await request(app)
      .patch(`/ordens-servico/${baixa}/atribuir`)
      .set("Authorization", `Bearer ${tecnico.token}`)
      .send({ id_tecnico: tecnico.id });
    expect(res.status).toBe(200);
  });

  it("ligado: bloqueia assumir uma de prioridade mais baixa havendo outra mais alta aberta", async () => {
    await definir("os.exigir_ordem_prioridade", "true");
    const tecnico = await tecnicoNovo();
    const baixa = await novaOS("ABERTA", null, undefined, "BAIXA");
    await novaOS("ABERTA", null, undefined, "CRITICA");

    const res = await request(app)
      .patch(`/ordens-servico/${baixa}/atribuir`)
      .set("Authorization", `Bearer ${tecnico.token}`)
      .send({ id_tecnico: tecnico.id });
    expect(res.status).toBe(400);
  });

  it("ligado: deixa assumir a de maior prioridade entre as abertas", async () => {
    await definir("os.exigir_ordem_prioridade", "true");
    const tecnico = await tecnicoNovo();
    await novaOS("ABERTA", null, undefined, "BAIXA");
    const critica = await novaOS("ABERTA", null, undefined, "CRITICA");

    const res = await request(app)
      .patch(`/ordens-servico/${critica}/atribuir`)
      .set("Authorization", `Bearer ${tecnico.token}`)
      .send({ id_tecnico: tecnico.id });
    expect(res.status).toBe(200);
  });

  it("ligado: gestor atribuindo manualmente fora de ordem passa reto", async () => {
    await definir("os.exigir_ordem_prioridade", "true");
    const tecnico = await tecnicoNovo();
    const baixa = await novaOS("ABERTA", null, undefined, "BAIXA");
    await novaOS("ABERTA", null, undefined, "CRITICA");

    const res = await comoGestorA(request(app).patch(`/ordens-servico/${baixa}/atribuir`)).send({
      id_tecnico: tecnico.id,
    });
    expect(res.status).toBe(200);
  });

  it("respeita a ordem customizada da empresa, não uma hierarquia fixa", async () => {
    await definir("os.exigir_ordem_prioridade", "true");
    // empresa inverteu a ordem: aqui BAIXA é quem deve ser atendida primeiro
    await definir("os.ordem_prioridade", "BAIXA,MEDIA,ALTA,CRITICA");
    const tecnico = await tecnicoNovo();
    const critica = await novaOS("ABERTA", null, undefined, "CRITICA");
    const baixa = await novaOS("ABERTA", null, undefined, "BAIXA");

    const bloqueada = await request(app)
      .patch(`/ordens-servico/${critica}/atribuir`)
      .set("Authorization", `Bearer ${tecnico.token}`)
      .send({ id_tecnico: tecnico.id });
    expect(bloqueada.status).toBe(400);

    const liberada = await request(app)
      .patch(`/ordens-servico/${baixa}/atribuir`)
      .set("Authorization", `Bearer ${tecnico.token}`)
      .send({ id_tecnico: tecnico.id });
    expect(liberada.status).toBe(200);
  });
});
