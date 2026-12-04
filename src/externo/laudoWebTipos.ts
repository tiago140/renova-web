// JSON da versão web do laudo — o MESMO conteúdo do PDF, montado em Python por tools/snapshot_para_laudo.py
// (para_web) e servido por painel/api/laudo_pdf.py ({acao:"web"}). Campos *_html vêm prontos do gerador
// (textos-padrão da Renova com <b>/<br/>; o texto do app já chega escapado).

export interface FotoWeb {
  id: string;
  caminho: string;
  item: string;
  nome: string;
  data_hora: string;
  seq: number | null; // nº "#0001" do PDF (null = foto de comparação, sem número)
  iguais: number; // selo "+N iguais"
  rotulo: string; // "ENTRADA", "SAÍDA", "REVISTORIA"…
  url?: string | null; // URL assinada (1 h)
  mini?: string | null;
  legenda?: string; // grade pequena (medidores/chaves)
  falta?: boolean; // quadro "FOTO NÃO ENVIADA"
  video?: boolean; // vídeo do item (toca no visualizador)
}

export interface ItemLaudoWeb {
  numero: string;
  nome: string;
  texto: string;
  nivel: number;
}

export interface ItemSaidaWeb {
  numero: string;
  nome: string;
  novo: boolean;
  faxina: boolean;
  anterior: string; // texto da entrada (saída) ou da saída (revistoria)
  atual: string | null;
  selo: string;
  selo_cor: string;
  reparo: string;
  fotos: FotoWeb[];
  fotos_anteriores: FotoWeb[];
  /** Saída: faxina marcada no item ("Realizar limpeza"). */
  faxina_item?: boolean;
  /** Versão completa: item sem pendência (selo verde "Conforme a entrada"). */
  conforme?: boolean;
}

/** Versão completa da saída: todos os ambientes e itens na ordem da vistoria. `ref` aponta o k-ésimo apontamento do
 *  mesmo ambiente em `ambientes`; os demais são itens sem pendência. */
export interface AmbienteCompletoWeb {
  numero: number;
  nome: string;
  id?: string;
  resumo: string;
  cor_titulo?: string;
  tem_apontamento: boolean;
  itens: ({ ref: number } | ItemSaidaWeb)[];
}

export interface AmbienteWeb {
  numero: number;
  nome: string;
  id?: string;
  resumo: string;
  /** Cor do número e do nome do ambiente (entrada: verde escuro; saída: verde sem pendência, vermelho com). */
  cor_titulo?: string;
  itens: (ItemLaudoWeb | ItemSaidaWeb)[];
  fotos?: FotoWeb[]; // laudo de entrada/constatação: grade do ambiente
}

export interface ReparoWeb {
  numero: string;
  ambiente: string;
  item: string;
  defeito: string;
  reparo: string;
  fotos: string[]; // "#0003"
}

export interface MedidorWeb {
  tipo: string;
  nao_possui: boolean;
  situacao?: string;
  ligado?: boolean | null;
  numero?: string;
  leitura?: string;
  leitura_entrada?: string;
  leitura_saida?: string;
  consumo?: string;
}

export interface SeloWeb {
  selo: string;
  cor: string;
  texto_html: string;
}

export type Par = [string, string];

/** Personalização (white-label) aplicada ao laudo — docs/WHITE_LABEL.md. Sem logo: cabeçalho padrão Renova. */
export interface MarcaWeb {
  versao: number; // 0 = padrão Renova
  personalizada: boolean;
  nome_exibicao: string;
  cor_primaria: string; // faixas e barras dos ambientes
  cor_destaque: string; // filetes, links, títulos de seção, prazo, nº dos itens
  rodape: string; // linha de contato da imobiliária no rodapé
  mostrar_sugestao_reparos: boolean;
  logo_path?: string | null;
  logo_url?: string | null; // URL assinada (servidor) ou data: (demonstração)
}

export interface LaudoWebDados {
  versao: number;
  marca?: MarcaWeb;
  mostrar_reparos?: boolean; // false: a imobiliária ocultou a SUGESTÃO DE REPAROS
  contexto?: { prazo_contestacao: string; tipo: string; endereco: string; codigo: string; prazo_obs: string };
  texto_legal_html?: string; // parágrafos legais fixos das considerações finais
  layout: 'laudo' | 'saida';
  tipo: string; // entrada | saida | constatacao | revistoria
  tipo_rotulo: string;
  cor: string;
  titulo: string;
  codigo: string;
  revisao: string; // "Revisado por … em …" / "Liberado pela Nova em …"
  link_externo: string | null;
  link_contestacao: string | null;
  qr?: { externo?: string; contestacao?: string; fotos?: string };
  link_fotos?: string | null; // galeria "Fotos e vídeos" (link externo + ?v=fotos)
  n_midias?: number; // total de fotos e vídeos (cartão "Fotos e vídeos")
  rodape: string;
  gerado_em: string;
  vistoria_id: string;
  fecho: string;
  cabecalho: {
    imobiliaria?: string; // linha IMOBILIÁRIA em destaque no cartão
    rotulo_imovel: string;
    imovel: string;
    codigo: string; // cartão: código do contrato (da imobiliária) desde 25/11/2026; "—" quando ela não cadastrou
    rotulo_codigo?: string;
    linhas: Par[][];
    prazo: string;
    prazo_obs: string;
    numeros: Par[];
    faxinado: boolean | null;
    extras: Par[];
    fora_local: string;
  };
  bloco_externo: { titulo: string; texto: string };
  consideracoes_iniciais_html: string;
  cuidados?: Par[];
  aviso_telas?: string;
  ambientes: AmbienteWeb[];
  ambientes_completos?: AmbienteCompletoWeb[];
  /** Quadro FAXINA do fim da saída: ambientes inteiros e faxinas marcadas item a item. */
  faxinas?: { resumo: string; grupos: { texto: string; linhas: { numero: string; nome: string }[] }[] };
  reparos?: ReparoWeb[];
  reparos_resumo?: string;
  medidores: MedidorWeb[];
  medidores_fotos: FotoWeb[];
  medidores_saida?: boolean;
  /** onde a seção Medidores aparece (personalização da imobiliária; padrão: no fim) */
  medidores_posicao?: 'inicio' | 'fim';
  chaves: (SeloWeb & { fotos: FotoWeb[] }) | null;
  glossario?: Par[];
  glossario_constatacao?: Par[]; // só no laudo de constatação
  /** Saída: itens contestados na vistoria de entrada, com a resposta da Renova. */
  contestacao_entrada?: { parte: string; local: string; texto: string; situacao: string; resposta: string }[];
  texto_legal?: string;
  rotulo_anterior?: string;
  /** Saída/revistoria liberada e sem nenhuma pendência: faixa verde no topo (Tiago, 03/12/2026). */
  liberada_chaves?: { titulo: string; texto: string };
  /** Entrada em duas vias (versão locador e versão locatário): o painel baixa os dois PDFs de uma vez. */
  duas_vias?: boolean;
  conclusao?: SeloWeb;
  /** Saída: reparos por responsável (locatário, locador · estrutura, desgaste natural), no fim do laudo. */
  reparos_resp?: { chave: string; titulo: string; artigos: string; cor: string; itens: { numero: string; ambiente: string; item: string; reparo: string }[] }[];
  reparos_resp_nota?: string;
  consideracoes_finais_html?: string;
  /** Folha final de assinaturas (laudos gerados depois do conversor 5). */
  assinaturas?: AssinaturasWeb;
}

/** Folha final ASSINATURAS (snapshot_para_laudo.assinaturas_do_laudo + para_web): CPF já mascarado. */
export interface BlocoAssinaturaWeb {
  /** Folha "física" sem ninguém cadastrado: espaço com Nome/CPF/qualidade para escrever à mão (04/12/2026). */
  em_branco?: boolean;
  tipo: 'pessoa';
  nome: string; // '' = linha em branco (sem partes informadas)
  linha: string; // "Locador · CPF ***.456.789-**"
  assinado: string; // "dd/mm/aaaa hh:mm" de quem já assinou pelo link, ou ''
  /** Assinatura desenhada (vistoriador, Renova): traços com x e y entre 0 e 1, y para baixo, caixa 3:1. */
  tracos?: number[][][] | null;
}
export interface EmpresaAssinaturaWeb {
  tipo: 'empresa';
  titulo: string; // "RAZÃO SOCIAL · CNPJ 12.345.678/0001-90"
  texto: string; // "Pessoa jurídica, representada pelos sócios abaixo"
  assinado: string;
  socios: BlocoAssinaturaWeb[];
}
export interface AssinaturasWeb {
  titulo: string;
  subtitulo: string;
  declaracao: string;
  grupos: { titulo: string; itens: (BlocoAssinaturaWeb | EmpresaAssinaturaWeb)[] }[];
  vazio: boolean;
  rodape: string;
}

export interface PdfLaudo {
  url: string;
  versao: number | null;
  caminho: string;
  gerado_em?: string | null;
  reaproveitado: boolean;
  aviso?: string;
  /** Fotos que não puderam ser baixadas para dentro do PDF (o PDF sai sem elas). */
  fotos_falharam?: number;
}

export interface RespostaLaudoWeb {
  laudo: LaudoWebDados;
  pdf: PdfLaudo | null;
}

export const ehItemSaida = (i: ItemLaudoWeb | ItemSaidaWeb): i is ItemSaidaWeb => 'selo' in i;
