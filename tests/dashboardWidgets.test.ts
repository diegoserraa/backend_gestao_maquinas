import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { criarFixture, criarUsuarioTeste, fecharPool, limparTudo, Fixture } from "./helpers/fixture";

/**
 * Preferência pessoal de dashboard (/conta/dashboard-widgets): cada usuário
 * escolhe quais módulos — dentre os que a EMPRESA contratou — aparecem no
 * próprio dashboard. Guardado por usuário (usuario_configuracoes), não por
 * empresa: dois gestores da mesma empresa podem configurar coisas diferentes.
 */

let fx: Fixture;

const com = (token: string) => (r: request.Test) => r.set("Authorization", `Bearer ${token}`);

const corpoBase = (nome: string, modulos: string[]) => ({
  nome,
  sem_cnpj: true,
  observacoes: "ajuste de módulos (teste dashboard-widgets)",
  modulos,
});

beforeAll(async () => {
  fx = await criarFixture();
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("GET /conta/dashboard-widgets", () => {
  it("nunca configurado ainda: devolve todos os módulos contratados (empresa de teste tem todos, por padrão)", async () => {
    const res = await com(fx.A.tokenGestor)(request(app).get("/conta/dashboard-widgets"));
    expect(res.status).toBe(200);
    expect(res.body.modulos.sort()).toEqual(["epi", "inspecao", "monitoramento", "os"]);
  });
});

describe("PUT /conta/dashboard-widgets", () => {
  it("salva um subconjunto e o GET subsequente reflete", async () => {
    const put = await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["monitoramento", "epi"],
    });
    expect(put.status).toBe(200);
    expect(put.body.modulos.sort()).toEqual(["epi", "monitoramento"]);

    const get = await com(fx.A.tokenGestor)(request(app).get("/conta/dashboard-widgets"));
    expect(get.body.modulos.sort()).toEqual(["epi", "monitoramento"]);

    // volta ao padrão pra não vazar efeito nos testes seguintes
    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["os", "monitoramento", "inspecao", "epi"],
    });
  });

  it("rejeita um módulo que não existe", async () => {
    const res = await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["os", "modulo_fantasma"],
    });
    expect(res.status).toBe(400);
  });

  it("rejeita um módulo que a empresa não tem contratado", async () => {
    const nomeAtual = `${fx.A.marcador}_empresa`;
    const off = await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["monitoramento", "inspecao", "epi"]))
    );
    expect(off.status).toBe(200);

    const res = await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["os"],
    });
    expect(res.status).toBe(400);

    // religa Manutenção de novo, pra não vazar efeito nos testes seguintes
    await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "monitoramento", "inspecao", "epi"]))
    );
  });

  it("um módulo contratado que some depois: a escolha salva ignora ele e, se esvaziar tudo, volta ao padrão (todos os contratados)", async () => {
    const nomeAtual = `${fx.A.marcador}_empresa`;

    // gestor escolhe só EPI
    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({ modulos: ["epi"] });

    // empresa perde o módulo EPI
    const off = await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "monitoramento", "inspecao"]))
    );
    expect(off.status).toBe(200);

    const get = await com(fx.A.tokenGestor)(request(app).get("/conta/dashboard-widgets"));
    expect(get.status).toBe(200);
    expect(get.body.modulos.sort()).toEqual(["inspecao", "monitoramento", "os"]);

    // restaura o módulo e o padrão, pra não vazar efeito nos testes seguintes
    await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "monitoramento", "inspecao", "epi"]))
    );
    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["os", "monitoramento", "inspecao", "epi"],
    });
  });

  it("isolamento por usuário: a escolha de um gestor não aparece pro outro, na mesma empresa", async () => {
    const outroGestor = await criarUsuarioTeste(fx.A, { role: "GESTOR", permissoes: [] });

    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({ modulos: ["os"] });

    const getOutro = await com(outroGestor.token)(request(app).get("/conta/dashboard-widgets"));
    expect(getOutro.status).toBe(200);
    // nunca configurou: continua vendo o padrão (todos os contratados), não o "os" que o outro escolheu
    expect(getOutro.body.modulos.sort()).toEqual(["epi", "inspecao", "monitoramento", "os"]);

    // restaura o padrão do gestor principal, pra não vazar efeito nos testes seguintes
    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["os", "monitoramento", "inspecao", "epi"],
    });
  });

  it("isolamento por empresa: empresa B não é afetada pelo que a empresa A salva", async () => {
    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({ modulos: ["os"] });

    const getB = await com(fx.B.tokenGestor)(request(app).get("/conta/dashboard-widgets"));
    expect(getB.status).toBe(200);
    expect(getB.body.modulos.sort()).toEqual(["epi", "inspecao", "monitoramento", "os"]);

    await com(fx.A.tokenGestor)(request(app).put("/conta/dashboard-widgets")).send({
      modulos: ["os", "monitoramento", "inspecao", "epi"],
    });
  });
});
