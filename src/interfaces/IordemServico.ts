export interface IOrdemServico {
  id?: number;
  maquina_id: number;
  descricao: string;
  status: string;
  data_abertura?: string;
  tipo_manutencao?: string;
  resolucao?: string;
  data_resolucao?: string;
  prioridade?: string;
  id_tecnico?: number | null;
  valor_gasto?: number;
  id_parceiro?: number | null;
  execucao_externa?: boolean;

  valor_parceiro?: number | null;


  // novas colunas
  id_solicitante?: number;
  data_atribuicao?: string;
  id_atribuido_por?: number;
  data_inicio_atendimento?: string;
  motivo_cancelamento?: string;
  data_cancelamento?: string;

  // pausa: tempo já pausado (pausas encerradas), início da pausa em curso e o motivo dela
  tempo_pausado_segundos?: number;
  pausada_em?: string | null;
  motivo_pausa?: string | null;
  // só na leitura: segundos da pausa em curso até agora (calculado pelo banco)
  pausa_atual_segundos?: number;
  // só na leitura: nome de quem abriu a O.S.
  solicitante_nome?: string | null;

  // "máquina parada" — respondido só na abertura (v1 enxuto, sem histórico de
  // janelas); duração sempre calculada na consulta, nunca guardada aqui
  maquina_parada?: boolean;
  motivo_parada?: string | null;

  // amarra a O.S. ao plano de manutenção preventiva que a gerou (null =
  // O.S. manual, ou preventiva "legada" pelo campo único da máquina)
  plano_manutencao_id?: number | null;

  // só na leitura (buscarPorId): essa O.S. nasceu de um item reprovado na
  // Inspeção? Se sim, o frontend exige foto no fechamento antes de finalizar.
  veio_de_inspecao?: boolean;
}

export interface IPausaOS {
  id: number;
  os_id: number;
  motivo: string;
  pausada_em: string;
  retomada_em: string | null;
  pausada_por: number | null;
  pausada_por_nome: string | null;
  retomada_por: number | null;
  retomada_por_nome: string | null;
  duracao_segundos: number | null;
}
