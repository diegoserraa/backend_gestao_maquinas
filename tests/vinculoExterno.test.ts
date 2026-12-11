import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../src/app";
import { criarFixture, fecharPool, limparTudo, Fixture } from "./helpers/fixture";

/**
 * "Vincular máquina do cliente" — cadastro enxuto pra empresa que já gerencia
 * o próprio parque em outro sistema e só contratou Monitoramento e/ou
 * Inspeção avulsos (sem o módulo Manutenção/CRUD completo de Máquinas).
 * Generalização do fluxo que já existia só pra Monitoramento (ver
 * MaquinaRepository.criarVinculoExterno) pra também servir Inspeção.
 */

let fx: Fixture;

const comoAdmin = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenAdmin}`);
const comoGestor = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenGestor}`);

const corpoModulos = (nome: string, modulos: string[]) => ({
  nome,
  sem_cnpj: true,
  observacoes: "ajuste de módulos (teste vínculo externo)",
  modulos,
});

beforeAll(async () => {
  fx = await criarFixture();
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("POST /maquinas/vinculo-externo — monitoramento (default, compatibilidade)", () => {
  it("GESTOR vincula máquina enxuta já ativa no Monitoramento (201)", async () => {
    const res = await comoGestor(request(app).post("/maquinas/vinculo-externo")).send({
      nome: `${fx.A.marcador}_vinculo_monit`,
      setor_id: fx.A.setorId,
      sistema_origem: "SAP",
    });

    expect(res.status).toBe(201);
    expect(res.body.monitoramento_ativo).toBe(true);
    expect(res.body.inspecao_ativo).toBeFalsy();
    expect(res.body.vinculo_externo).toBe(true);
    expect(res.body.sistema_origem).toBe("SAP");
    // sem isso a tela mostra "Sem setor" até a lista inteira recarregar
    expect(res.body.setor).toEqual({ id: fx.A.setorId, nome: expect.any(String) });
  });
});

describe("POST /maquinas/vinculo-externo — inspeção (novo)", () => {
  let modeloId: number;

  beforeAll(async () => {
    const res = await comoAdmin(request(app).post("/inspecao/modelos")).send({
      nome: `${fx.A.marcador}_modelo_vinculo`,
      itens: [{ ordem: 1, pergunta: "Item único?" }],
    });
    modeloId = res.body.id;
  });

  it("sem inspecao_modelo_id é rejeitado (400)", async () => {
    const res = await comoGestor(request(app).post("/maquinas/vinculo-externo")).send({
      nome: `${fx.A.marcador}_vinculo_insp_sem_modelo`,
      setor_id: fx.A.setorId,
      modulo: "inspecao",
    });
    expect(res.status).toBe(400);
  });

  it("GESTOR vincula máquina enxuta já ativa na Inspeção, com modelo escolhido (201)", async () => {
    const res = await comoGestor(request(app).post("/maquinas/vinculo-externo")).send({
      nome: `${fx.A.marcador}_vinculo_insp`,
      setor_id: fx.A.setorId,
      modulo: "inspecao",
      inspecao_modelo_id: modeloId,
      inspecao_intervalo_dias: 30,
    });

    expect(res.status).toBe(201);
    expect(res.body.inspecao_ativo).toBe(true);
    expect(res.body.inspecao_modelo_id).toBe(modeloId);
    expect(res.body.monitoramento_ativo).toBeFalsy();
    expect(res.body.vinculo_externo).toBe(true);
    expect(res.body.proxima_inspecao_em).toBeTruthy();
    expect(res.body.setor).toEqual({ id: fx.A.setorId, nome: expect.any(String) });
  });
});

describe("POST /maquinas/vinculo-externo — permissão segue o módulo de destino", () => {
  const nomeAtual = () => `${fx.A.marcador}_empresa`;

  afterAll(async () => {
    // devolve o estado original da empresa A pros demais testes do arquivo/suite
    await comoAdmin(
      request(app)
        .patch(`/admin/empresas/${fx.A.empresaId}`)
        .send(corpoModulos(nomeAtual(), ["os", "monitoramento", "inspecao", "epi"]))
    );
  });

  it("empresa sem Inspeção contratada: vínculo externo pra inspeção dá 403, mesmo com Monitoramento ativo", async () => {
    await comoAdmin(
      request(app)
        .patch(`/admin/empresas/${fx.A.empresaId}`)
        .send(corpoModulos(nomeAtual(), ["os", "monitoramento", "epi"]))
    );

    const res = await comoGestor(request(app).post("/maquinas/vinculo-externo")).send({
      nome: `${fx.A.marcador}_vinculo_insp_bloqueado`,
      setor_id: fx.A.setorId,
      modulo: "inspecao",
      inspecao_modelo_id: 1,
    });
    expect(res.status).toBe(403);
  });

  it("empresa sem Monitoramento contratado: vínculo externo padrão (monitoramento) dá 403, mesmo com Inspeção ativa", async () => {
    await comoAdmin(
      request(app)
        .patch(`/admin/empresas/${fx.A.empresaId}`)
        .send(corpoModulos(nomeAtual(), ["os", "inspecao", "epi"]))
    );

    const res = await comoGestor(request(app).post("/maquinas/vinculo-externo")).send({
      nome: `${fx.A.marcador}_vinculo_monit_bloqueado`,
      setor_id: fx.A.setorId,
    });
    expect(res.status).toBe(403);
  });
});
