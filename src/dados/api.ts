// Contrato de acesso a dados do painel. Toda leitura/escrita passa por aqui:
// real.ts (Supabase) e demo.ts (dados fictícios) implementam a mesma interface.
import type {
  AcessoImob, Agendamento, Ajustes, BloqueiosLiberacao, Rescisao, ResultadoBusca, Vaga, AgendamentoForm, Assinatura, ContestacaoCompleta, ContestacaoQuadro, ContestacaoResumo, EventoLinha,
  Imobiliaria, Imovel, LinkExterno, Locacao, Membro, Papel, Parte, PartesVistoria, PedidoImob, AgendamentoImob, EdicaoImob, Perfil, Pessoa, RespostaSituacao,
  RevisaoCompleta, SituacaoRevisao, TipoLink, VistoriaResumo, Garantia, MedidoresDoLaudo, DadosMedidor, DadosAmbientePainel, ChavesDoLaudo, ChavesLaudo, SugestaoContestacao,
  AtribuicaoCfg, AtribuicaoInfo, CandidatoVistoriador, ModoAtribuicao, ResultadoAtribuicao, EquipeRegioes, LimiteRegiao, ResultadoTroca, TrocaTexto,
  SituacaoDataLaudo, AlteracaoDataLaudo, AlteracaoRegistrada, VisitaFrustrada, ClassificacaoSaida } from './tipos';

/** O que a resposta precisa além do texto: o texto corrigido e, para o caminho antigo, o item contestado. */
export interface RespostaExtra {
  textoCorrigido?: string;
  vistoria_id: string;
  ambiente_id: string | null;
  item_id: string | null;
  ambiente: string;
  item: string;
  /** texto vigente do item no laudo */
  texto_atual: string | null;
}

export interface Sessao {
  email: string;
}

export interface Agendado {
  id: string;
  codigo_rv: string | null;
}

/** rv_agendar_da_rescisao: saída sempre acompanhada → hora = um dos horários fixos ("HH:MM"). */
export interface AgendamentoDaRescisao {
  dia: string;
  hora: string;
  vist_email: string | null; // só gestor
  obs: string;
  garantia?: Garantia | null;
}

export interface NovoLink {
  vistoria_id: string;
  tipo: TipoLink;
  papel: Papel;
  dias: number; // 1–10
  pessoa_id?: string | null;
}

/** Escopo das leituras: gestor vê tudo; imobiliária só o que é dela (imobId). */
export interface Escopo {
  imobId?: string | null;
}

export interface Dados {
  // Sessão e perfil
  sessao(): Promise<Sessao | null>;
  aoMudarSessao(cb: (s: Sessao | null) => void): () => void;
  entrar(email: string, senha: string): Promise<void>;
  recuperarSenha(email: string): Promise<void>;
  definirSenha(senha: string): Promise<void>;
  sair(): Promise<void>;
  /** gestor (app_eh_gestor) → painel completo; imobiliária (rv_eh_imob) → painel reduzido; senão "sem acesso". */
  perfil(): Promise<Perfil>;

  // Cadastros auxiliares
  membros(): Promise<Membro[]>;
  imobiliarias(): Promise<Imobiliaria[]>;

  // Agenda (portal_agenda)
  agenda(de: string, ate: string, escopo?: Escopo): Promise<Agendamento[]>;
  agendamento(id: string): Promise<Agendamento | null>;
  /** Grava o imóvel, o agendamento e (se `f.partes` veio) as partes do contrato (rv_agenda_partes_salvar). Não cria
   *  mais locação nem pessoa: a locação já ligada continua (histórico do imóvel) se o imóvel não mudou. */
  salvarAgendamento(f: AgendamentoForm): Promise<Agendado>;
  /** Pedido de agendamento feito pela imobiliária (rv_imob_agendar). */
  imobAgendar(p: PedidoImob): Promise<Agendado>;
  /** Agendamento da imobiliária para a tela de edição, com `editavel`/`bloqueio` (rv_imob_agendamento). */
  imobAgendamento(imobId: string, id: string): Promise<AgendamentoImob | null>;
  /** Imobiliária edita o agendamento enquanto não tem vistoriador (rv_imob_editar_agendamento). */
  imobEditarAgendamento(p: EdicaoImob): Promise<Agendado>;
  /** Ocupação dos 6 horários fixos + Manhã/Tarde do dia na região (rv_vagas). */
  vagas(dia: string, regiao: string | null): Promise<Vaga[]>;
  /** Vistoria do app ligada ao agendamento (rv_vistorias.agenda_id), se já existe. */
  vistoriaDoAgendamento(a: Agendamento, escopo?: Escopo): Promise<VistoriaResumo | null>;
  /** Gestor atribui ou troca o vistoriador (rv_atribuir_vistoriador). */
  atribuirVistoriador(agendaId: string, vistEmail: string | null): Promise<void>;
  /** Andamento da atribuição de cada agendamento (rv_agenda_atribuicao_info; imobiliária só as dela). */
  atribuicaoInfo(ids: string[]): Promise<AtribuicaoInfo[]>;
  /** Candidatos com o motivo, do melhor para o pior (rv_sugerir_vistoriador; só gestor). */
  sugerirVistoriador(agendaId: string): Promise<CandidatoVistoriador[]>;
  /** Escolhe o melhor e atribui (ou só sugere) — rv_atribuir_auto; só gestor. */
  atribuirAuto(agendaId: string, modo?: Exclude<ModoAtribuicao, 'manual'>): Promise<ResultadoAtribuicao>;
  /** Ajuste da atribuição automática (rv_atribuicao_config / rv_salvar_atribuicao; só gestor). */
  atribuicaoConfig(): Promise<AtribuicaoCfg>;
  salvarAtribuicao(c: Partial<AtribuicaoCfg>): Promise<AtribuicaoCfg>;
  /** Vistoriadores por região e lotação da agenda (rv_equipe_regioes; só gestor, edita master/administrativo). */
  equipeRegioes(): Promise<EquipeRegioes>;
  definirRegioesVistoriador(email: string, regioes: string[]): Promise<void>;
  /** Limite de vistorias acompanhadas por horário em cada região da agenda (rv_limites_horario). */
  limitesHorario(): Promise<LimiteRegiao[]>;
  /** Data do laudo: o administrador da imobiliária pode mudar? (rv_data_laudo_situacao) */
  situacaoDataLaudo(vistoriaId: string): Promise<SituacaoDataLaudo>;
  /** Muda a data do laudo (null = volta à automática), com o motivo; fica no registro do ADM master. */
  alterarDataLaudo(vistoriaId: string, data: string | null, motivo: string): Promise<{ mudou: boolean; futura?: boolean }>;
  /** Registro das alterações da data do laudo (só ADM master). */
  logDatasLaudo(): Promise<AlteracaoDataLaudo[]>;
  /** Registro de alterações estruturais da operação (quem, quando, antes e depois; só ADM master). */
  logAlteracoes(): Promise<AlteracaoRegistrada[]>;
  /** Visitas frustradas no período (a equipe vê todas; a imobiliária as dela; o vistoriador as que registrou). */
  frustradas(de: string, ate: string): Promise<VisitaFrustrada[]>;
  /** Endereço (URL assinada, 1 h) da foto registrada na visita frustrada. */
  urlFotoFrustrada(caminho: string): Promise<string | null>;
  /** Equipe Renova: isentar, voltar a cobrar, anular ou escolher a imobiliária da visita frustrada (sempre com motivo). */
  corrigirFrustrada(id: string, f: { cobrar: boolean; motivo: string; anular?: boolean; imob?: string | null }): Promise<{ cobrar: boolean; situacao: string; lancada: boolean }>;
  /** Garantia locatícia da vistoria (agenda; senão o contrato) — só a equipe Renova. */
  garantiaDaVistoria(vistoriaId: string): Promise<Garantia | null>;
  /** Medidores em cima ou embaixo neste laudo — só a equipe Renova. */
  medidoresDoLaudo(vistoriaId: string): Promise<MedidoresDoLaudo | null>;
  /** Escolhe a posição neste laudo (null = voltar ao padrão da imobiliária); o PDF liberado sai de novo. */
  alterarMedidores(vistoriaId: string, posicao: 'inicio' | 'fim' | null): Promise<{ mudou: boolean }>;
  /** Corrige ou inclui um medidor (igual ao app); `dados` null desfaz e volta ao que o app mandou — só a equipe Renova. */
  alterarMedidor(vistoriaId: string, tipo: string, dados: DadosMedidor | null): Promise<{ mudou: boolean }>;
  /** Padrão de escrita da imobiliária, por tipo de vistoria (null = padrão Renova) — só a equipe Renova. */
  padraoEscrita(imobId: string): Promise<Record<string, string | null>>;
  /** Grava o padrão de escrita de um tipo ("" = voltar ao padrão Renova). */
  salvarPadraoEscrita(imobId: string, tipo: string, texto: string): Promise<Record<string, string | null>>;
  /** Chaves deste laudo (o que vale, e o que veio do app) — só a equipe Renova. */
  chavesDoLaudo(vistoriaId: string): Promise<ChavesDoLaudo | null>;
  /** Corrige as chaves neste laudo (null = voltar ao que o app gravou); o PDF liberado sai de novo. */
  alterarChaves(vistoriaId: string, chaves: ChavesLaudo | null): Promise<{ mudou: boolean }>;
  /** Quem mudou as chaves ou as partes do laudo, do mais recente ao mais antigo (auditoria do banco). */
  historicoCampo(vistoriaId: string, campo: 'chaves' | 'partes'): Promise<{ em: string; quem: string; antes: unknown; depois: unknown }[]>;
  /** Senha da fechadura eletrônica: só a equipe e a imobiliária da vistoria leem; não vai ao laudo. '' = sem senha. */
  senhaFechadura(vistoriaId: string): Promise<string>;
  salvarSenhaFechadura(vistoriaId: string, senha: string): Promise<void>;
  /** Muda a garantia da vistoria (null = não informada); fica no registro e o PDF liberado sai de novo. */
  alterarGarantia(vistoriaId: string, garantia: Garantia | null): Promise<{ mudou: boolean }>;

  // Rescisões (portal) → vistoria de saída
  rescisoes(escopo?: Escopo): Promise<Rescisao[]>;
  /** Uma rescisão pelo id (rv_listar_rescisoes filtrada no banco), sem baixar a lista inteira. */
  rescisao(id: string, escopo?: Escopo): Promise<Rescisao | null>;
  agendarDaRescisao(rescisaoId: string, d: AgendamentoDaRescisao): Promise<Agendado>;

  /** Busca global por código RV ou endereço (junta vistorias, imóveis, agenda e rescisões). */
  buscar(texto: string, escopo?: Escopo): Promise<ResultadoBusca[]>;

  // Imóveis (rv_imoveis) e locações
  buscarImoveis(texto: string, escopo?: Escopo): Promise<Imovel[]>;
  imovel(id: string): Promise<Imovel | null>;
  salvarImovel(i: Partial<Imovel> & { logradouro: string }, escopo?: Escopo): Promise<Imovel>;
  locacoes(imovelId: string): Promise<Locacao[]>;
  locacao(id: string): Promise<Locacao | null>;
  salvarLocacao(l: Partial<Locacao> & { imovel_id: string }): Promise<Locacao>;
  linhaDoTempo(imovel: Imovel, escopo?: Escopo): Promise<EventoLinha[]>;

  // Pessoas
  /** Até 300 por ordem de nome; `total` = quantas casam com a busca (para avisar quando a lista foi cortada). */
  pessoas(texto?: string): Promise<Pessoa[] & { total?: number }>;
  salvarPessoa(p: Partial<Pessoa> & { nome: string }): Promise<Pessoa>;
  excluirPessoa(id: string): Promise<void>;

  // Vistorias e revisão
  vistorias(escopo?: Escopo): Promise<VistoriaResumo[]>;
  revisao(vistoriaId: string, escopo?: Escopo): Promise<RevisaoCompleta>;
  /** Só o cabeçalho da vistoria (tipo, endereço, código, situação) — para o laudo final, sem ler a revisão inteira. */
  vistoriaBasica(vistoriaId: string): Promise<{ tipo: string; endereco: string; codigo_rv: string | null; situacao: SituacaoRevisao }>;
  /** URLs assinadas (1 h) de caminhos do bucket "vistorias". */
  urlsFotos(caminhos: string[]): Promise<Record<string, string>>;
  /** URL assinada (1 h) de UM vídeo, pedida só quando alguém vai assisti-lo (egress, 30/10/2026). */
  urlVideo(caminho: string): Promise<string>;
  /** Só ADM master: tira do laudo / restaura uma foto do app, ou exclui uma incluída pelo painel (rv_midia_painel). */
  ajustarMidia(vistoriaId: string, acao: 'ocultar' | 'restaurar' | 'excluir', fotoId: string, motivo?: string): Promise<void>;
  /** Só ADM master: inclui foto (vira JPG) ou vídeo MP4 de até 15 s num item; mesmos limites do app. */
  incluirMidia(vistoriaId: string, itemId: string, arquivo: File, motivo?: string, opcoes?: { telhado?: boolean; progresso?: (texto: string) => void }): Promise<void>;
  /** "Fazer pelo web": cria a vistoria vazia do agendamento (ou devolve a que já existe) — só a equipe Renova. */
  criarVistoriaWeb(agendaId: string): Promise<{ id: string; nova: boolean }>;
  /** Cria ou altera um ambiente pelo painel (itens e texto); devolve o id — só a equipe Renova. */
  salvarAmbientePainel(vistoriaId: string, ambiente: DadosAmbientePainel): Promise<{ id: string }>;
  /** Muda o nome de um ambiente que veio do app (laudo, PDF, web e links passam a mostrar o novo nome) — só a equipe Renova. */
  renomearAmbiente(vistoriaId: string, ambienteId: string, nome: string): Promise<void>;
  /** Exclui um ambiente criado pelo painel, com as fotos incluídas nele. */
  excluirAmbientePainel(vistoriaId: string, ambienteId: string): Promise<void>;
  corrigirTexto(c: { vistoria_id: string; item_id: string; ambiente: string; item: string; texto_original: string; texto_corrigido: string }): Promise<void>;
  /** Localizar e substituir: troca o texto de vários itens de uma vez (tudo ou nada; confere o texto atual). */
  substituirTextos(vistoriaId: string, trocas: TrocaTexto[]): Promise<ResultadoTroca>;
  /** Desfaz uma troca em lote (as correções da IA que estavam para conferir voltam). */
  desfazerSubstituicao(vistoriaId: string, r: ResultadoTroca): Promise<number>;
  /** Dicionário da Renova: palavras que a aba Português aceita além do dicionário pt-BR. */
  dicionarioRenova(): Promise<string[]>;
  incluirNoDicionario(palavra: string): Promise<void>;
  pedirRefazer(r: { vistoria_id: string; ambiente_id: string; item_id: string | null; motivo: string }): Promise<void>;
  cancelarRefazer(id: string): Promise<void>;
  /** O que ainda impede liberar (rv_bloqueios_liberacao — a mesma regra de rv_liberar). */
  bloqueiosLiberacao(vistoriaId: string): Promise<BloqueiosLiberacao>;
  liberar(vistoriaId: string): Promise<void>;
  /** rv_definir_situacao: 'em_revisao' reabre (os links param); 'encerrada'/'em_contestacao' só depois de liberada; 'liberada' passa por rv_liberar. */
  definirSituacao(vistoriaId: string, situacao: SituacaoRevisao): Promise<void>;
  criarLink(n: NovoLink): Promise<LinkExterno>;
  cancelarLink(id: string): Promise<void>;
  refazerLink(id: string, dias: number): Promise<LinkExterno>;
  /** Só ADM master: limpa a contestação do link (guarda cópia) e reabre o MESMO link com novo prazo (1 a 30 dias). */
  reiniciarContestacao(linkId: string, dias: number, motivo: string): Promise<{ expira_em: string; apontamentos_limpos: number; reinicios: number }>;
  assinaturas(vistoriaId: string): Promise<Assinatura[]>;
  /** Partes do contrato do laudo (rv_vistoria_partes: da vistoria, senão do agendamento, senão da vistoria de origem,
   *  senão as antigas da locação). null = o servidor ainda não tem a função. */
  partesVistoria(vistoriaId: string): Promise<PartesVistoria | null>;
  /** Grava as partes do laudo (rv_vistoria_partes_salvar: gestor, ADM master ou admin da imobiliária). */
  salvarPartesVistoria(vistoriaId: string, partes: Parte[]): Promise<Parte[]>;
  /** Razões sociais (com CNPJ) da imobiliária da vistoria ou do id dado, para ela assinar como parte. */
  razoesImobiliaria(alvo: { vistoriaId?: string; imobId?: string | null }): Promise<{ nome: string; cnpj: string; papel?: string }[]>;

  // Revisão da IA (Edge Function painel-ia; resultados em rv_correcoes e rv_ia_achados)
  iaRevisarGeral(vistoriaId: string): Promise<void>;
  /** forcar: refaz mesmo já revisado (ex.: "Revisar de novo" para a IA corrigir os textos no modo intervenção). */
  iaRevisarItem(vistoriaId: string, itemId: string, forcar?: boolean): Promise<void>;
  /** Escreve o texto do item do zero pelas fotos (painel-ia descrever_item); não grava: quem revisa confere e salva. */
  iaDescreverItem(vistoriaId: string, itemId: string): Promise<{ texto: string; avisos: string[]; cor_locador: string | null }>;
  /** Aceitar sugestão de fato → 'aceita' (vira o texto vigente); Rejeitar → 'rejeitada'; Desfazer correção → 'desfeita'. */
  decidirCorrecao(id: string, situacao: 'aceita' | 'rejeitada' | 'desfeita'): Promise<void>;
  /** Saída: grava a classificação conferida com a entrada (obrigatória para liberar). */
  classificarItem(vistoriaId: string, itemId: string, classificacao: ClassificacaoSaida, obs?: string): Promise<void>;
  /** Aceita de uma vez as correções da IA ainda para conferir (aplicadas sem decisão) da vistoria; devolve quantas. */
  aceitarCorrecoesIa(vistoriaId: string): Promise<number>;
  decidirAchado(id: string, situacao: 'resolvido' | 'ignorado' | 'aberto', justificativa?: string): Promise<void>;

  // Contestações
  contestacoes(escopo?: Escopo): Promise<ContestacaoResumo[]>;
  /** Todas as contestações com código, imobiliária, prazo e o texto de cada item (tela Contestações). */
  contestacoesQuadro(escopo?: Escopo): Promise<ContestacaoQuadro[]>;
  contestacao(id: string): Promise<ContestacaoCompleta>;
  /**
   * Resposta ao apontamento (rv_responder_apontamento_v2; sem ela no servidor, a antiga + o mesmo efeito daqui):
   * 'corrigido' grava `textoCorrigido` como correção do item no laudo; 'revistoria' abre um pedido para refazer.
   */
  responderApontamento(id: string, situacao: RespostaSituacao, resposta: string, extra?: RespostaExtra): Promise<void>;
  /** A IA analisa o item contestado (texto, fotos do laudo e da pessoa, Lei do Inquilinato) e sugere a resposta. Nada é gravado. */
  sugerirRespostaContestacao(vistoriaId: string, apontamentoId: string): Promise<SugestaoContestacao>;
  /** Equipe Renova edita o texto que a pessoa contestou; o original fica no histórico (rv_editar_apontamento). */
  editarApontamento(id: string, texto: string, motivo: string): Promise<{ mudou: boolean }>;

  // Ajustes (rv_ajustes; só gestor)
  ajustes(): Promise<Ajustes>;
  salvarAjustes(a: Pick<Partial<Ajustes>, 'liberacao_automatica' | 'medidores_no_inicio'>): Promise<void>;
  /** Imobiliárias com a liberação automática pela IA ligada (rv_liberacao_auto_imobs_definir; só gestor). */
  definirLiberacaoImobs(ids: string[]): Promise<void>;

  // Acessos das imobiliárias (só gestor)
  acessosImob(imobId: string): Promise<AcessoImob[]>;
  /** resultado: 'criado' | 'senha trocada' | 'vinculado' (conta já existia: ligada sem trocar a senha). */
  criarAcessoImob(imobId: string, email: string, nome: string, senha: string): Promise<string>;
  novaSenhaImob(imobId: string, acesso: AcessoImob, senha: string): Promise<void>;
  removerAcessoImob(imobId: string, userId: string): Promise<void>;
}
