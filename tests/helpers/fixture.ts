import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../../src/database/connection";

/**
 * Cria DUAS empresas descartáveis (A e B) com dados próprios e apaga tudo
 * no final. Tudo que os testes criam leva o prefixo abaixo, então uma
 * limpeza nunca encosta em dado real.
 *
 * O sufixo aleatório é essencial: o vitest roda os arquivos de teste em
 * paralelo (cada um com seu próprio registro de módulos — este arquivo é
 * reimportado do zero por arquivo), e um prefixo FIXO fazia o `afterAll`
 * de um arquivo (limparTudo) apagar a empresa que OUTRO arquivo ainda
 * estava usando no meio de um teste — causa real de falhas intermitentes
 * só quando a suíte inteira roda junto (isolado sempre passava). Como
 * este valor é calculado uma vez no carregamento do módulo, e cada
 * arquivo de teste tem sua própria cópia do módulo, cada arquivo acaba
 * com um prefixo único sozinho, sem precisar mudar nenhum outro arquivo.
 */
export const PREFIXO = `__TESTE_VITEST__${crypto.randomBytes(3).toString("hex")}_`;
export const SENHA = "Teste@123";

export interface Lado {
  empresaId: string;
  setorId: number;
  maquinaId: number;
  osId: number;
  parceiroId: number;
  adminId: number;
  tecnicoId: number;
  notificacaoId: number;
  adminEmail: string;
  tokenAdmin: string;
  tokenTecnico: string;
  gestorId: number;
  tokenGestor: string;
  operadorId: number;
  tokenOperador: string;
  tecnico2Id: number;
  tokenTecnico2: string;
  marcador: string;
}

export interface UsuarioTeste {
  id: number;
  nome: string;
  email: string;
  role: string;
  token: string;
}

export interface Fixture {
  A: Lado;
  B: Lado;
}

const TABELAS_POR_EMPRESA = [
  "auditoria_admin",
  "auditoria_permissoes",
  "usuario_permissoes",
  "empresa_configuracoes",
  "telemetria_alertas",
  "telemetria_alerta_estado",
  "telemetria_atual",
  "telemetria_leituras",
  "maquina_parametros",
  "anexos",
  // inspecao_respostas não tem empresa_id próprio (escopada via inspecao_id
  // -> inspecoes), limpa via cascade junto com "inspecoes" abaixo
  "inspecoes",
  "inspecao_modelos",
  // epi_entrega_itens não tem empresa_id próprio (escopado via entrega_id ->
  // epi_entregas), limpa via cascade junto com "epi_entregas" abaixo
  "epi_entregas",
  "epi_estoque_movimentos",
  "epi_ca_historico",
  "epi_tipos",
  // epi_grupo_tipos não tem empresa_id próprio (escopado via grupo_id ->
  // epi_grupos), limpa via cascade junto com "epi_grupos"; colaboradores.grupo_id
  // é SET NULL ao apagar o grupo, então a ordem aqui não quebra nada
  "epi_grupos",
  "colaboradores",
  "notificacoes",
  "push_subscriptions",
  "os_pausas",
  "ordens_servico",
  "maquinas",
  "setores",
  "parceiros",
  "usuarios",
];

function token(id: number, role: string, empresaId: string) {
  return jwt.sign({ id, role, empresa_id: empresaId }, process.env.JWT_SECRET!, {
    expiresIn: "1h",
  });
}

async function criarLado(letra: "A" | "B", hash: string): Promise<Lado> {
  const marcador = `${PREFIXO}${letra}`;

  const emp = await pool.query(
    `INSERT INTO empresas (nome) VALUES ($1) RETURNING id`,
    [`${marcador}_empresa`]
  );
  const empresaId: string = emp.rows[0].id;

  const insUser = async (papel: string, role: string) => {
    const email = `${marcador.toLowerCase()}_${papel}@vitest.local`;
    const r = await pool.query(
      `INSERT INTO usuarios (nome, email, senha, role, empresa_id)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [`${marcador}_${papel}`, email, hash, role, empresaId]
    );
    return { id: r.rows[0].id as number, email };
  };

  const admin = await insUser("admin", "ADMIN");
  const tecnico = await insUser("tecnico", "TECNICO");
  const tecnico2 = await insUser("tecnico2", "TECNICO");
  const gestor = await insUser("gestor", "GESTOR");
  const operador = await insUser("operador", "OPERADOR");

  const setor = await pool.query(
    `INSERT INTO setores (nome, descricao, empresa_id) VALUES ($1,$2,$3) RETURNING id`,
    [`${marcador}_setor`, "setor de teste", empresaId]
  );

  const maq = await pool.query(
    `INSERT INTO maquinas (nome, modelo, fabricante, ano, setor_id, status, empresa_id)
     VALUES ($1,'Modelo','Fab',2024,$2,'ativa',$3) RETURNING id`,
    [`${marcador}_maquina`, setor.rows[0].id, empresaId]
  );

  const parc = await pool.query(
    `INSERT INTO parceiros (nome, cnpj, empresa_id) VALUES ($1,$2,$3) RETURNING id`,
    [`${marcador}_parceiro`, letra === "A" ? "00000000000001" : "00000000000002", empresaId]
  );

  const os = await pool.query(
    `INSERT INTO ordens_servico
       (maquina_id, descricao, status, tipo_manutencao, prioridade, data_abertura, id_solicitante, empresa_id)
     VALUES ($1,$2,'ABERTA','CORRETIVA','ALTA', NOW(), $3, $4) RETURNING id`,
    [maq.rows[0].id, `${marcador}_os`, admin.id, empresaId]
  );

  const notif = await pool.query(
    `INSERT INTO notificacoes (usuario_id, titulo, mensagem, tipo, empresa_id)
     VALUES ($1,$2,'mensagem','INFO',$3) RETURNING id`,
    [admin.id, `${marcador}_notificacao`, empresaId]
  );

  await pool.query(
    `INSERT INTO telemetria_atual (maquina_id, temperatura, vibracao, horas_ligadas, empresa_id)
     VALUES ($1, 50, 1, 10, $2)`,
    [maq.rows[0].id, empresaId]
  );

  return {
    empresaId,
    setorId: setor.rows[0].id,
    maquinaId: maq.rows[0].id,
    osId: os.rows[0].id,
    parceiroId: parc.rows[0].id,
    adminId: admin.id,
    tecnicoId: tecnico.id,
    notificacaoId: notif.rows[0].id,
    adminEmail: admin.email,
    tokenAdmin: token(admin.id, "ADMIN", empresaId),
    tokenTecnico: token(tecnico.id, "TECNICO", empresaId),
    gestorId: gestor.id,
    tokenGestor: token(gestor.id, "GESTOR", empresaId),
    operadorId: operador.id,
    tokenOperador: token(operador.id, "OPERADOR", empresaId),
    tecnico2Id: tecnico2.id,
    tokenTecnico2: token(tecnico2.id, "TECNICO", empresaId),
    marcador,
  };
}

/**
 * Cria um funcionário de teste numa das empresas.
 * - `permissoes` informado: fica exatamente com essa lista (já "inicializado", sem padrão automático);
 * - omitido: fica sem inicializar, e o backend aplica o padrão do tipo na primeira requisição.
 */
export async function criarUsuarioTeste(
  lado: Lado,
  opcoes: { role: string; permissoes?: string[]; ativo?: boolean }
): Promise<UsuarioTeste> {
  const sufixo = Math.random().toString(36).slice(2, 9);
  const nome = `${lado.marcador}_${opcoes.role.toLowerCase()}_${sufixo}`;
  const email = `${nome.toLowerCase()}@vitest.local`;

  const r = await pool.query(
    `INSERT INTO usuarios (nome, email, senha, role, empresa_id, ativo, permissoes_inicializadas)
     VALUES ($1,$2,'x',$3,$4,$5,$6) RETURNING id`,
    [nome, email, opcoes.role, lado.empresaId, opcoes.ativo ?? true, opcoes.permissoes !== undefined]
  );
  const id: number = r.rows[0].id;

  if (opcoes.permissoes && opcoes.permissoes.length > 0) {
    await pool.query(
      `INSERT INTO usuario_permissoes (usuario_id, permissao, empresa_id)
       SELECT $1, p, $3 FROM unnest($2::text[]) AS p`,
      [id, opcoes.permissoes, lado.empresaId]
    );
  }

  return { id, nome, email, role: opcoes.role, token: token(id, opcoes.role, lado.empresaId) };
}

/** Apaga qualquer resto de execuções anteriores que tenham quebrado no meio. */
export async function limparTudo(): Promise<void> {
  const { rows } = await pool.query(
    `SELECT id FROM empresas WHERE nome LIKE $1`,
    [`${PREFIXO}%`]
  );
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return;

  // Tarefas assíncronas do app (motor de alertas, notificações) podem gravar alguma linha
  // enquanto limpamos; se isso causar conflito de chave, é só repetir a limpeza.
  for (let tentativa = 1; ; tentativa++) {
    try {
      for (const t of TABELAS_POR_EMPRESA) {
        await pool.query(`DELETE FROM ${t} WHERE empresa_id = ANY($1::uuid[])`, [ids]);
      }
      await pool.query(`DELETE FROM empresas WHERE id = ANY($1::uuid[])`, [ids]);
      return;
    } catch (erro: any) {
      if (tentativa >= 4 || erro?.code !== "23503") throw erro;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

export async function criarFixture(): Promise<Fixture> {
  await limparTudo();
  const hash = await bcrypt.hash(SENHA, 4);
  const A = await criarLado("A", hash);
  const B = await criarLado("B", hash);
  return { A, B };
}

export async function fecharPool(): Promise<void> {
  await pool.end();
}

export { pool };
