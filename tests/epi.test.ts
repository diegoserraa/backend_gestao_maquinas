import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../src/app";
import { criarFixture, fecharPool, limparTudo, pool, Fixture } from "./helpers/fixture";
import { EpiEntregaService } from "../src/services/EpiEntregaService";

let fx: Fixture;
const comoA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenAdmin}`);
const comoB = (r: request.Test) => r.set("Authorization", `Bearer ${fx.B.tokenAdmin}`);
const comoTecnicoA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenTecnico}`);
const comoOperadorA = (r: request.Test) => r.set("Authorization", `Bearer ${fx.A.tokenOperador}`);

// PNG 1x1 em base64, só pra validar o fluxo (não precisa ser uma assinatura de verdade)
const PNG_1X1 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const ASSINATURA = `data:image/png;base64,${PNG_1X1}`;
// JPEG 1x1 em base64 — representa a foto tirada na hora da entrega
const JPEG_1X1 =
    "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=";
const FOTO_IDENTIDADE = `data:image/jpeg;base64,${JPEG_1X1}`;
// ~866KB de base64 — perto do teto de 1_000_000 chars do schema, e bem acima
// do limite PADRÃO do express.json() (100kb), que é exatamente o que
// quebrava antes de limit: "2mb" em app.ts
const FOTO_IDENTIDADE_GRANDE = `data:image/jpeg;base64,${Buffer.alloc(650_000, "a").toString("base64")}`;

let colaboradorAId: number;
let tipoAId: number;

beforeAll(async () => {
  fx = await criarFixture();

  const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({
    nome: `${fx.A.marcador}_colaborador`,
  });
  colaboradorAId = colaborador.body.id;

  const tipo = await comoA(request(app).post("/epi/tipos")).send({
    nome: `${fx.A.marcador}_luva`,
    ca: "12345",
  });
  tipoAId = tipo.body.id;
});

afterAll(async () => {
  await limparTudo();
  await fecharPool();
});

describe("cadastro de colaboradores e tipos de EPI", () => {
  it("A cadastrou colaborador e tipo no beforeAll (ids válidos)", () => {
    expect(colaboradorAId).toBeTruthy();
    expect(tipoAId).toBeTruthy();
  });

  it("técnico NÃO cadastra colaborador (403, sem epi.gerenciar_cadastro por padrão)", async () => {
    const res = await comoTecnicoA(request(app).post("/epi/colaboradores")).send({ nome: "tentativa" });
    expect(res.status).toBe(403);
  });

  it("B não vê colaborador/tipo da A", async () => {
    const resColaborador = await comoB(request(app).get(`/epi/colaboradores/${colaboradorAId}`));
    expect(resColaborador.status).not.toBe(200);

    const resTipo = await comoB(request(app).get(`/epi/tipos/${tipoAId}`));
    expect(resTipo.status).not.toBe(200);
  });
});

describe("registrar entrega com múltiplos itens numa ficha só", () => {
  let tipoCapaceteId: number;
  let entregaId: number;
  let itemLuvaId: number;

  beforeAll(async () => {
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_capacete`,
      ca: "99999",
      vida_util_dias: 1,
    });
    tipoCapaceteId = tipo.body.id;
  });

  it("operador NÃO registra entrega (403, sem epi.* por padrão)", async () => {
    const res = await comoOperadorA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaboradorAId,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoAId, quantidade: 1, motivo: "entrega_inicial" }],
    });
    expect(res.status).toBe(403);
  });

  it("técnico registra entrega com 2 itens sob uma assinatura (201)", async () => {
    const res = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaboradorAId,
      treinamento_realizado: true,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [
        { tipo_id: tipoAId, quantidade: 1, motivo: "entrega_inicial" },
        { tipo_id: tipoCapaceteId, quantidade: 1, motivo: "entrega_inicial" },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.itens).toHaveLength(2);
    expect(res.body.assinatura_url).toBeTruthy();
    entregaId = res.body.id;

    const itemLuva = res.body.itens.find((i: any) => i.tipo_id === tipoAId);
    itemLuvaId = itemLuva.id;
    expect(itemLuva.tipo_nome).toBe(`${fx.A.marcador}_luva`);
    expect(itemLuva.ca_no_momento).toBe("12345");

    const itemCapacete = res.body.itens.find((i: any) => i.tipo_id === tipoCapaceteId);
    // vida_util_dias = 1 → proxima_troca_em calculado na criação
    expect(itemCapacete.proxima_troca_em).toBeTruthy();
  });

  it("aceita o tamanho de payload no teto esperado (assinatura + foto reais) sem 413", async () => {
    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_payload_grande` });
    const res = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE_GRANDE,
      itens: [{ tipo_id: tipoAId, quantidade: 1, motivo: "entrega_inicial" }],
    });
    expect(res.status).toBe(201);
  });

  it("snapshot do item não muda mesmo editando o tipo depois", async () => {
    await comoA(request(app).put(`/epi/tipos/${tipoAId}`)).send({
      nome: `${fx.A.marcador}_luva_renomeada`,
      ca: "00000",
    });

    const res = await comoA(request(app).get(`/epi/entregas/${entregaId}`));
    const itemLuva = res.body.itens.find((i: any) => i.id === itemLuvaId);
    expect(itemLuva.tipo_nome).toBe(`${fx.A.marcador}_luva`);
    expect(itemLuva.ca_no_momento).toBe("12345");
  });

  it("não existe rota de editar/excluir ficha nem item (imutabilidade por ausência de rota)", async () => {
    const put = await comoA(request(app).put(`/epi/entregas/${entregaId}`)).send({});
    expect(put.status).toBe(404);

    const del = await comoA(request(app).delete(`/epi/entregas/${entregaId}`));
    expect(del.status).toBe(404);

    const delItem = await comoA(request(app).delete(`/epi/entrega-itens/${itemLuvaId}`));
    expect(delItem.status).toBe(404);
  });

  it("B não lê a ficha da A", async () => {
    const res = await comoB(request(app).get(`/epi/entregas/${entregaId}`));
    expect(res.status).not.toBe(200);
  });

  it("cancelar um item: marca cancelada_em só nele, ficha e outro item continuam intactos", async () => {
    const res = await comoA(request(app).post(`/epi/entrega-itens/${itemLuvaId}/cancelar`)).send({
      motivo: "tamanho errado",
    });
    expect(res.status).toBe(200);
    expect(res.body.cancelada_em).toBeTruthy();

    const ficha = await comoA(request(app).get(`/epi/entregas/${entregaId}`));
    expect(ficha.status).toBe(200);
    expect(ficha.body.itens).toHaveLength(2); // continua tendo os 2 itens no histórico
    const itemCancelado = ficha.body.itens.find((i: any) => i.id === itemLuvaId);
    expect(itemCancelado.cancelada_em).toBeTruthy();
  });

  it("não deixa cancelar o mesmo item duas vezes", async () => {
    const res = await comoA(request(app).post(`/epi/entrega-itens/${itemLuvaId}/cancelar`)).send({
      motivo: "de novo",
    });
    expect(res.status).not.toBe(200);
  });

  it("buscarUltimaEntregaDoColaborador devolve a ficha certa pro chip \"repetir última entrega\"", async () => {
    const res = await comoA(request(app).get(`/epi/entregas/ultima/${colaboradorAId}`));
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(entregaId);
    // o item cancelado (luva) não deve aparecer nos itens a repetir
    expect(res.body.itens.some((i: any) => i.id === itemLuvaId)).toBe(false);
    expect(res.body.itens.some((i: any) => i.tipo_id === tipoCapaceteId)).toBe(true);
  });

  it("upload de foto complementar via /anexos/upload com origem EPI_ENTREGA", async () => {
    const res = await comoTecnicoA(request(app).post("/anexos/upload"))
      .field("origem", "EPI_ENTREGA")
      .field("epi_entrega_id", String(entregaId))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "entrega.jpg", contentType: "image/jpeg" });
    expect(res.status).toBe(201);

    const ficha = await comoA(request(app).get(`/epi/entregas/${entregaId}`));
    expect(ficha.body.fotos).toHaveLength(1);
  });

  it("B não acessa anexo de EPI_ENTREGA de A (ficha não encontrada pro validarAlvo)", async () => {
    const res = await comoB(request(app).post("/anexos/upload"))
      .field("origem", "EPI_ENTREGA")
      .field("epi_entrega_id", String(entregaId))
      .attach("arquivo", Buffer.from("fake-jpeg-bytes"), { filename: "x.jpg", contentType: "image/jpeg" });
    expect(res.status).not.toBe(201);
  });
});

describe("lembrete automático de troca/CA vencido", () => {
  it("notifica gestores/técnicos quando um item vence, e não duplica no mesmo dia", async () => {
    const colaboradorB = await comoB(request(app).post("/epi/colaboradores")).send({
      nome: `${fx.B.marcador}_colaborador`,
    });
    const tipoB = await comoB(request(app).post("/epi/tipos")).send({
      nome: `${fx.B.marcador}_oculos`,
      vida_util_dias: 1,
    });

    const entrega = await comoB(request(app).post("/epi/entregas")).send({
      colaborador_id: colaboradorB.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoB.body.id, quantidade: 1, motivo: "entrega_inicial" }],
    });

    // força como se já tivesse vencido há dias
    await pool.query(
      `UPDATE epi_entrega_itens SET proxima_troca_em = CURRENT_DATE - 5 WHERE id = $1`,
      [entrega.body.itens[0].id]
    );

    const service = new EpiEntregaService();
    await service.notificarEpiVencido();

    const primeira = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ATRASADO'`,
      [fx.B.empresaId]
    );
    expect(primeira.rows[0].n).toBeGreaterThan(0);

    await service.notificarEpiVencido();

    const segunda = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ATRASADO'`,
      [fx.B.empresaId]
    );
    expect(segunda.rows[0].n).toBe(primeira.rows[0].n);
  });

  it("notifica quando o CA de um tipo venceu, e não duplica no mesmo dia", async () => {
    const tipoCaVencido = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_ca_vencido`,
      ca: "11111",
      validade_ca: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    });
    expect(tipoCaVencido.status).toBe(201);

    const service = new EpiEntregaService();
    await service.notificarEpiVencido();

    const primeira = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ATRASADO' AND mensagem LIKE '%CA%'`,
      [fx.A.empresaId]
    );
    expect(primeira.rows[0].n).toBeGreaterThan(0);

    await service.notificarEpiVencido();

    const segunda = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ATRASADO' AND mensagem LIKE '%CA%'`,
      [fx.A.empresaId]
    );
    expect(segunda.rows[0].n).toBe(primeira.rows[0].n);
  });

  it("avisa 1 dia antes de vencer (aviso antecipado, dedup separado do de 'já venceu')", async () => {
    const colaboradorB = await comoB(request(app).post("/epi/colaboradores")).send({
      nome: `${fx.B.marcador}_colaborador_antecipado`,
    });
    const tipoB = await comoB(request(app).post("/epi/tipos")).send({
      nome: `${fx.B.marcador}_luva_antecipado`,
      vida_util_dias: 1,
    });

    const entrega = await comoB(request(app).post("/epi/entregas")).send({
      colaborador_id: colaboradorB.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoB.body.id, quantidade: 1, motivo: "entrega_inicial" }],
    });

    await pool.query(
      `UPDATE epi_entrega_itens SET proxima_troca_em = CURRENT_DATE + 1 WHERE id = $1`,
      [entrega.body.itens[0].id]
    );

    const service = new EpiEntregaService();
    await service.notificarEpiVencido();

    const primeira = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_VENCENDO'`,
      [fx.B.empresaId]
    );
    expect(primeira.rows[0].n).toBeGreaterThan(0);

    // não duplica no mesmo dia, e não conta como "já venceu" (tipo diferente)
    await service.notificarEpiVencido();
    const segunda = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_VENCENDO'`,
      [fx.B.empresaId]
    );
    expect(segunda.rows[0].n).toBe(primeira.rows[0].n);

    const comoAtrasado = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ATRASADO' AND mensagem LIKE '%luva_antecipado%'`,
      [fx.B.empresaId]
    );
    expect(comoAtrasado.rows[0].n).toBe(0);
  });

  it("avisa quando o CA de um tipo vence amanhã, sem duplicar", async () => {
    // "amanhã" calculado no próprio Postgres (fonte de verdade da comparação
    // feita em notificarEpiVencido), não em JS — o servidor roda em
    // America/Sao_Paulo, então Date().toISOString() (UTC) pode já estar um
    // dia à frente do CURRENT_DATE do banco, dependendo da hora do teste
    const { rows: amanhaRows } = await pool.query(`SELECT (CURRENT_DATE + 1)::text AS amanha`);
    const tipoCaAmanha = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_ca_amanha`,
      ca: "22222",
      validade_ca: amanhaRows[0].amanha,
    });
    expect(tipoCaAmanha.status).toBe(201);

    const service = new EpiEntregaService();
    await service.notificarEpiVencido();

    const primeira = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_VENCENDO' AND mensagem LIKE '%CA%'`,
      [fx.A.empresaId]
    );
    expect(primeira.rows[0].n).toBeGreaterThan(0);

    await service.notificarEpiVencido();
    const segunda = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_VENCENDO' AND mensagem LIKE '%CA%'`,
      [fx.A.empresaId]
    );
    expect(segunda.rows[0].n).toBe(primeira.rows[0].n);
  });
});

describe("importação em lote de colaboradores (planilha)", () => {
  it("só cria quem é novo — matrícula já existente (ativa) é pulada e só contada, nunca atualiza", async () => {
    const existente = await comoA(request(app).post("/epi/colaboradores")).send({
      nome: `${fx.A.marcador}_antigo`,
      matricula: `${fx.A.marcador}_MAT1`,
      cargo: "Cargo antigo",
    });
    expect(existente.status).toBe(201);

    const res = await comoA(request(app).post("/epi/colaboradores/importar")).send({
      itens: [
        // já existe (mesma matrícula): pulado, NÃO deve mudar nome/cargo
        { nome: `${fx.A.marcador}_antigo_renomeado`, matricula: `${fx.A.marcador}_MAT1`, cargo: "Cargo novo" },
        // novo (matrícula inédita)
        { nome: `${fx.A.marcador}_novo1`, matricula: `${fx.A.marcador}_MAT2`, setor: "Produção" },
        // matrícula repetida DENTRO do próprio arquivo: 1ª cria, 2ª já acha a 1ª e pula
        { nome: `${fx.A.marcador}_novo2`, matricula: `${fx.A.marcador}_MAT3` },
        { nome: `${fx.A.marcador}_novo2_duplicado_no_arquivo`, matricula: `${fx.A.marcador}_MAT3` },
        // sem matrícula: sempre cria, não dá pra casar
        { nome: `${fx.A.marcador}_sem_matricula` },
        // sem nome: ignorado
        { nome: "   " },
      ],
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ criados: 3, jaExistentes: 2, ignorados: 1 });

    const lista = await comoA(request(app).get("/epi/colaboradores"));
    const naoAtualizado = lista.body.find((c: any) => c.matricula === `${fx.A.marcador}_MAT1`);
    expect(naoAtualizado.nome).toBe(`${fx.A.marcador}_antigo`); // nome ORIGINAL, não foi sobrescrito
    expect(naoAtualizado.cargo).toBe("Cargo antigo");
    expect(naoAtualizado.id).toBe(existente.body.id);

    const comMat1 = lista.body.filter((c: any) => c.matricula === `${fx.A.marcador}_MAT1`);
    expect(comMat1).toHaveLength(1);

    const comMat3 = lista.body.filter((c: any) => c.matricula === `${fx.A.marcador}_MAT3`);
    expect(comMat3).toHaveLength(1); // só a primeira ocorrência da planilha criou
    expect(comMat3[0].nome).toBe(`${fx.A.marcador}_novo2`);
  });

  it("matrícula de colaborador INATIVO não é atualizada — cria outro (número pode ter sido reaproveitado)", async () => {
    const desligado = await comoA(request(app).post("/epi/colaboradores")).send({
      nome: `${fx.A.marcador}_desligado`,
      matricula: `${fx.A.marcador}_MAT_REUSO`,
    });
    await comoA(request(app).patch(`/epi/colaboradores/${desligado.body.id}/status`)).send({ ativo: false });

    const res = await comoA(request(app).post("/epi/colaboradores/importar")).send({
      itens: [{ nome: `${fx.A.marcador}_novo_dono_da_matricula`, matricula: `${fx.A.marcador}_MAT_REUSO` }],
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ criados: 1, jaExistentes: 0, ignorados: 0 });

    const lista = await comoA(request(app).get("/epi/colaboradores"));
    const comEssaMatricula = lista.body.filter((c: any) => c.matricula === `${fx.A.marcador}_MAT_REUSO`);
    expect(comEssaMatricula).toHaveLength(2); // o desligado continua, e um novo foi criado

    const antigo = comEssaMatricula.find((c: any) => c.id === desligado.body.id);
    expect(antigo.nome).toBe(`${fx.A.marcador}_desligado`); // nome do desligado NÃO foi sobrescrito
    expect(antigo.ativo).toBe(false);
  });

  it("técnico não importa (403, sem epi.gerenciar_cadastro por padrão)", async () => {
    const res = await comoTecnicoA(request(app).post("/epi/colaboradores/importar")).send({
      itens: [{ nome: "tentativa" }],
    });
    expect(res.status).toBe(403);
  });
});

describe("GHE (grupo homogêneo de exposição) e relatório de conformidade", () => {
  let tipoCapaceteGheId: number;
  let tipoLuvaGheId: number;
  let grupoId: number;
  let colaboradorGheId: number;

  beforeAll(async () => {
    const capacete = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_ghe_capacete`,
      vida_util_dias: 1,
    });
    tipoCapaceteGheId = capacete.body.id;

    const luva = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_ghe_luva`,
    });
    tipoLuvaGheId = luva.body.id;

    const grupo = await comoA(request(app).post("/epi/grupos")).send({
      nome: `${fx.A.marcador}_soldadores`,
      tipo_ids: [tipoCapaceteGheId, tipoLuvaGheId],
    });
    grupoId = grupo.body.id;

    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({
      nome: `${fx.A.marcador}_colaborador_ghe`,
      grupo_id: grupoId,
    });
    colaboradorGheId = colaborador.body.id;
  });

  it("técnico não cria grupo (403, sem epi.gerenciar_cadastro por padrão)", async () => {
    const res = await comoTecnicoA(request(app).post("/epi/grupos")).send({ nome: "tentativa", tipo_ids: [] });
    expect(res.status).toBe(403);
  });

  it("não deixa criar grupo com tipo de EPI de outra empresa", async () => {
    const tipoDeB = await comoB(request(app).post("/epi/tipos")).send({ nome: `${fx.B.marcador}_tipo_b` });
    const res = await comoA(request(app).post("/epi/grupos")).send({
      nome: `${fx.A.marcador}_grupo_invalido`,
      tipo_ids: [tipoDeB.body.id],
    });
    expect(res.status).toBe(400);
  });

  it("não deixa associar colaborador a grupo de outra empresa", async () => {
    const grupoDeB = await comoB(request(app).post("/epi/grupos")).send({ nome: `${fx.B.marcador}_grupo_b`, tipo_ids: [] });
    const res = await comoA(request(app).post("/epi/colaboradores")).send({
      nome: `${fx.A.marcador}_tentativa`,
      grupo_id: grupoDeB.body.id,
    });
    expect(res.status).toBe(400);
  });

  it("colaborador do grupo sem nenhuma entrega aparece 'faltando' nos dois tipos exigidos", async () => {
    const res = await comoA(request(app).get(`/epi/conformidade?colaboradorId=${colaboradorGheId}`));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    const registro = res.body[0];
    expect(registro.completo).toBe(false);
    expect(registro.itens).toHaveLength(2);
    expect(registro.itens.every((i: any) => i.status === "faltando")).toBe(true);
  });

  it("depois de entregar um dos dois tipos, ele vira 'ok' e o outro continua 'faltando'", async () => {
    await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaboradorGheId,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoLuvaGheId, quantidade: 1, motivo: "entrega_inicial" }],
    });

    const res = await comoA(request(app).get(`/epi/conformidade?colaboradorId=${colaboradorGheId}`));
    const registro = res.body[0];
    expect(registro.completo).toBe(false);
    expect(registro.itens.find((i: any) => i.tipo_id === tipoLuvaGheId).status).toBe("ok");
    expect(registro.itens.find((i: any) => i.tipo_id === tipoCapaceteGheId).status).toBe("faltando");
  });

  it("item entregue mas com a troca já vencida aparece 'vencido' — e fica completo quando os dois estão em dia", async () => {
    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaboradorGheId,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoCapaceteGheId, quantidade: 1, motivo: "entrega_inicial" }],
    });
    await pool.query(`UPDATE epi_entrega_itens SET proxima_troca_em = CURRENT_DATE - 1 WHERE id = $1`, [entrega.body.itens[0].id]);

    const vencido = await comoA(request(app).get(`/epi/conformidade?colaboradorId=${colaboradorGheId}`));
    expect(vencido.body[0].itens.find((i: any) => i.tipo_id === tipoCapaceteGheId).status).toBe("vencido");
    expect(vencido.body[0].completo).toBe(false);

    await pool.query(`UPDATE epi_entrega_itens SET proxima_troca_em = CURRENT_DATE + 30 WHERE id = $1`, [entrega.body.itens[0].id]);
    const ok = await comoA(request(app).get(`/epi/conformidade?colaboradorId=${colaboradorGheId}`));
    expect(ok.body[0].completo).toBe(true);
  });

  it("colaborador INATIVO some do relatório de conformidade", async () => {
    await comoA(request(app).patch(`/epi/colaboradores/${colaboradorGheId}/status`)).send({ ativo: false });
    const res = await comoA(request(app).get(`/epi/conformidade?colaboradorId=${colaboradorGheId}`));
    expect(res.body).toHaveLength(0);
    await comoA(request(app).patch(`/epi/colaboradores/${colaboradorGheId}/status`)).send({ ativo: true });
  });

  it("B não vê grupo nem conformidade de A", async () => {
    const grupo = await comoB(request(app).get(`/epi/grupos/${grupoId}`));
    expect(grupo.status).not.toBe(200);

    const conf = await comoB(request(app).get(`/epi/conformidade?colaboradorId=${colaboradorGheId}`));
    expect(conf.body).toHaveLength(0);
  });
});

describe("Relatório de alto nível do EPI", () => {
  it("técnico consegue ver o relatório (epi.ver já basta — não depende de relatorios.ver de outro módulo)", async () => {
    const res = await comoTecnicoA(request(app).get("/epi/relatorio"));
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("conformidade");
    expect(res.body).toHaveProperty("vencendoEm30Dias");
    expect(res.body).toHaveProperty("caVencidoOuVencendo");
    expect(res.body).toHaveProperty("colaboradoresSemGrupo");
    expect(res.body).toHaveProperty("entregasPorMes");
    expect(res.body).toHaveProperty("itensCancelados");
  });

  it("entregasPorMes sempre tem 6 meses, incluindo os sem nenhuma entrega (preenchidos com 0)", async () => {
    const res = await comoA(request(app).get("/epi/relatorio"));
    expect(res.body.entregasPorMes).toHaveLength(6);
    const mesAtual = new Date().toISOString().slice(0, 7);
    const registroMesAtual = res.body.entregasPorMes.find((m: any) => m.mes === mesAtual);
    expect(registroMesAtual).toBeDefined();
    // A já fez várias entregas nos testes anteriores deste arquivo, todas no mês atual
    expect(registroMesAtual.total).toBeGreaterThan(0);
  });

  it("colaborador sem grupo aumenta a contagem de 'colaboradoresSemGrupo'", async () => {
    const antes = await comoA(request(app).get("/epi/relatorio"));
    await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_sem_grupo_relatorio` });
    const depois = await comoA(request(app).get("/epi/relatorio"));
    expect(depois.body.colaboradoresSemGrupo).toBe(antes.body.colaboradoresSemGrupo + 1);
  });

  it("item vencendo nos próximos 30 dias aparece em 'vencendoEm30Dias', com os dias restantes certos", async () => {
    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_venc30` });
    const tipo = await comoA(request(app).post("/epi/tipos")).send({ nome: `${fx.A.marcador}_tipo_venc30`, vida_util_dias: 1 });
    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipo.body.id, quantidade: 1, motivo: "entrega_inicial" }],
    });
    await pool.query(`UPDATE epi_entrega_itens SET proxima_troca_em = CURRENT_DATE + 15 WHERE id = $1`, [entrega.body.itens[0].id]);

    const res = await comoA(request(app).get("/epi/relatorio"));
    const encontrado = res.body.vencendoEm30Dias.find((v: any) => v.colaborador_id === colaborador.body.id);
    expect(encontrado).toBeDefined();
    expect(encontrado.dias_restantes).toBe(15);
  });

  it("item já vencido NÃO entra em 'vencendoEm30Dias' (isso é o sino, não esse bloco)", async () => {
    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_ja_vencido_rel` });
    const tipo = await comoA(request(app).post("/epi/tipos")).send({ nome: `${fx.A.marcador}_tipo_ja_vencido_rel`, vida_util_dias: 1 });
    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipo.body.id, quantidade: 1, motivo: "entrega_inicial" }],
    });
    await pool.query(`UPDATE epi_entrega_itens SET proxima_troca_em = CURRENT_DATE - 1 WHERE id = $1`, [entrega.body.itens[0].id]);

    const res = await comoA(request(app).get("/epi/relatorio"));
    const encontrado = res.body.vencendoEm30Dias.find((v: any) => v.colaborador_id === colaborador.body.id);
    expect(encontrado).toBeUndefined();
  });

  it("CA vencendo nos próximos 30 dias aparece em 'caVencidoOuVencendo' como 'vencendo'", async () => {
    const { rows } = await pool.query(`SELECT (CURRENT_DATE + 10)::text AS data`);
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_ca_venc30`,
      ca: "99900",
      validade_ca: rows[0].data,
    });
    const res = await comoA(request(app).get("/epi/relatorio"));
    const encontrado = res.body.caVencidoOuVencendo.find((c: any) => c.tipo_id === tipo.body.id);
    expect(encontrado).toBeDefined();
    expect(encontrado.status).toBe("vencendo");
  });

  it("CA já vencido aparece como 'vencido'", async () => {
    const { rows } = await pool.query(`SELECT (CURRENT_DATE - 5)::text AS data`);
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_ca_vencido_rel`,
      ca: "99901",
      validade_ca: rows[0].data,
    });
    const res = await comoA(request(app).get("/epi/relatorio"));
    const encontrado = res.body.caVencidoOuVencendo.find((c: any) => c.tipo_id === tipo.body.id);
    expect(encontrado).toBeDefined();
    expect(encontrado.status).toBe("vencido");
  });

  it("item cancelado aumenta o total e aparece na lista de recentes", async () => {
    const antes = await comoA(request(app).get("/epi/relatorio"));
    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_cancel_rel` });
    const tipo = await comoA(request(app).post("/epi/tipos")).send({ nome: `${fx.A.marcador}_tipo_cancel_rel` });
    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipo.body.id, quantidade: 1, motivo: "entrega_inicial" }],
    });
    await comoA(request(app).post(`/epi/entrega-itens/${entrega.body.itens[0].id}/cancelar`)).send({ motivo: "teste do relatorio" });

    const depois = await comoA(request(app).get("/epi/relatorio"));
    expect(depois.body.itensCancelados.total).toBe(antes.body.itensCancelados.total + 1);
    expect(depois.body.itensCancelados.recentes[0].cancelada_motivo).toBe("teste do relatorio");
  });

  it("B não vê conformidade de A no relatório (isolado por empresa)", async () => {
    const res = await comoB(request(app).get("/epi/relatorio"));
    expect(res.status).toBe(200);
    expect(res.body.conformidade.totalAvaliados).toBe(0);
  });
});

describe("Estoque do EPI", () => {
  let tipoEstoqueId: number;

  beforeAll(async () => {
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_estoque`,
      estoque_minimo: 5,
    });
    tipoEstoqueId = tipo.body.id;
  });

  it("tipo nasce com estoque zerado", async () => {
    const res = await comoA(request(app).get(`/epi/tipos/${tipoEstoqueId}`));
    expect(res.body.estoque_atual).toBe(0);
    expect(res.body.estoque_minimo).toBe(5);
  });

  it("técnico não movimenta estoque manual (403, sem epi.gerenciar_cadastro)", async () => {
    const res = await comoTecnicoA(request(app).patch(`/epi/tipos/${tipoEstoqueId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 10,
    });
    expect(res.status).toBe(403);
  });

  it("entrada manual soma ao estoque", async () => {
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoEstoqueId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 10,
      motivo: "compra inicial",
    });
    expect(res.status).toBe(200);
    expect(res.body.estoque_atual).toBe(10);
  });

  it("saída manual subtrai do estoque", async () => {
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoEstoqueId}/estoque`)).send({
      tipo_movimento: "saida",
      quantidade: 3,
      motivo: "avaria",
    });
    expect(res.status).toBe(200);
    expect(res.body.estoque_atual).toBe(7);
  });

  it("registrar uma entrega baixa o estoque automaticamente", async () => {
    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_colab_estoque` });
    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoEstoqueId, quantidade: 2, motivo: "entrega_inicial" }],
    });
    expect(entrega.status).toBe(201);

    const tipo = await comoA(request(app).get(`/epi/tipos/${tipoEstoqueId}`));
    expect(tipo.body.estoque_atual).toBe(5); // 7 - 2

    // cancelar o item ESTORNA o estoque de volta
    const itemId = entrega.body.itens[0].id;
    await comoA(request(app).post(`/epi/entrega-itens/${itemId}/cancelar`)).send({ motivo: "registrado por engano" });
    const tipoDepoisDoCancelamento = await comoA(request(app).get(`/epi/tipos/${tipoEstoqueId}`));
    expect(tipoDepoisDoCancelamento.body.estoque_atual).toBe(7);
  });

  it("estoque pode ficar negativo — nunca bloqueia o registro de uma entrega real", async () => {
    const tipoSemEstoque = await comoA(request(app).post("/epi/tipos")).send({ nome: `${fx.A.marcador}_tipo_sem_estoque` });
    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_colab_sem_estoque` });

    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoSemEstoque.body.id, quantidade: 4, motivo: "entrega_inicial" }],
    });
    expect(entrega.status).toBe(201);

    const tipo = await comoA(request(app).get(`/epi/tipos/${tipoSemEstoque.body.id}`));
    expect(tipo.body.estoque_atual).toBe(-4);
  });

  it("histórico de movimentos lista do mais recente pro mais antigo", async () => {
    const res = await comoA(request(app).get(`/epi/tipos/${tipoEstoqueId}/movimentos`));
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(4); // entrada, saida, saida da entrega, entrada do estorno
    const motivos = res.body.map((m: any) => m.tipo_movimento);
    expect(motivos).toContain("entrada");
    expect(motivos).toContain("saida");
  });

  it("tipo com estoque no mínimo ou abaixo aparece em 'estoqueBaixo' no relatório", async () => {
    await comoA(request(app).patch(`/epi/tipos/${tipoEstoqueId}/estoque`)).send({ tipo_movimento: "saida", quantidade: 3 });
    // estoque_atual = 4, estoque_minimo = 5 -> abaixo do mínimo

    const res = await comoA(request(app).get("/epi/relatorio"));
    const encontrado = res.body.estoqueBaixo.find((e: any) => e.tipo_id === tipoEstoqueId);
    expect(encontrado).toBeDefined();
    expect(encontrado.estoque_atual).toBe(4);
  });

  it("B não vê nem movimenta estoque de A", async () => {
    const semAcesso = await comoB(request(app).get(`/epi/tipos/${tipoEstoqueId}`));
    expect(semAcesso.status).not.toBe(200);

    const semMovimentar = await comoB(request(app).patch(`/epi/tipos/${tipoEstoqueId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 100,
    });
    expect(semMovimentar.status).not.toBe(200);
  });
});

describe("Troca de CA no estoque", () => {
  let tipoCaId: number;

  beforeAll(async () => {
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_ca`,
      ca: "11111",
      validade_ca: "2030-01-01",
    });
    tipoCaId = tipo.body.id;

    // estoque inicial de 8, ainda do CA "11111" — pra simular "sobrou EPI antigo"
    // quando o lote novo chegar com CA diferente
    await comoA(request(app).patch(`/epi/tipos/${tipoCaId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 8,
    });
  });

  it("entrada SEM novo_ca/nova_validade_ca não mexe no CA do tipo", async () => {
    await comoA(request(app).patch(`/epi/tipos/${tipoCaId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 2,
    });
    const tipo = await comoA(request(app).get(`/epi/tipos/${tipoCaId}`));
    expect(tipo.body.ca).toBe("11111");
    expect(tipo.body.validade_ca?.slice(0, 10)).toBe("2030-01-01");
    expect(tipo.body.estoque_atual).toBe(10); // 8 + 2

    const historico = await comoA(request(app).get(`/epi/tipos/${tipoCaId}/ca-historico`));
    expect(historico.body.length).toBe(0); // nenhuma troca registrada ainda
  });

  it("entrada COM novo_ca atualiza o CA do tipo e grava o histórico com o estoque de antes", async () => {
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoCaId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 5,
      novo_ca: "22222",
      nova_validade_ca: "2031-06-15",
    });
    expect(res.status).toBe(200);
    expect(res.body.ca).toBe("22222");
    expect(res.body.validade_ca?.slice(0, 10)).toBe("2031-06-15");
    expect(res.body.estoque_atual).toBe(15); // 10 + 5, a quantidade da entrada ainda soma normalmente

    const historico = await comoA(request(app).get(`/epi/tipos/${tipoCaId}/ca-historico`));
    expect(historico.body.length).toBe(1);
    expect(historico.body[0].ca_anterior).toBe("11111");
    expect(historico.body[0].ca_novo).toBe("22222");
    // estoque ANTES de somar a entrada de 5 — os 10 que já tinham, presumivelmente do CA antigo
    expect(historico.body[0].estoque_no_momento).toBe(10);
  });

  it("uma saída com novo_ca é ignorada (campo só faz sentido numa entrada)", async () => {
    const antes = await comoA(request(app).get(`/epi/tipos/${tipoCaId}`));
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoCaId}/estoque`)).send({
      tipo_movimento: "saida",
      quantidade: 1,
      novo_ca: "99999",
    });
    expect(res.status).toBe(200);
    expect(res.body.ca).toBe(antes.body.ca); // CA não mudou
    expect(res.body.estoque_atual).toBe(antes.body.estoque_atual - 1);
  });

  it("trocar o CA reseta os dedups de notificação (não silencia um vencimento futuro do CA novo)", async () => {
    // simula que o CA anterior já tinha sido notificado (vencido e vencendo)
    await pool.query(
      `UPDATE epi_tipos SET ca_notificado_em = CURRENT_DATE, ca_notificado_vencendo_em = validade_ca WHERE id = $1`,
      [tipoCaId]
    );
    const antesDaTroca = await pool.query(`SELECT ca_notificado_em, ca_notificado_vencendo_em FROM epi_tipos WHERE id = $1`, [tipoCaId]);
    expect(antesDaTroca.rows[0].ca_notificado_em).not.toBeNull();
    expect(antesDaTroca.rows[0].ca_notificado_vencendo_em).not.toBeNull();

    await comoA(request(app).patch(`/epi/tipos/${tipoCaId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 1,
      novo_ca: "33333",
      nova_validade_ca: "2032-01-01",
    });

    const depois = await pool.query(`SELECT ca_notificado_em, ca_notificado_vencendo_em FROM epi_tipos WHERE id = $1`, [tipoCaId]);
    expect(depois.rows[0].ca_notificado_em).toBeNull();
    expect(depois.rows[0].ca_notificado_vencendo_em).toBeNull();
  });

  it("técnico não movimenta estoque, então também não troca CA (403)", async () => {
    const res = await comoTecnicoA(request(app).patch(`/epi/tipos/${tipoCaId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 1,
      novo_ca: "44444",
    });
    expect(res.status).toBe(403);
  });

  it("B não vê o histórico de CA de A (isolado por empresa)", async () => {
    const res = await comoB(request(app).get(`/epi/tipos/${tipoCaId}/ca-historico`));
    expect(res.status).not.toBe(200);
  });
});

describe("Encerrar lote anterior (troca de CA)", () => {
  let tipoId: number;

  beforeAll(async () => {
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_encerrar_lote`,
      ca: "A1",
      estoque_minimo: 5,
    });
    tipoId = tipo.body.id;

    // 20 unidades do CA "A1" em mãos antes de qualquer troca
    await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 20,
    });
  });

  it("entrada com novo_ca + encerrar_lote_anterior dá saída exata do que sobrava, não soma", async () => {
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 10,
      novo_ca: "B2",
      nova_validade_ca: "2031-01-01",
      encerrar_lote_anterior: true,
      motivo_encerramento: "Modelo descontinuado",
    });
    expect(res.status).toBe(200);
    // sem encerrar seria 20 + 10 = 30; com o lote anterior encerrado, os 20
    // antigos saem e só os 10 novos ficam
    expect(res.body.estoque_atual).toBe(10);
    expect(res.body.ca).toBe("B2");

    // o snapshot do histórico de CA continua mostrando o que REALMENTE
    // sobrava no instante da troca (20) — não é afetado pelo encerramento
    const historico = await comoA(request(app).get(`/epi/tipos/${tipoId}/ca-historico`));
    expect(historico.body[0].estoque_no_momento).toBe(20);

    const movimentos = await comoA(request(app).get(`/epi/tipos/${tipoId}/movimentos`));
    const saidaDoEncerramento = movimentos.body.find((m: any) => m.tipo_movimento === "saida" && m.motivo === "Modelo descontinuado");
    expect(saidaDoEncerramento).toBeDefined();
    expect(saidaDoEncerramento.quantidade).toBe(20);
  });

  it("sem motivo_encerramento, usa um motivo padrão (nunca fica em branco na auditoria)", async () => {
    // recompõe estoque e CA pra testar de novo isoladamente
    await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({ tipo_movimento: "entrada", quantidade: 15 });
    // agora: 10 (do teste anterior) + 15 = 25 do CA "B2"

    await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 3,
      novo_ca: "C3",
      encerrar_lote_anterior: true,
      // motivo_encerramento omitido de propósito
    });

    const movimentos = await comoA(request(app).get(`/epi/tipos/${tipoId}/movimentos`));
    const saida = movimentos.body.find((m: any) => m.tipo_movimento === "saida" && m.quantidade === 25);
    expect(saida).toBeDefined();
    expect(saida.motivo).toBe("Lote anterior encerrado (troca de CA)");

    const tipo = await comoA(request(app).get(`/epi/tipos/${tipoId}`));
    expect(tipo.body.estoque_atual).toBe(3); // só o lote novo
  });

  it("encerrar_lote_anterior sem novo_ca é ignorado (não é uma troca de CA de verdade)", async () => {
    const antes = await comoA(request(app).get(`/epi/tipos/${tipoId}`));
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 7,
      encerrar_lote_anterior: true,
      motivo_encerramento: "não deveria ter efeito nenhum",
    });
    expect(res.status).toBe(200);
    // sem novo_ca não existe troca, então não existe "lote anterior" pra
    // encerrar — a entrada soma normalmente, sem nenhuma saída extra
    expect(res.body.estoque_atual).toBe(antes.body.estoque_atual + 7);
    expect(res.body.ca).toBe(antes.body.ca);
  });

  it("encerrar_lote_anterior quando não sobrava nada (estoque zerado) não cria saída de 0", async () => {
    const tipoZerado = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_sem_sobra`,
      ca: "X1",
    });
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoZerado.body.id}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 8,
      novo_ca: "Y2",
      encerrar_lote_anterior: true,
      motivo_encerramento: "não deveria gerar saída",
    });
    expect(res.status).toBe(200);
    expect(res.body.estoque_atual).toBe(8); // nada a encerrar, só a entrada

    const movimentos = await comoA(request(app).get(`/epi/tipos/${tipoZerado.body.id}/movimentos`));
    expect(movimentos.body.some((m: any) => m.tipo_movimento === "saida")).toBe(false);
  });

  it("o encerramento do lote anterior também dispara o alerta de estoque baixo quando o saldo final cruza o mínimo", async () => {
    const tipoBaixo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_encerrar_estoque_baixo`,
      ca: "M1",
      estoque_minimo: 10,
    });
    await comoA(request(app).patch(`/epi/tipos/${tipoBaixo.body.id}/estoque`)).send({ tipo_movimento: "entrada", quantidade: 30 });

    const { rows: antes } = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ALERTA_ESTOQUE'`,
      [fx.A.empresaId]
    );

    // troca de CA com só 3 no lote novo + encerra os 30 antigos -> saldo final 3, abaixo do mínimo (10)
    await comoA(request(app).patch(`/epi/tipos/${tipoBaixo.body.id}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 3,
      novo_ca: "N2",
      encerrar_lote_anterior: true,
      motivo_encerramento: "troca de fornecedor",
    });

    const { rows: depois } = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ALERTA_ESTOQUE'`,
      [fx.A.empresaId]
    );
    expect(depois[0].n).toBeGreaterThan(antes[0].n);
  });

  it("técnico não movimenta estoque, então também não encerra lote (403)", async () => {
    const res = await comoTecnicoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 1,
      novo_ca: "Z9",
      encerrar_lote_anterior: true,
    });
    expect(res.status).toBe(403);
  });
});

describe("Alerta de estoque baixo (evento, não cron)", () => {
  let tipoAlertaId: number;

  async function contarNotificacoes() {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int n FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ALERTA_ESTOQUE'`,
      [fx.A.empresaId]
    );
    return rows[0].n as number;
  }

  beforeAll(async () => {
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_alerta_estoque`,
      estoque_minimo: 5,
    });
    tipoAlertaId = tipo.body.id;
    await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 10,
      motivo: "estoque inicial",
    });
  });

  it("saída que NÃO cruza o mínimo não notifica", async () => {
    const antes = await contarNotificacoes();
    await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({ tipo_movimento: "saida", quantidade: 3 });
    // estoque_atual = 7, minimo = 5 -> ainda acima
    expect(await contarNotificacoes()).toBe(antes);
  });

  it("saída que cruza o mínimo notifica (gestores e técnicos)", async () => {
    const antes = await contarNotificacoes();
    const res = await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({ tipo_movimento: "saida", quantidade: 3 });
    // estoque_atual = 4, minimo = 5 -> cruzou agora
    expect(res.body.estoque_atual).toBe(4);
    // uma notificação por gestor/técnico da empresa (mesmo padrão de notificarEpiVencido) — não um valor fixo
    expect(await contarNotificacoes()).toBeGreaterThan(antes);

    const { rows } = await pool.query(
      `SELECT mensagem FROM notificacoes WHERE empresa_id = $1 AND tipo = 'EPI_ALERTA_ESTOQUE' ORDER BY id DESC LIMIT 1`,
      [fx.A.empresaId]
    );
    expect(rows[0].mensagem).toContain("tipo_alerta_estoque");
  });

  it("saída seguinte, ainda abaixo do mínimo, não dispara de novo (dedup)", async () => {
    const antes = await contarNotificacoes();
    await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({ tipo_movimento: "saida", quantidade: 1 });
    // estoque_atual = 3, continua abaixo do mínimo — já tinha sido avisado
    expect(await contarNotificacoes()).toBe(antes);
  });

  it("entrada que recompõe acima do mínimo limpa o dedup, e uma nova queda notifica de novo", async () => {
    await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({ tipo_movimento: "entrada", quantidade: 10 });
    // estoque_atual = 13, acima do mínimo -> dedup limpo

    const antes = await contarNotificacoes();
    await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({ tipo_movimento: "saida", quantidade: 10 });
    // estoque_atual = 3, cruzou de novo
    expect(await contarNotificacoes()).toBeGreaterThan(antes);
  });

  it("registrar uma entrega que cruza o mínimo também notifica", async () => {
    await comoA(request(app).patch(`/epi/tipos/${tipoAlertaId}/estoque`)).send({ tipo_movimento: "entrada", quantidade: 20 });
    // estoque_atual = 23, acima do mínimo -> dedup limpo

    const colaborador = await comoA(request(app).post("/epi/colaboradores")).send({ nome: `${fx.A.marcador}_colab_alerta_estoque` });
    const antes = await contarNotificacoes();
    const entrega = await comoTecnicoA(request(app).post("/epi/entregas")).send({
      colaborador_id: colaborador.body.id,
      assinatura: ASSINATURA,
      foto_identidade: FOTO_IDENTIDADE,
      itens: [{ tipo_id: tipoAlertaId, quantidade: 20, motivo: "entrega_inicial" }],
    });
    expect(entrega.status).toBe(201);
    // estoque_atual = 3, cruzou o mínimo de novo
    expect(await contarNotificacoes()).toBeGreaterThan(antes);
  });

  it("tipo sem estoque_minimo configurado nunca notifica", async () => {
    const semMinimo = await comoA(request(app).post("/epi/tipos")).send({ nome: `${fx.A.marcador}_tipo_sem_minimo` });
    const antes = await contarNotificacoes();
    await comoA(request(app).patch(`/epi/tipos/${semMinimo.body.id}/estoque`)).send({ tipo_movimento: "saida", quantidade: 50 });
    expect(await contarNotificacoes()).toBe(antes);
  });
});

describe("Relatório de rastreabilidade de estoque de EPI", () => {
  let tipoId: number;

  beforeAll(async () => {
    const tipo = await comoA(request(app).post("/epi/tipos")).send({
      nome: `${fx.A.marcador}_tipo_relatorio_estoque`,
      ca: "R1",
    });
    tipoId = tipo.body.id;

    await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({ tipo_movimento: "entrada", quantidade: 20, motivo: "compra inicial" });
    await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({
      tipo_movimento: "entrada",
      quantidade: 5,
      novo_ca: "R2",
      nova_validade_ca: "2032-01-01",
    });
    await comoA(request(app).patch(`/epi/tipos/${tipoId}/estoque`)).send({ tipo_movimento: "saida", quantidade: 2, motivo: "avaria" });
  });

  it("A vê os 4 eventos (2 entradas, 1 saída, 1 troca de CA) misturados numa timeline só", async () => {
    const res = await comoA(request(app).get(`/relatorios/epi-estoque/preview?tipoId=${tipoId}`));
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(4);

    const eventos = res.body.map((e: any) => e.evento).sort();
    expect(eventos).toEqual(["entrada", "entrada", "saida", "troca_ca"]);

    const troca = res.body.find((e: any) => e.evento === "troca_ca");
    expect(troca.detalhe).toContain("R1");
    expect(troca.detalhe).toContain("R2");
    expect(troca.quantidade).toBeNull();

    const saida = res.body.find((e: any) => e.evento === "saida");
    expect(saida.detalhe).toBe("avaria");
    expect(saida.quantidade).toBe(2);
  });

  it("B não vê os eventos de estoque de A (isolado por empresa)", async () => {
    const res = await comoB(request(app).get(`/relatorios/epi-estoque/preview?tipoId=${tipoId}`));
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(0);
  });

  it("filtro por tipoId de outro tipo não traz os eventos desse", async () => {
    const outroTipo = await comoA(request(app).post("/epi/tipos")).send({ nome: `${fx.A.marcador}_tipo_relatorio_outro` });
    const res = await comoA(request(app).get(`/relatorios/epi-estoque/preview?tipoId=${outroTipo.body.id}`));
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(0);
  });

  it("exporta em Excel (xlsx) com status 200", async () => {
    const res = await comoA(request(app).get(`/relatorios/epi-estoque?tipoId=${tipoId}`));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
  });
});
