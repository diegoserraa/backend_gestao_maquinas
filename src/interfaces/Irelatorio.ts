/** Paginação de tela — opcional: quando omitida, o método devolve TUDO sem
 * LIMIT/OFFSET (usado pela exportação em Excel, que precisa do relatório
 * inteiro, nunca só da página visível). */
export interface FiltrosPaginacao {
  pagina?: number;
  porPagina?: number;
}

/** Retorno padrão de todo método paginável: os itens da página pedida (ou
 * todos, se a paginação não foi pedida) + o total de linhas que o filtro
 * encontra no banco (pra calcular quantas páginas existem). totalItens
 * nunca é limitado pela página — sempre reflete o filtro inteiro. */
export interface Paginado<T> {
  itens: T[];
  totalItens: number;
}

export interface FiltrosRelatorioOS extends FiltrosPaginacao {
  empresaId: string;
  dataInicial?: string;
  dataFinal?: string;
  setorId?: number;
  maquinaId?: number;
  status?: string;
  tipoManutencao?: string;
  /** só O.S. marcadas como "máquina parada" na abertura (ver IordemServico) */
  apenasParada?: boolean;
}

export interface FiltrosRelatorioMaquina extends FiltrosPaginacao {
  empresaId: string;
  dataInicial?: string;
  dataFinal?: string;
  setorId?: number;
  maquinaId?: number;
}

export interface RelatorioOS {
  id: number;
  maquina_nome: string;
  setor_nome: string;
  descricao: string | null;
  status: string;
  tipo_manutencao: string | null;
  prioridade: string | null;
  tecnico_nome: string | null;
  solicitante_nome: string | null;
  data_abertura: Date | null;
  data_atribuicao: Date | null;
  data_inicio_atendimento: Date | null;
  data_resolucao: Date | null;
  resolucao: string | null;
  motivo_cancelamento: string | null;
  valor_gasto: number | null;
  id_parceiro: number | null;
  valor_parceiro: number | null;
  tempo_pausado_segundos: number | null;
  // "máquina parada" (v1 enxuto) — respondido só na abertura, duração sempre
  // calculada na consulta (nunca guardada) — ver DashboardRepository.obterResumoParadas
  maquina_parada: boolean;
  motivo_parada: string | null;
  tempo_parado_segundos: number | null;
}

export interface FiltrosRelatorioTecnico extends FiltrosPaginacao {
  empresaId: string;
  dataInicial?: string;
  dataFinal?: string;
}

export interface RelatorioProdutividadeTecnico {
  tecnico_id: number;
  tecnico_nome: string;

  // no período filtrado
  os_finalizadas: number;
  os_finalizadas_prioritarias: number; // prioridade ALTA ou CRITICA
  tempo_medio_atendimento_segundos: number | null; // início -> resolução, descontando pausa

  // estado ATUAL (independe do período — é a fila de hoje)
  os_em_aberto: number;
}

/** Reaproveita o mesmo filtro de Indicadores por Máquina (empresa/período/setor/máquina) */
export type FiltrosRelatorioAlerta = FiltrosRelatorioMaquina;

export interface RelatorioAlertaMonitoramento {
  id: number;
  maquina_id: number;
  maquina_nome: string;
  setor_nome: string | null;
  chave: string; // "temperatura" | "vibracao" | "sinal"
  nivel: string; // "atencao" | "critico" | "sem_sinal"
  valor: number | null;
  limite: number | null;
  status: string; // "aberto" | "resolvido" | "convertido"
  detalhe: string | null;
  ordem_servico_id: number | null;
  aberto_em: Date;
  resolvido_em: Date | null;
  duracao_segundos: number;
}

/** Reaproveita o mesmo filtro de Indicadores por Máquina (empresa/período/setor/máquina) */
export type FiltrosRelatorioInspecao = FiltrosRelatorioMaquina;

/** Uma linha por INSPEÇÃO (não por pergunta) — contagens já agregadas,
 * igual ao resto dos relatórios desse arquivo (ver RelatorioIndicadorMaquina). */
export interface RelatorioInspecao {
  id: number;
  maquina_id: number;
  maquina_nome: string;
  setor_nome: string | null;
  modelo_nome: string;
  tecnico_nome: string | null;
  criado_em: Date;
  total_itens: number;
  total_ok: number;
  total_reprovados: number;
  total_na: number;
  teve_os: boolean;
  os_pendentes: number;
  os_finalizadas: number;
  os_canceladas: number;
  /** "1. Pergunta — observação; 3. Outra pergunta" — só os itens "nao_ok" */
  itens_reprovados: string | null;
  /** derivado, não vem do banco — ver RelatorioService.calcularSituacao */
  situacao: "ok" | "pendente" | "resolvida" | "cancelada" | "sem_os";
}

export interface FiltrosRelatorioEstoqueEpi {
  empresaId: string;
  dataInicial?: string;
  dataFinal?: string;
  tipoId?: number;
}

/** Uma linha por EVENTO de rastreabilidade — entrada, saída (incluindo o
 * encerramento de lote anterior) ou troca de CA, numa timeline só (ver
 * RelatorioRepository.estoqueEpi, que faz UNION ALL de epi_estoque_movimentos
 * e epi_ca_historico). `id` é prefixado por origem pra nunca colidir entre
 * as duas tabelas. */
export interface RelatorioEstoqueEpiItem {
  id: string;
  data: Date;
  evento: "entrada" | "saida" | "troca_ca";
  tipo_id: number;
  tipo_nome: string;
  quantidade: number | null;
  detalhe: string | null;
  responsavel_nome: string | null;
  /** quantidade em estoque IMEDIATAMENTE depois desse evento (soma corrida
   * de todas as entradas/saídas daquele tipo, calculada no banco) — null em
   * troca_ca, que não move quantidade. É o que deixa o relatório legível pra
   * quem não é da área: cada linha já mostra "ficou com quantos" sem precisar
   * somar as linhas anteriores de cabeça. */
  saldo_apos: number | null;
  /** repetido em toda linha de propósito — evita um round-trip à parte só
   * pra nome da empresa no cabeçalho do PDF (ver epiEstoqueRelatorioPdf.ts) */
  empresa_nome: string;
}

export interface RelatorioIndicadorMaquina {
  maquina_id: number;
  maquina_nome: string;
  setor_nome: string | null;

  os_abertas: number;
  os_atribuidas: number;
  os_canceladas: number;
  os_em_andamento: number;
  os_pausadas: number;
  total_os: number;
  os_finalizadas: number;

  mttr_segundos: number | null;
  mtbf_segundos: number | null;
  tempo_atendimento_segundos: number | null;

  corretivas: number;
  preventivas: number;

  ultima_os_abertura: Date | null;
  ultima_manutencao: Date | null;
}