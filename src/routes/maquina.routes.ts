import { Router, RequestHandler } from "express";
import { validarBody, protegerParamsNumericos } from "../middlewares/validate";
import { exigir, exigirQualquer, pode } from "../middlewares/permissao";
import { LEITURA_DE_APOIO } from "../permissoes/catalogo";
import { maquinaSchema, vinculoExternoSchema } from "../schemas/maquina";
import { inspecaoAtivarSchema } from "../schemas/inspecao";
import { planoManutencaoSchema, clonarPlanosSchema } from "../schemas/planoManutencao";
import { MaquinaController } from "../controllers/MaquinaController";
import { upload } from "../middlewares/uploadMiddleware";

const maquinaRoutes = Router();
protegerParamsNumericos(maquinaRoutes);

const maquinaController = new MaquinaController();

// a lista de máquinas alimenta outras telas (O.S., relatórios, monitoramento): leitura de apoio
const lerMaquinas = exigirQualquer(LEITURA_DE_APOIO.maquinas);

maquinaRoutes.get("/", lerMaquinas, maquinaController.listar);
// etiquetas para imprimir (antes de "/:id"): quem cadastra máquinas é quem imprime os QR Codes
maquinaRoutes.get("/etiquetas", exigir("maquinas.criar"), maquinaController.etiquetas);
maquinaRoutes.get("/:id", lerMaquinas, maquinaController.buscarPorId);

// a permissão vem ANTES do upload: quem não pode não chega a enviar arquivo
maquinaRoutes.post("/", exigir("maquinas.criar"), upload.single("imagem"), validarBody(maquinaSchema), maquinaController.criar);
maquinaRoutes.put("/:id", exigir("maquinas.editar"), upload.single("imagem"), validarBody(maquinaSchema), maquinaController.atualizar);
maquinaRoutes.delete("/:id", exigir("maquinas.excluir"), maquinaController.excluir);
maquinaRoutes.patch("/:id/status", exigir("maquinas.alterar_status"), maquinaController.alternarStatus);
// ativar/desativar no módulo de Monitoramento (dashboard só mostra quem está ativo aqui)
maquinaRoutes.patch("/:id/monitoramento", exigir("monitoramento.configurar_limites"), maquinaController.alternarMonitoramento);

// ativar/desativar no módulo de Inspeção + escolher modelo/periodicidade
// (validação de corpo de verdade aqui, diferente do toggle cru acima: são
// campos que andam juntos, não um boolean só)
maquinaRoutes.patch("/:id/inspecao", exigir("inspecao.configurar_modelos"), validarBody(inspecaoAtivarSchema), maquinaController.alternarInspecao);

// "Vincular máquina do cliente" — cadastro enxuto pra quem gerencia o parque
// em outro sistema e só quer plugar o sensor aqui. A permissão exigida segue
// o módulo de destino (body.modulo): mesma permissão da tela "Adicionar
// máquinas" (Monitoramento) ou da tela "Máquinas" de Inspeção — checada aqui
// porque ainda não validamos o corpo (body.modulo cru), então o zod default
// ainda não foi aplicado; por isso o fallback replica o mesmo default do schema.
const permissaoVinculoExterno: RequestHandler = (req, res, next) => {
    const permissao = req.body?.modulo === "inspecao" ? "inspecao.configurar_modelos" : "monitoramento.configurar_limites";
    return pode(req, permissao) ? next() : res.status(403).json({ error: "Acesso negado", permissao_necessaria: [permissao] });
};
maquinaRoutes.post("/vinculo-externo", permissaoVinculoExterno, validarBody(vinculoExternoSchema), maquinaController.criarVinculoExterno);

// O.S. da máquina: devolve só as que o usuário pode ver (o controller aplica o escopo)
maquinaRoutes.get("/:id/os", exigir("maquinas.ver"), maquinaController.listarOsPorMaquina);

// PIN de 6 dígitos pra vincular um ESP32 novo a esta máquina (digita na telinha dele)
maquinaRoutes.post("/:id/pareamento", exigir("maquinas.editar"), maquinaController.gerarPareamento);

// Planos de manutenção preventiva (vários por máquina, cada um com seu próprio ritmo)
maquinaRoutes.get("/:id/planos-manutencao", lerMaquinas, maquinaController.listarPlanosManutencao);
maquinaRoutes.post("/:id/planos-manutencao", exigir("maquinas.editar"), validarBody(planoManutencaoSchema), maquinaController.criarPlanoManutencao);
maquinaRoutes.post("/:id/planos-manutencao/clonar", exigir("maquinas.editar"), validarBody(clonarPlanosSchema), maquinaController.clonarPlanosManutencao);
maquinaRoutes.put("/:id/planos-manutencao/:planoId", exigir("maquinas.editar"), validarBody(planoManutencaoSchema), maquinaController.atualizarPlanoManutencao);
maquinaRoutes.delete("/:id/planos-manutencao/:planoId", exigir("maquinas.editar"), maquinaController.excluirPlanoManutencao);

export { maquinaRoutes };
