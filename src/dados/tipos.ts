// Tipos usados pelo painel. Espelham as tabelas do Supabase (ver ESPEC.md / BACKEND.md).

export type TipoAgenda = 'ENTRADA' | 'SAIDA' | 'REVISTORIA' | 'CONSTATACAO';
export type Mobilia = 'sem' | 'semi' | 'mobiliado';
export type ChavesLocal = 'imobiliaria' | 'portaria' | 'inquilino' | 'cofre' | 'condominio' | 'outro';
export type SituacaoRevisao = 'em_revisao' | 'liberada' | 'em_contestacao' | 'encerrada';
export type TipoLink = 'fotos' | 'contestacao' | 'assinatura';
export type Papel = 'inquilino' | 'locador' | 'imobiliaria' | 'outro';
/** Resposta da Renova a um item contestado. Na tela (12/11/2026): Procede = 'corrigido' (texto corrigido) ou
 *  'revistoria' (conferir de novo); Não procede = 'mantido'; Manutenção = 'manutencao' (responsabilidade do locador). */
export type RespostaSituacao = 'mantido' | 'corrigido' | 'revistoria' | 'manutencao';
/** Vistoria não acompanhada: período em vez de horário (no banco, portal_agenda.inicio = "Manhã" | "Tarde"). */
export type Periodo = 'manha' | 'tarde';

/** Ocupação de um horário fixo ou período do dia na região (rv_vagas). limite/livre null = sem limite. */
/** Lotação de um horário por região da agenda (rv_limites_horario): vistoriadores da região − folga. */
export interface LimiteRegiao {
  grupo: string; // PIRACICABA | SOROCABA | LIMEIRA | PAULINIA | CERQUILHO E TIETÊ
  rotulo: string;
  vistoriadores: number;
  limite: number;
}
/** Painel › Ajustes › Vistoriadores por região (rv_equipe_regioes). */
export interface EquipeRegioes {
  pode_editar: boolean;
  folga: number;
  vistoriadores: { email: string; nome: string; regioes: string[]; tem_login: boolean }[];
  opcoes: string[];
  regioes: LimiteRegiao[];
}

export interface Vaga {
  slot: string; // "09:00" … "16:00" | "Manhã" | "Tarde"
  tipo: 'horario' | 'periodo';
  ocupadas: number;
  limite: number | null;
  livre: number | null;
}

/** Rescisão do portal atual (linha de rv_listar_rescisoes) + região derivada da imobiliária. */
export interface Rescisao {
  id: string;
  numero: number | null;
  imob_id: string | null;
  imobiliaria: string | null;
  imovel: string | null; // endereço em texto
  cidade: string | null;
  contrato: string | null;
  inq_nome: string | null;
  inq_whats: string | null;
  inq_email: string | null;
  loc_nome: string | null;
  loc_whats: string | null;
  loc_email: string | null;
  data_aviso: string | null; // AAAA-MM-DD
  data_limite: string | null;
  data_desocupacao: string | null;
  vistoria_em: string | null; // timestamptz
  agenda_id: string | null;
  codigo_rv: string | null;
  vist_email: string | null;
  etapa: string | null; // etapa do portal (aviso, orcamento, …)
  status: string | null; // 'ativa' | 'cancelada' …
  laudo_liberado_em: string | null;
  laudo_url: string | null;
  criado_em: string | null;
  /** Região (portal_agenda.grupo) da imobiliária — preenchida no painel a partir de rv_imobiliarias. */
  regiao: string | null;
}

/** Resultado da busca global (código RV ou endereço). */
export interface ResultadoBusca {
  tipo: 'agendamento' | 'vistoria' | 'imovel' | 'rescisao';
  codigo_rv: string | null;
  titulo: string;
  detalhe: string;
  link: string;
}

export interface Membro {
  email: string;
  nome: string;
  regiao: string | null;
}

export interface Imobiliaria {
  id: string;
  nome: string;
  cidade: string | null;
  regiao: string | null;
}

export interface Pessoa {
  id: string;
  nome: string;
  documento: string | null;
  email: string | null;
  whats: string | null;
}

// ---------- Partes do contrato (sem cadastro de pessoas: vivem só no agendamento e na vistoria) ----------

export type PapelParte = 'locador' | 'locatario' | 'fiador' | 'caucionante' | 'procurador' | 'testemunha' | 'administradora' | 'outro' | ''; // '' = ainda não escolhido (a 3ª parte em diante nasce assim)

/** Sócio / representante de uma parte pessoa jurídica. */
export interface SocioParte {
  nome: string;
  documento?: string | null; // só dígitos (CPF)
  cargo?: string | null; // ex.: "Sócio"
  /** Assina POR PROCURAÇÃO (p.p.) pela empresa — ex.: a imobiliária pelo locador (Tiago, 28/11/2026). Aqui o nome é o do
   *  procurador (pessoa ou empresa) e o documento pode ser CNPJ. Na folha de assinaturas: a razão social e, embaixo, "p.p. Nome". */
  pp?: boolean;
  cpf_completo?: boolean; // laudo mostra o CPF por inteiro (padrão: mascarado)
  assinado_em?: string | null; // só leitura (laudo)
}

/** Uma parte do contrato (portal_agenda.partes / rv_revisoes.partes; normalizada por rv_partes_validas). */
export interface Parte {
  papel: PapelParte;
  papel_livre?: string | null; // papel 'outro'
  tipo: 'pf' | 'pj';
  nome: string; // razão social, se pj — o único campo obrigatório
  documento?: string | null; // CPF ou CNPJ, só dígitos (a imobiliária pode receber mascarado)
  email?: string | null;
  whats?: string | null;
  procurador_de?: string | null; // papel 'procurador': nome de quem ele representa
  socios?: SocioParte[];
  cpf_completo?: boolean; // laudo mostra o CPF por inteiro (padrão: mascarado)
  assinado_em?: string | null;
}

/** rv_vistoria_partes: as efetivas e de onde vieram. */
export interface PartesVistoria {
  partes: Parte[];
  origem: 'vistoria' | 'agendamento' | 'entrada' | 'locacao' | 'nenhuma';
}

export interface Imovel {
  id: string;
  chave_endereco?: string;
  cep: string | null;
  logradouro: string;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  tipo: string | null;
  m2: number | null;
  mobilia: Mobilia | null;
  planejados: boolean | null;
  imob_id: string | null;
  codigo_imobiliaria: string | null;
  obs: string | null;
}

/** Garantia locatícia (rótulos em ui/Garantia.tsx). */
export type Garantia = 'fianca' | 'caucao' | 'fiador' | 'titulo' | 'credaluga' | 'loft' | 'credpago' | 'garantidora' | 'sem';

export interface Locacao {
  id: string;
  imovel_id: string;
  imob_id: string | null;
  inquilino_id: string | null;
  locador_id: string | null;
  inquilino?: Pessoa | null;
  locador?: Pessoa | null;
  inicio: string | null;
  fim: string | null;
  contrato: string | null;
  garantia?: Garantia | null;
  ativo: boolean;
}

/** Linha de portal_agenda (colunas antigas + novas). */
/** Serviço extra marcado no agendamento. Só sinaliza (a cobrança do telhado segue a regra do ambiente na vistoria). */
export type ExtraAgenda = 'telhado' | 'drone';
export const EXTRAS_AGENDA: ExtraAgenda[] = ['telhado', 'drone'];
export const ROTULO_EXTRA: Record<ExtraAgenda, string> = { telhado: 'Vistoria de telhado', drone: 'Drone' };

export interface Agendamento {
  id: string;
  /** Cancelada (rv_agendas_canceladas, Tiago 26/11/2026): fica na agenda em laranja, só para consulta. */
  cancelada?: { motivo: string | null; por: string | null; por_tipo: string; em: string };
  dia: string; // AAAA-MM-DD
  inicio: string | null; // "AAAA-MM-DDTHH:MM" (formato do painel atual)
  tipo: string;
  empresa: string | null; // nome da imobiliária
  imovel: string | null; // endereço em texto
  bairro: string | null;
  cidade: string | null;
  m2: number | null;
  mobiliado: boolean | null;
  vist_email: string | null;
  vist_nome: string | null;
  obs: string | null;
  grupo: string | null;
  imovel_id: string | null;
  mobilia: Mobilia | null;
  planejados: boolean | null;
  chaves_local: ChavesLocal | null;
  chaves_contato: string | null;
  locacao_id: string | null;
  garantia?: Garantia | null;
  codigo_rv?: string | null;
  /** Acompanhada → inicio "AAAA-MM-DDTHH:MM"; não acompanhada → inicio "Manhã" | "Tarde". */
  acompanhada?: boolean | null;
  imob_id?: string | null;
  /** 'rv' = criado pelo painel novo (null = painel atual). */
  origem_painel?: string | null;
  origem_id?: string | null;
  /** Partes do contrato informadas no agendamento (portal_agenda.partes). */
  partes?: Parte[] | null;
  /** Código interno do cliente/imobiliária (ex.: CA0028) — aparece na lista e no laudo no lugar do REVIST. */
  codigo_cliente?: string | null;
  /** Serviços extras pedidos no agendamento (portal_agenda.extras): vistoria de telhado, drone. */
  extras?: ExtraAgenda[] | null;
  /** PDF da vistoria inicial (bucket rescisoes). */
  entrada_pdf_path?: string | null;
  /** ZIP com as fotos da entrada (só a Renova anexa; Tiago 26/11/2026). */
  entrada_zip_path?: string | null;
}

/** O que o formulário de agendamento manda salvar. */
export interface AgendamentoForm {
  id?: string;
  imovel: Imovel;
  tipo: TipoAgenda;
  dia: string;
  hora: string; // horário fixo "HH:MM" (acompanhada) ou "Manhã" | "Tarde"
  acompanhada: boolean;
  vist_email: string;
  imob_id: string | null;
  m2: number | null;
  mobilia: Mobilia | null;
  planejados: boolean | null;
  chaves_local: ChavesLocal | null;
  chaves_contato: string;
  /** Locação já ligada ao agendamento (histórico do imóvel); o formulário não cria mais locação nem pessoa. */
  locacao_id: string | null;
  garantia: Garantia | null;
  obs: string;
  /** Partes do contrato (opcional; undefined = não mexe). Gravadas por rv_agenda_partes_salvar. */
  partes?: Parte[];
  /** Código interno do cliente (ex.: CA0028). Vazio = usa o do cadastro do imóvel. */
  codigo_cliente?: string;
  /** Serviços extras (vistoria de telhado, drone); undefined = não mexe. */
  extras?: ExtraAgenda[];
  /** Vistoria inicial do sistema (saída/revistoria): id em app_vistorias; null = tira; undefined = não mexe. */
  origem_id?: string | null;
}

export interface VistoriaResumo {
  id: string;
  tipo: string;
  status: string;
  endereco: string;
  vistoriador_email: string;
  vistoriador_nome: string;
  agenda_id: string | null;
  data: string | null;
  total_fotos: number;
  fotos_confirmadas: number;
  atualizado_em: string;
  /** null = vistoria ainda não concluída no app (sem revisão). */
  situacao: SituacaoRevisao | null;
  concluida?: boolean;
  imovel_id?: string | null;
  contestacoes_abertas?: number;
  /** Achados da IA abertos (0 para imobiliária). */
  achados_abertos?: number;
  /** 'IA' quando a vistoria foi liberada automaticamente pela IA. */
  revisor_email?: string | null;
  liberada_em?: string | null;
  liberada_pela_ia?: boolean;
  ia_em?: string | null;
  imob_id?: string | null;
  imobiliaria?: string | null;
  codigo_rv?: string | null;
}

// ---------- Laudo montado a partir do snapshot ----------

export interface FotoLaudo {
  id: string;
  caminho: string; // caminho no bucket "vistorias"
  midia: 'foto' | 'video';
  confirmada: boolean; // já chegou ao servidor
  url?: string; // URL assinada (preenchida depois)
  mini?: string; // URL assinada da miniatura
  legenda?: string;
  /** Incluída pelo ADM master no painel (dá para excluir). */
  painel?: boolean;
  /** Marcação feita no app ("Defeito: Trinca"); entra na sugestão de reparos. */
  marcacao?: string;
}

export interface ItemLaudo {
  id: string;
  numero: string; // "1.2"
  nome: string;
  texto: string; // descricao (ou texto corrigido por cima)
  textoOriginal?: string; // texto do app, quando há correção
  correcaoIa?: Correcao; // correção da IA que vale (escrita e/ou fato; 'aplicada' = para conferir, 'aceita' = conferida)
  correcaoManual?: Correcao;
  sugestoes: Correcao[]; // sugestões de fato da IA esperando Aceitar/Rejeitar
  entrada?: { texto: string; fotos: FotoLaudo[]; numero?: string }; // saída: o mesmo item na entrada
  entradaItemId?: string;
  subitem: boolean;
  /** Item incluído pelo painel (num ambiente do painel ou a mais num ambiente do app). */
  painel?: boolean;
  /** Incluído pelo login da imobiliária (30/11/2026): só ela (e a Renova) altera. */
  porImob?: boolean;
  classificacao?: string;
  reparo?: string;
  entradaTexto?: string;
  /** Saída: 'igual' | 'alterado' | 'novo'; revistoria: 'aprovado' | 'reprovado' (como o app gravou). */
  situacao?: string;
  /** Ficha do item como veio do app (objeto ou JSON em texto): defeitos da IA e reparos ajustados/manuais. */
  ficha?: unknown;
  fotos: FotoLaudo[];
  /** Fotos/vídeos que o ADM master tirou do laudo (dá para restaurar). */
  fotosRemovidas?: FotoLaudo[];
}

/** Ambiente incluído pelo painel (rv_ambiente_painel_salvar). `id` vazio = novo. */
export interface DadosAmbientePainel {
  id?: string;
  nome: string;
  /** 'extra' = itens a mais num ambiente que veio do app (`id` = o id desse ambiente). */
  tipo: 'comum' | 'telhado' | 'extra';
  itens: { id?: string; nome: string; descricao: string }[];
}

export interface AmbienteLaudo {
  id: string;
  numero: number;
  nome: string;
  /** Criado pelo painel (dá para editar e excluir pelo web). */
  painel?: boolean;
  /** Criado pelo login da imobiliária (30/11/2026). */
  porImob?: boolean;
  /** 'telhado' = Vistoria de telhado (imagens de drone): vídeo de até 2 min. */
  tipo?: string;
  observacao?: string;
  itens: ItemLaudo[];
}

export interface CabecalhoLaudo {
  id: string;
  tipo: string;
  endereco: string;
  data: string | null;
  /** Momento em que o vistoriador tocou em "concluir" (não é necessariamente o fim da visita). */
  fim?: string | null;
  vistoriador: string;
  tipoImovel?: string;
  metragem?: number | null;
  observacoes?: string;
  /** Chaves como o app gravou (não travam a conclusão desde 12/11/2026). `com` null = não informado. */
  chaves?: { com: boolean | null; quantidade: number; local: string; motivo: string; fotos: number };
}

export interface Laudo {
  cabecalho: CabecalhoLaudo;
  ambientes: AmbienteLaudo[];
  /** Medidores (energia, água, gás) do snapshot, com as fotos de cada um. */
  medidores?: MedidorLaudo[];
  /** Fotos das chaves (item `chaves:{vistoria}` do app): entram no ZIP de fotos. */
  fotosChaves?: FotoLaudo[];
  /** Fotos das chaves tiradas do laudo pelo painel (para restaurar). */
  fotosChavesRemovidas?: FotoLaudo[];
  totalFotos: number;
  fotosFaltando: number;
}

/** O que o painel grava num medidor (mesmos campos do app). */
export interface DadosMedidor { nao_possui: boolean; ligado: boolean | null; numero: string; leitura: string; sem_acesso: boolean; motivo_sem_acesso: string }

/** Medidor do snapshot (tabela medidor do app). itemId = `medidor:{vistoria}:{tipo}`, o mesmo das fotos e dos achados. */
export interface MedidorLaudo {
  tipo: string;
  rotulo: string;
  itemId: string;
  naoPossui: boolean;
  ligado: boolean | null;
  numero: string;
  leitura: string;
  /** "Sem acesso ao medidor" (app) e o motivo. */
  semAcesso?: boolean;
  motivoSemAcesso?: string;
  /** Corrigido/incluído pelo painel (rv_alterar_medidor): quem e quando. */
  painel?: { por: string; em: string; criado?: boolean };
  /** Ainda não existe no snapshot: linha vazia para a equipe incluir pelo painel. */
  ausente?: boolean;
  /** Fotos do app tiradas do laudo pelo ADM master (dá para restaurar). */
  fotosRemovidas?: FotoLaudo[];
  /** Saída/revistoria: a leitura do mesmo medidor na entrada. */
  leituraEntrada?: string;
  fotos: FotoLaudo[];
}

export interface AlteracaoIa {
  de: string;
  para: string;
  motivo: string;
  tipo: 'escrita' | 'fato';
}

/** origem: 'manual' (revisor) ou 'ia'. tipo 'fato' = sugestão da IA (de → para) que o revisor aceita ou rejeita. */
export type SituacaoCorrecao = 'aplicada' | 'sugerida' | 'aceita' | 'rejeitada' | 'desfeita' | 'substituida';
export interface Correcao {
  id: string;
  vistoria_id: string;
  item_id: string;
  ambiente: string | null;
  item: string | null;
  texto_original: string | null;
  texto_corrigido: string;
  por: string | null;
  em: string;
  origem?: 'manual' | 'ia' | null;
  situacao?: SituacaoCorrecao | null;
  tipo?: 'escrita' | 'fato' | null;
  alteracoes?: AlteracaoIa[] | null;
  avisos?: string[] | null;
}

export type Gravidade = 'alta' | 'media' | 'baixa';
/** Achado da IA (rv_ia_achados): algo que pode ter faltado ou não bate com as fotos. */
export interface AchadoIa {
  id: string;
  vistoria_id: string;
  ambiente_id?: string | null;
  origem?: 'ia' | 'regra' | null;
  item_id: string | null; // null = achado geral da vistoria
  tipo: string;
  gravidade: Gravidade;
  descricao: string;
  evidencia: string | null;
  foto_indice: number | null; // índice (0 = primeira) da foto do item que mostra o achado
  situacao: 'aberto' | 'resolvido' | 'ignorado';
  justificativa: string | null;
  em: string;
}
/** Execução da IA por item (item_id null = revisão geral). */
export interface ExecucaoIa {
  item_id: string | null;
  situacao: 'concluida' | 'erro' | 'rodando';
  em: string;
  erro?: string | null;
}

/** rv_ajustes (chave/valor). */
export interface Ajustes {
  /** Liberação pela IA para TODAS as imobiliárias (padrão: desligada). */
  liberacao_automatica: boolean;
  /** Imobiliárias com a liberação pela IA ligada (rv_liberacao_auto_imobs). null = servidor ainda sem a escolha por
   *  imobiliária: vale só o interruptor geral. */
  liberacao_imobs?: { id: string; nome: string }[] | null;
  /** App: medidores antes dos ambientes (rv_ajustes.medidores_no_inicio; padrão ligado). Desligado, os medidores só
   *  travam o envio da vistoria. */
  medidores_no_inicio?: boolean;
}

export interface Refazer {
  id: string;
  vistoria_id: string;
  ambiente_id: string;
  item_id: string | null;
  motivo: string;
  situacao: 'pendente' | 'feito' | 'cancelado';
  por: string | null;
  em: string;
}

export interface LinkExterno {
  id: string;
  token: string; // '' para a imobiliária (rv_imob_links não devolve o token)
  tipo: TipoLink;
  papel: Papel;
  vistoria_id: string;
  expira_em: string;
  cancelado_em: string | null;
  criado_em: string;
  criado_por: string | null;
  acessos: number;
  ultimo_acesso: string | null;
  /** Reinício da contestação pelo ADM master (rv_reiniciar_contestacao). */
  reaberturas?: number;
  reaberto_em?: string | null;
}

export interface Revisao {
  vistoria_id: string;
  situacao: SituacaoRevisao;
  revisor_email: string | null;
  liberada_em: string | null;
  obs: string | null;
  ia_em?: string | null; // quando a IA passou pela vistoria inteira
  codigo_rv?: string | null;
  imob_id?: string | null;
  data_laudo?: string | null; // data do laudo mudada pelo administrador da imobiliária (null = automática)
  medidores_posicao?: 'inicio' | 'fim' | null; // posição dos medidores escolhida neste laudo (null = padrão da imobiliária)
  chaves?: ChavesLaudo | null; // chaves corrigidas no painel (null = vale o que o app gravou)
}

/** rv_ia_pendentes / painel-ia {acao:"pendentes"}. rodando: item_id ('' = revisão geral). */
export interface IaPendentes {
  itens_total: number;
  itens_pendentes: string[];
  rodando: string[];
  geral_concluida: boolean;
  ia_em: string | null;
  /** Revisão em lote (Message Batches, 50% mais barata; rv_ia_lote). ativo = a fila cuida das vistorias recém-concluídas. */
  lote?: { ativo: boolean; fila: number; enviado: number; desde: string | null; ultimo_erro: string | null } | null;
}

/** rv_bloqueios_liberacao (e error.details de rv_liberar). */
export type CodigoBloqueio = 'nao_concluida' | 'achados' | 'ia_pendente' | 'ia_geral_pendente' | 'sugestoes' | 'refazer';
export interface Bloqueio {
  codigo: CodigoBloqueio | string;
  quantidade: number;
  mensagem: string;
  itens?: string[];
}
export interface BloqueiosLiberacao {
  pode: boolean;
  bloqueios: Bloqueio[];
  /** Só para o ADM master: os bloqueios valem como aviso; estes (não concluída no app) continuam impedindo. */
  master?: boolean;
  bloqueios_duros?: string[];
}

export interface Assinatura {
  id: string;
  nome: string;
  documento: string | null;
  papel: Papel;
  aceite_em: string;
  /** código (hash) do laudo no momento da assinatura (rv_hash_laudo) */
  hash_snapshot?: string | null;
}

export interface RevisaoCompleta {
  /** código (hash) do laudo como está agora (rv_hash_laudo), quando dá para ler; compara com o das assinaturas */
  hashLaudo?: string | null;
  resumo: VistoriaResumo;
  laudo: Laudo;
  revisao: Revisao;
  correcoes: Correcao[];
  refazer: Refazer[];
  links: LinkExterno[];
  assinaturas: Assinatura[];
  achados: AchadoIa[];
  execucoes: ExecucaoIa[];
  contestacoes: ContestacaoResumo[];
  /** Só gestor (null para imobiliária): o que falta a IA revisar, pelo banco. */
  iaPendentes: IaPendentes | null;
  /** Saída: classificação de cada alteração conferida pelo revisor contra a entrada (rv_classificacoes), por item. */
  classificacoes?: Record<string, ClassificacaoConferida>;
}

/** Classificação conferida pelo revisor (Tiago, 28/11/2026): obrigatória em toda alteração da saída para liberar. */
export type ClassificacaoSaida = 'dano' | 'desgaste' | 'alteracao' | 'manutencao' | 'ja_constava';
export interface ClassificacaoConferida {
  classificacao: ClassificacaoSaida;
  obs: string | null;
  por: string;
  em: string;
}

// ---------- Contestações ----------

export interface Apontamento {
  id: string;
  contestacao_id: string;
  ambiente_id: string | null;
  ambiente: string | null;
  item_id: string | null;
  item: string | null;
  texto: string;
  fotos: string[]; // caminhos no bucket "contestacoes"
  fotosUrl?: string[];
  resposta: string | null;
  resposta_situacao: RespostaSituacao | null;
  respondido_por: string | null;
  respondido_em: string | null;
  /** texto editado pela equipe Renova (português ou conteúdo indevido) */
  texto_editado_em?: string | null;
  /** histórico das edições: só a equipe Renova recebe (rv_apontamentos_edicoes) */
  edicoes?: { texto_antes: string; texto_depois: string; motivo: string; por: string; em: string }[];
}

/** Sugestão de resposta da IA para um item contestado (painel-ia, ação sugerir_contestacao). Só sugestão. */
export interface SugestaoContestacao {
  decisao: 'procede' | 'nao_procede' | 'manutencao';
  /** Só em "procede": corrigir o texto agora ou pedir revistoria. */
  caminho: 'corrigir' | 'revistoria' | '';
  confianca: 'alta' | 'media' | 'baixa';
  analise: string;
  resposta: string;
  texto_corrigido: string;
  base_legal: string[];
  conferir: string;
  fotos_laudo: number;
  fotos_pessoa: number;
}

export interface ContestacaoResumo {
  id: string;
  vistoria_id: string;
  endereco: string;
  papel: Papel;
  /** Quem contestou, conferido pelo CPF com as partes do laudo ou corrigido pela equipe (Tiago, 28/11/2026). */
  parte?: 'locador' | 'locatario' | null;
  parte_origem?: 'cpf' | 'manual' | null;
  nome: string | null;
  enviada_em: string | null;
  situacao: 'aberta' | 'respondida' | 'encerrada';
  total: number;
  respondidos: number;
  /** Quem contestou (o link pede nome, CPF e e-mail antes de começar): mascarados para todos. */
  cpf_mascarado?: string | null;
  email_mascarado?: string | null;
}

/** Quadro de contestações (todas de uma vez, Tiago 03/11/2026): o resumo + o que precisa para decidir sem abrir. */
export interface ContestacaoQuadro extends ContestacaoResumo {
  codigo_rv: string | null;
  imob_id: string | null;
  imobiliaria: string | null;
  /** fim do prazo do link de contestação (rv_links.expira_em) */
  prazo: string | null;
  itens: { id: string; ambiente: string | null; item: string | null; texto: string; respondido: boolean; editado?: boolean }[];
}

export interface ContestacaoCompleta extends ContestacaoResumo {
  /** CPF e e-mail completos de quem contestou: só a equipe Renova recebe (rv_contestacao_identidade). */
  identidade?: { cpf: string; email: string } | null;
  apontamentos: Apontamento[];
  laudo: Laudo | null; // para mostrar o texto do item contestado
  /** imóvel da vistoria (rv_revisoes.imovel_id) — "Agendar revistoria" já abre com ele */
  imovel_id?: string | null;
}

export interface EventoLinha {
  quando: string;
  tipo: 'agendamento' | 'vistoria' | 'locacao';
  titulo: string;
  detalhe: string;
  link?: string;
}

// ---------- Página externa (Edge Function painel-publico) ----------

export interface ApontamentoPublico {
  ambiente_id: string;
  item_id: string;
  texto: string;
  fotos: string[];
}

export interface FotoPublica {
  url: string;
  legenda?: string;
  midia?: string;
}
export interface ItemPublico {
  id: string;
  numero: number | string;
  nome: string;
  texto: string;
  corrigido?: boolean;
  classificacao?: string;
  reparo?: string;
  fotos: FotoPublica[];
}
export interface ApontamentoEnviado {
  id: string;
  ambiente_id: string;
  ambiente: string;
  item_id: string;
  item: string;
  texto: string;
  fotos: { caminho: string; url: string | null }[];
  resposta: string | null;
  resposta_situacao: RespostaSituacao | null;
  respondido_em: string | null;
}

export interface DadosPublicos {
  /** vencido: link de contestação já enviada aberto depois do prazo, só para a consulta pelo CPF. */
  link: { tipo: TipoLink; papel: Papel; expira_em: string; vencido?: boolean };
  situacao_revisao?: string;
  imobiliaria: { nome: string } | null;
  vistoria: { id: string; tipo: string; endereco: string; data: string | null; vistoriador: string; codigo_rv?: string | null };
  ambientes: { id: string; numero: number | string; nome: string; itens: ItemPublico[] }[];
  /** Enviada: o carregamento traz só o resumo (apontamentos vazio); os itens e as respostas vêm de "consultar" com o CPF. */
  contestacao?: { id: string; situacao: string; nome?: string; enviada_em?: string | null; cpf_mascarado?: string | null; identificada?: boolean; consulta_por_cpf?: boolean; apontamentos: ApontamentoEnviado[] } | null;
  assinatura?: { aceite_em: string; nome: string } | null;
  limites?: { fotos_por_apontamento: number; texto: number; nome: number };
}

// ---------- Perfis e acessos ----------

/** rv_minhas_imobiliarias (uma por usuário) + região de rv_imobiliarias. */
export interface ImobDoUsuario {
  id: string;
  nome: string;
  cidade?: string | null;
  regiao?: string | null;
  /** Administrador da imobiliária: corrige o texto dos laudos liberados dela (rv_minhas_imobs_admin). */
  admin?: boolean;
}

export type Perfil =
  | { tipo: 'gestor'; email: string; /** ADM master (rv_eh_master): libera concluída com pendências, corrige e imprime sem trava. */ master?: boolean }
  | { tipo: 'imob'; email: string; imobs: ImobDoUsuario[] }
  | { tipo: 'nenhum'; email: string };

export interface AcessoImob {
  user_id: string;
  email: string;
  nome: string;
  papel?: string | null;
  criado_em: string | null;
  ultimo_login: string | null;
}

/** O que a imobiliária manda ao pedir um agendamento (rv_imob_agendar). */
export interface PedidoImob {
  imob_id: string;
  tipo: TipoAgenda;
  dia: string;
  hora: string; // "HH:MM" (acompanhada) ou "Manhã" | "Tarde"
  acompanhada: boolean;
  imovel_id: string | null;
  imovel: Partial<Imovel> | null; // endereço novo (quando não escolheu um do cadastro)
  m2: number | null;
  mobilia: Mobilia | null;
  planejados: boolean | null;
  chaves_local: ChavesLocal | null;
  chaves_contato: string;
  garantia: Garantia | null;
  obs: string;
  /** Partes do contrato (opcional) — vão em p_dados.partes de rv_imob_agendar. */
  partes: Parte[];
  /** Código do contrato (o da imobiliária, ex.: CA0028): sai no cartão do laudo. */
  codigo_cliente?: string;
  /** Serviços extras (vistoria de telhado, drone). */
  extras?: ExtraAgenda[];
}

/** Agendamento lido para a imobiliária editar (rv_imob_agendamento). */
export interface AgendamentoImob extends Agendamento {
  /** A imobiliária ainda pode editar: sem vistoriador, sem vistoria no app, sem frustrada e data por vir. */
  editavel: boolean;
  /** Por que não pode mais (texto pronto para a tela). */
  bloqueio: string | null;
  /** Pedido feito pela própria imobiliária no painel: muda também tipo, imóvel e observações. */
  proprio: boolean;
  /** Só o que a imobiliária escreveu nas observações (sem as marcas do sistema). */
  obs_usuario: string | null;
}

/** O que a imobiliária manda ao editar o agendamento (rv_imob_editar_agendamento). */
export interface EdicaoImob extends PedidoImob {
  id: string;
  /** Não mexeu em data, horário nem tipo: o banco mantém exatamente como está. */
  manter_quando: boolean;
  /** Escolheu outro imóvel (só no pedido da própria imobiliária). */
  trocar_imovel: boolean;
  /** Manda o código do contrato só quando mudou. */
  codigo_mudou: boolean;
}

// ---------- Atribuição automática (backend/supabase/sql/atribuicao_auto.sql) ----------

/** Situação da atribuição do agendamento (rv_agenda_atribuicoes.situacao). */
export type SituacaoAtribuicao = 'aguardando' | 'sugerida' | 'sem_candidato' | 'atribuida' | 'aprovada' | 'trocada' | 'sem_vistoriador' | 'recusada';

/** Aceite do vistoriador no app (aceite_vistoria.sql): null = não exigido / atribuição antiga. */
export type Aceite = 'pendente' | 'aceita' | 'recusada' | 'vencida' | null;

export interface RecusaVistoriador {
  email: string;
  nome: string | null;
  motivo: string | null;
  em: string | null;
  /** quem registrou: o próprio e-mail ou 'auto' (prazo vencido) */
  por?: string | null;
}

/** Candidato de rv_sugerir_vistoriador (do melhor para o pior). */
export interface CandidatoVistoriador {
  posicao: number;
  email: string;
  nome: string;
  pontos: number;
  disponivel: boolean;
  motivo: string;
}

/** rv_agenda_atribuicao_info: gestor recebe tudo; imobiliária só o andamento. */
export interface AtribuicaoInfo {
  agenda_id: string;
  recebida_em: string | null;
  situacao: SituacaoAtribuicao | null;
  modo: string | null;
  vist_nome: string | null;
  atribuida_em: string | null;
  automatica: boolean | null;
  app_visto_em: string | null;
  aceite?: Aceite;
  aceite_em?: string | null;
  // só gestor
  aceite_prazo?: string | null;
  aceite_motivo?: string | null;
  recusas?: RecusaVistoriador[];
  motivo?: string | null;
  candidatos?: CandidatoVistoriador[];
  sugerido_email?: string | null;
  sugerido_nome?: string | null;
  atribuida_por?: string | null;
}

export type ModoAtribuicao = 'automatica' | 'sugerida' | 'manual';

/** rv_ajustes 'atribuicao' (rv_atribuicao_config / rv_salvar_atribuicao). */
export interface AtribuicaoCfg {
  ativa: boolean;
  modo: ModoAtribuicao;
  criterio: string; // regiao+carga+horario[+historico][+qualidade]
  aplicar_em_portal: boolean;
  aceitar_sem_regiao: boolean;
  max_por_dia: number;
  max_por_periodo: number;
  duracao_min: number;
  duracao_grande_min: number;
  notificar_equipe: boolean;
  notificar_imob: boolean;
  /** O vistoriador precisa aceitar no app (padrão true) e em quantos minutos (padrão 120). */
  exigir_aceite: boolean;
  prazo_aceite_min: number;
  /** Fila de e-mails do portal entregando? (só leitura) */
  fila_email_ok?: boolean;
}

export interface ResultadoAtribuicao {
  ok: boolean;
  situacao?: SituacaoAtribuicao;
  vist_email?: string | null;
  vist_nome?: string | null;
  motivo?: string | null;
}

/** Uma troca do Localizar e substituir (ou da aba Português) num item. */
export interface TrocaTexto {
  item_id: string;
  ambiente: string;
  item: string;
  /** Texto que a tela mostrou (o banco confere que ainda é o atual). */
  texto_antes: string;
  texto_novo: string;
  alteracoes?: AlteracaoIa[];
}
export interface ResultadoTroca {
  ids: string[];
  /** Correções da IA (para conferir) que ficaram por baixo da troca. */
  substituidas: string[];
  itens: number;
}

/** Data do laudo alterada pelo administrador da imobiliária (rv_data_laudo_situacao). Datas "AAAA-MM-DD". */
export interface SituacaoDataLaudo {
  pode: boolean;
  motivo: string | null; // por que não pode (sem permissão, laudo assinado)
  data_laudo: string | null; // definida pelo administrador (null = automática)
  data_automatica: string | null; // a da liberação
  data_vistoria: string | null; // quando a vistoria foi feita (mínimo)
  maxima: string; // até um ano para a frente
}

/** Registro de alterações da data do laudo (rv_log_datas_laudo, só ADM master). */
export interface AlteracaoDataLaudo {
  id: string;
  vistoria_id: string;
  em: string;
  por: string;
  por_nome: string | null;
  data_anterior: string | null;
  data_nova: string | null;
  data_automatica: string | null;
  data_vistoria: string | null;
  futura: boolean;
  motivo: string;
  codigo_rv: string | null;
  endereco: string | null;
  imobiliaria: string | null;
}

/** Registro de alterações estruturais (rv_log_alteracoes, só ADM master): quem, quando, o que mudou. */
export interface AlteracaoRegistrada {
  id: number;
  em: string;
  quem: string;
  quem_nome: string | null;
  tabela: string;
  chave: string | null;
  op: 'insert' | 'update' | 'delete';
  campos: string[] | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
}

/** Visita frustrada: o vistoriador foi e a vistoria não aconteceu (rv_visitas_frustradas; registrada no app). */
export type MotivoFrustrada = 'morador_ausente' | 'sem_acesso' | 'imovel_impedido' | 'cancelada_na_hora';
export interface VisitaFrustrada {
  id: string;
  agenda_id: string;
  motivo: MotivoFrustrada;
  motivo_rotulo: string;
  obs: string | null;
  foto_path: string;
  lat: number | null;
  lng: number | null;
  dist_m: number | null; // distância do endereço do agendamento, em metros
  registrada_em: string;
  registrada_por: string;
  situacao: 'registrada' | 'anulada';
  cobrar: boolean;
  cobranca_motivo: string | null; // por que a equipe isentou / voltou a cobrar / anulou
  cobranca_por: string | null;
  cobranca_em: string | null;
  imob_id: string | null; // null = a equipe precisa escolher a imobiliária para cobrar
  fechamento_mes: string | null; // já lançada no fechamento deste mês
  dia: string;
  tipo: string;
  imovel: string | null;
  empresa: string | null;
  codigo_rv: string | null;
  vistoriador: string | null;
  vistoriador_nome: string | null;
}

/** Posição dos medidores neste laudo (rv_medidores_do_laudo): a que vale, se foi escolhida no laudo e o padrão da imobiliária. */
/** Chaves de um laudo: `com` null = não informado. */
/** texto: descrição livre das chaves escrita pela equipe (vale no lugar do texto do app). */
export interface ChavesLaudo { com: boolean | null; quantidade: number; local: string; motivo: string; texto?: string }
/** rv_chaves_do_laudo: o que vale hoje, se foi corrigido no painel e o que o vistoriador gravou no app. */
export interface ChavesDoLaudo { atual: ChavesLaudo; propria: boolean; do_app: ChavesLaudo }

export interface MedidoresDoLaudo {
  posicao: 'inicio' | 'fim';
  propria: boolean;
  padrao: 'inicio' | 'fim';
}
