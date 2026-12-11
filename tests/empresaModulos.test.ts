import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { filtrarPorModulos } from "../src/permissoes/catalogo";
import { criarFixture, fecharPool, limparTudo, Fixture } from "./helpers/fixture";

/**
 * Módulos vendáveis (Manutenção/Monitoramento/Inspeção/EPI — todos opcionais, inclusive
 * Manutenção) ligados/desligados por empresa no painel admin. Regra central: empresa SEM
 * registro em empresa_modulos continua com tudo habilitado (não quebra quem já existia antes
 * dessa funcionalidade, nem fixture de teste) — só um desligamento explícito no painel tira a
 * permissão, e cai em cascata (via podar()) quem dependia do módulo desligado.
 */

let fx: Fixture;

const com = (token: string) => (r: request.Test) => r.set("Authorization", `Bearer ${token}`);

const corpoBase = (nome: string, modulos: string[]) => ({
  nome,
  sem_cnpj: true,
  observacoes: "ajuste de módulos (teste)",
  modulos,
});

beforeAll(async () => {
  fx = await criarFixture();
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("filtrarPorModulos (função pura)", () => {
  it("remove a permissão de cada módulo opcional desativado, inclusive 'os' (Manutenção)", () => {
    const permissoes = ["os.ver", "monitoramento.ver", "inspecao.ver", "epi.ver"];
    const resultado = filtrarPorModulos(permissoes, new Set(["inspecao", "epi"]));
    expect(resultado).toEqual(["inspecao.ver", "epi.ver"]);
  });

  it("não toca em permissão de módulo transversal (maquinas, usuarios...)", () => {
    const resultado = filtrarPorModulos(["os.ver", "maquinas.ver"], new Set());
    expect(resultado).toEqual(["maquinas.ver"]);
  });
});

describe("gate por módulo: desligar Manutenção ('os') derruba em cascata quem dependia dele", () => {
  it("sem 'os', perde os.* e também inspecao.abrir_os (dependia de os.criar) — mas mantém inspecao.ver/realizar", async () => {
    const nomeAtual = `${fx.A.marcador}_empresa`;

    const off = await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["inspecao", "epi"]))
    );
    expect(off.status).toBe(200);

    const eu = await com(fx.A.tokenGestor)(request(app).get("/permissoes/eu"));
    expect(eu.status).toBe(200);
    expect(eu.body.permissoes).not.toEqual(expect.arrayContaining(["os.ver", "os.criar"]));
    expect(eu.body.permissoes).not.toContain("inspecao.abrir_os");
    expect(eu.body.permissoes).toEqual(expect.arrayContaining(["inspecao.ver", "inspecao.realizar", "epi.ver"]));

    // restaura pros demais testes do arquivo
    await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "monitoramento", "inspecao", "epi"]))
    );
  });
});

describe("gate por módulo: empresa sem registro continua com tudo", () => {
  it("GESTOR de empresa nunca tocada no painel enxerga monitoramento normalmente", async () => {
    const res = await com(fx.A.tokenGestor)(request(app).get("/monitoramento/alertas"));
    expect(res.status).toBe(200);
  });
});

describe("gate por módulo: admin desliga e religa", () => {
  it("desligar monitoramento bloqueia na hora (sem esperar o cache); religar libera de novo", async () => {
    const nomeAtual = `${fx.A.marcador}_empresa`;

    // desliga monitoramento (mantém os/inspecao/epi ligados)
    const off = await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "inspecao", "epi"]))
    );
    expect(off.status).toBe(200);

    const bloqueado = await com(fx.A.tokenGestor)(request(app).get("/monitoramento/alertas"));
    expect(bloqueado.status).toBe(403);

    // inspeção continua liberada — só o módulo desligado é afetado
    const inspecaoOk = await com(fx.A.tokenGestor)(request(app).get("/inspecao"));
    expect(inspecaoOk.status).toBe(200);

    // religa monitoramento
    const on = await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "monitoramento", "inspecao", "epi"]))
    );
    expect(on.status).toBe(200);

    const liberado = await com(fx.A.tokenGestor)(request(app).get("/monitoramento/alertas"));
    expect(liberado.status).toBe(200);
  });

  it("isolamento: desligar módulo da empresa A não afeta a empresa B", async () => {
    const nomeAtual = `${fx.A.marcador}_empresa`;

    await com(fx.A.tokenAdmin)(request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "inspecao", "epi"])));

    const bDoB = await com(fx.B.tokenGestor)(request(app).get("/monitoramento/alertas"));
    expect(bDoB.status).toBe(200);

    // devolve o estado original da empresa A pros demais testes do arquivo
    await com(fx.A.tokenAdmin)(
      request(app).patch(`/admin/empresas/${fx.A.empresaId}`).send(corpoBase(nomeAtual, ["os", "monitoramento", "inspecao", "epi"]))
    );
  });
});
