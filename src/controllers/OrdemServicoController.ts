import { Request, Response } from "express";
import { lerPagina, responderPagina } from "../utils/paginacao";
import { escopoOS, pode } from "../middlewares/permissao";

import { OrdemServicoService } from "../services/OrdemServicoService";
import { OrdemServicoRepository } from "../repositories/OrdemServicoRepository";
import { UsuarioRepository } from "../repositories/UsuarioRepository";

import { NotificacaoSistemaService } from "../services/notificacaoSistemaService";
import { NotificacaoService } from "../services/NotificacaoService";
import { PushNotificationService } from "../services/PushNotificationService";
import { MaquinaRepository } from "../repositories/MaquinaRepository";
import { SugestaoIAService } from "../services/SugestaoIAService";


const ordemServicoRepository =
  new OrdemServicoRepository();

const usuarioRepository =
  new UsuarioRepository();
  const maquinaRepository =
  new MaquinaRepository();


const notificacaoSistemaService =
  new NotificacaoSistemaService(
    new NotificacaoService(),
    new PushNotificationService()
  );


const ordemServicoService =
  new OrdemServicoService(
    ordemServicoRepository,
    usuarioRepository,
    notificacaoSistemaService,
    maquinaRepository
  );


const sugestaoIAService = new SugestaoIAService();

export class OrdemServicoController {

  private service = ordemServicoService;
  private sugestaoIA = sugestaoIAService;


  listar = async (req: Request, res: Response) => {

    const { itens, total } =
      await this.service.listar(
        req.empresaId!,
        lerPagina(req, { padrao: 500, maximo: 1000 }),
        escopoOS(req) === "proprias" ? req.user!.id : null
      );

    return responderPagina(res, itens, total);

  };


  buscarPorId = async (req: Request, res: Response) => {

    const os =
      await this.service.buscarPorId(
        Number(req.params.id),
        req.empresaId!
      );

    return res.json(os);

  };


  // sob demanda (botão "Gerar sugestão" na tela) — nunca automático, cada
  // chamada custa uma requisição à API da Anthropic (+ buscas na web)
  gerarSugestaoIA = async (req: Request, res: Response) => {

    const sugestao =
      await this.sugestaoIA.gerar(
        Number(req.params.id),
        req.empresaId!
      );

    return res.json(sugestao);

  };


  criar = async (req: Request, res: Response) => {

    // solicitante é sempre quem está logado; escolher o técnico já na abertura
    // exige a permissão de atribuir (quem só abre a O.S. deixa isso pro gestor)
    const dados = {
      ...req.body,
      id_solicitante: req.user!.id,
      id_tecnico: pode(req, "os.atribuir") ? req.body.id_tecnico : undefined
    };

    const os =
      await this.service.criar(
        dados,
        req.empresaId!
      );

    return res
      .status(201)
      .json(os);

  };


indicadoresPorMaquina = async (
  req: Request,
  res: Response
) => {

  // indicadores somam as O.S. de toda a empresa: sem "ver todas", devolve zerado
  if (escopoOS(req) !== "todas") {
    return res.json({
      osAbertas: 0,
      mttrSegundos: null,
      mtbfSegundos: null,
      tempoAtendimentoSegundos: null,
    });
  }

  const indicadores =
    await this.service.indicadoresPorMaquina(
      Number(req.params.maquinaId),
      req.empresaId!
    );

  return res.json(indicadores);

};

  atribuir = async (req: Request, res: Response) => {

    // quem atribuiu é sempre quem está logado (o corpo já é validado por zod)
    if(req.body.externo){

      const externa =
        await this.service.atribuirExterno(
          Number(req.params.id),
          req.user!.id,
          req.empresaId!
        );

      return res.json(externa);

    }

    const os =
      await this.service.atribuir(
        Number(req.params.id),
        req.body.id_tecnico,
        req.user!.id,
        req.empresaId!
      );


    return res.json(os);

  };


  iniciar = async (req: Request, res: Response) => {

    const { maquina_confirmada_id } = req.body;

    const os =
      await this.service.iniciar(
        Number(req.params.id),
        req.empresaId!,
        maquina_confirmada_id
      );

    return res.json(os);

  };


finalizar = async (req: Request, res: Response) => {

    const {
      resolucao,
      valor_gasto,
      id_parceiro,
      valor_parceiro
    } = req.body;


    const os =
      await this.service.finalizar(
        Number(req.params.id),
        resolucao,
        req.empresaId!,
        valor_gasto,
        id_parceiro,
        valor_parceiro
      );


    return res.json(os);

};


  cancelar = async (req: Request, res: Response) => {

    const {
      motivo_cancelamento
    } = req.body;


    const os =
      await this.service.cancelar(
        Number(req.params.id),
        motivo_cancelamento,
        req.empresaId!
      );


    return res.json(os);

  };

  pausar = async (req: Request, res: Response) => {

    const os =
      await this.service.pausar(
        Number(req.params.id),
        req.body.motivo,
        req.user!.id,
        req.empresaId!
      );

    return res.json(os);

  };


  retomar = async (req: Request, res: Response) => {

    const os =
      await this.service.retomar(
        Number(req.params.id),
        req.user!.id,
        req.empresaId!
      );

    return res.json(os);

  };


  listarPausas = async (req: Request, res: Response) => {

    const pausas =
      await this.service.listarPausas(
        Number(req.params.id),
        req.empresaId!
      );

    return res.json(pausas);

  };

}
