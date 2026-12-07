// Módulo de Rescisões do painel (Tiago, 05/12/2026): tipos e regras de leitura das funções rv_resc_painel e
// rv_resc_ficha. Tudo o que a tela mostra sobre prazo e etapa sai daqui, para a lista e a ficha dizerem o mesmo.
import { sb } from '../../dados/supabase';

export interface Etapa { k: string; nome: string; prazo: string | null; feita_em: string | null; por?: string | null }
export interface Fator { fator: string; pontos: number }
export type Situacao = 'tranquila' | 'risco' | 'conflito' | 'sinistro' | 'satisfatorio';
export interface SituacaoInfo { valor: Situacao; origem: 'equipe' | 'ia' | 'regra'; motivo: string | null; regra: Situacao; por: string | null; em: string | null;
  ia: { valor: Situacao; motivo: string | null; em: string } | null }
export interface NotaClientes { media: number; n: number; inquilino: number | null; locador: number | null; fiador: number | null;
  itens: { de: string; para: string; nota: number; comentario: string | null; em: string }[] }
export const SITUACAO: Record<Situacao, { nome: string; cls: string; ajuda: string }> = {
  tranquila: { nome: 'Tranquila', cls: 'sit-tranquila', ajuda: 'Andando sem atrito.' },
  risco: { nome: 'Risco iminente de conflito', cls: 'sit-risco', ajuda: 'Sinais de que pode virar conflito: reclamação, atraso, parte sumida, discordância.' },
  conflito: { nome: 'Com conflito', cls: 'sit-conflito', ajuda: 'Disputa aberta: contestação forte, negociação, recusa de pagar.' },
  sinistro: { nome: 'Sinistro', cls: 'sit-sinistro', ajuda: 'Garantia acionada ou a caminho.' },
  satisfatorio: { nome: 'Resultado satisfatório', cls: 'sit-satisfatorio', ajuda: 'Concluída sem disputa.' },
};
export const ORIGEM_SIT: Record<string, string> = { equipe: 'definida pela equipe', ia: 'análise da Nova (IA)', regra: 'automática pelas regras' };

export interface Saude { nota: number; faixa: 'bem' | 'atencao' | 'critica' | 'encerrada'; fatores: Fator[] }

export interface LinhaResc {
  id: string; numero: number; imob_id: string; imobiliaria: string | null; imovel: string; cidade: string | null;
  inq_nome: string | null; loc_nome: string | null; fiador: string | null; status: string; garantia: string | null;
  data_aviso: string | null; data_limite: string | null; data_desocupacao: string | null; vistoria_em: string | null;
  agenda_id: string | null; criado_em: string; pend: boolean; etapas: Etapa[]; chaves_em: string | null;
  contas_pend: number; contas_total: number; docs: number; tem_entrada: boolean; ocorrencias: number;
  calculo_publicado: boolean; acessos: Record<string, string> | null; duplicada: boolean; saude: Saude; situacao: SituacaoInfo; nota_clientes: NotaClientes | null;
}

export interface Ocorrencia {
  id: string; rescisao_id: string; tipo: string; gravidade: 'alta' | 'media' | 'baixa'; origem: string; item_laudo: string | null;
  descricao: string; responsavel: string; prazo: string; situacao: 'aberta' | 'respondida' | 'resolvida'; visivel_partes: boolean;
  resposta: string | null; respostas: { por: string; quem: string; texto: string; em: string }[]; criada_por: string | null;
  criada_em: string; resolvida_em: string | null;
}
export interface EventoResc { id: string; tipo: string; autor_tipo: string; autor_nome: string | null; texto: string | null; interno: boolean; criado_em: string; anexos: number }
export interface DocResc { id: string; categoria: string; nome: string; criado_em: string; partes_veem: boolean }
export interface ItemCalculo { desc: string; tipo: 'debito' | 'credito'; valor: number }
export interface Calculo { itens?: ItemCalculo[]; obs?: string; publicado?: boolean; publicado_em?: string; versoes?: { em: string; por: string; itens: ItemCalculo[] }[] }

export interface Ficha {
  r: LinhaResc & {
    contrato: string | null; calculo: Calculo; contas: { id: string; nome: string; status: string }[]; etapa: string;
    contrato_inicio: string | null; contrato_meses: number | null; aluguel: number | null; condominio: number | null;
    iptu_anual: number | null; vencimento_dia: number | null; multa_alugueis: number | null; garantia_dados: Record<string, string>;
    fiador: { nome: string } | null; prazo_dias: number | null;
  };
  links: { inquilino: string; locador: string; fiador: string | null } | null;
  imob: { id: string; nome: string; cnpj: string | null; creci: string | null; logo_url: string | null; cor_marca: string | null;
    endereco: string | null; resc_email: string | null; resc_tel: string | null } | null;
  etapas: Etapa[]; saude: Saude; situacao: SituacaoInfo; nota_clientes: NotaClientes | null; eventos: EventoResc[]; acessos: Record<string, string> | null; docs: DocResc[];
  ocorrencias: Ocorrencia[]; termos: { id: string; status: string; criado_em: string; assinado_em: string | null }[];
  avaliacoes: { de: string; para: string; nota: number }[];
}

export async function carregarPainel(situacao: string): Promise<LinhaResc[]> {
  const x = await sb().rpc('rv_resc_painel', { p_situacao: situacao });
  if (x.error) throw x.error;
  return (x.data as LinhaResc[] | null) ?? [];
}
export async function carregarFicha(id: string): Promise<Ficha> {
  const x = await sb().rpc('rv_resc_ficha', { p_id: id });
  if (x.error) throw x.error;
  return x.data as Ficha;
}

const DIA = 86400000;
export const hoje = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const dia = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);
export const difDias = (iso: string) => Math.round((dia(iso).getTime() - hoje().getTime()) / DIA);
export const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');
export const brl = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));

/** Etapa atual = a primeira ainda não feita. */
export function etapaAtual(etapas: Etapa[]) {
  const i = etapas.findIndex((e) => !e.feita_em);
  return { i, e: i >= 0 ? etapas[i] : null, feitas: etapas.filter((e) => e.feita_em).length, total: etapas.length };
}

export type EstadoEtapa = 'feita' | 'atual' | 'atrasada' | 'futura';
export function estadoEtapa(etapas: Etapa[], idx: number): EstadoEtapa {
  const e = etapas[idx];
  if (e.feita_em) return 'feita';
  const { i } = etapaAtual(etapas);
  if (idx !== i) return 'futura';
  return e.prazo && difDias(e.prazo) < 0 ? 'atrasada' : 'atual';
}

/** Uma frase só sobre o prazo (resolve a confusão "faltam X dias" × chaves já entregues × previsão). */
export function frasePrazo(r: Pick<LinhaResc, 'etapas' | 'chaves_em' | 'status' | 'data_limite'>): { texto: string; tom: 'ok' | 'aviso' | 'ruim' | 'neutro' } {
  if (r.status !== 'ativa') return { texto: 'Rescisão encerrada', tom: 'neutro' };
  const { e } = etapaAtual(r.etapas);
  if (!e) return { texto: 'Todas as etapas concluídas', tom: 'ok' };
  if (e.k === 'chaves' && r.chaves_em) return { texto: `Chaves entregues em ${ddmm(r.chaves_em)}`, tom: 'ok' };
  const chaves = r.chaves_em ? `Chaves entregues em ${ddmm(r.chaves_em)} · ` : '';
  if (!e.prazo) return { texto: `${chaves}${e.nome}: sem prazo`, tom: 'neutro' };
  const d = difDias(e.prazo);
  if (d < 0) return { texto: `${chaves}${e.nome} atrasada há ${-d} ${-d === 1 ? 'dia' : 'dias'}`, tom: 'ruim' };
  if (d === 0) return { texto: `${chaves}${e.nome} vence hoje`, tom: 'aviso' };
  return { texto: `${chaves}${e.nome} até ${ddmm(e.prazo)} (${d} ${d === 1 ? 'dia' : 'dias'})`, tom: d <= 2 ? 'aviso' : 'ok' };
}

/** Faixa que a tela mostra: a pior entre a nota de saúde e a situação. Com conflito nunca aparece verde
 *  nem amarelo; risco iminente e sinistro nunca aparecem verdes (Tiago, 06/12/2026). */
export function faixaVista(saude: Saude, situacao?: SituacaoInfo | null): Saude['faixa'] {
  if (saude.faixa === 'encerrada' || saude.faixa === 'critica') return saude.faixa;
  const s = situacao?.valor;
  if (s === 'conflito') return 'critica';
  if (s === 'risco' || s === 'sinistro') return 'atencao';
  return saude.faixa;
}
/** Quando a situação puxou a faixa para cima da nota, a frase que explica isso. */
export function motivoFaixa(saude: Saude, situacao?: SituacaoInfo | null): string {
  return faixaVista(saude, situacao) !== saude.faixa && situacao ? `Situação: ${SITUACAO[situacao.valor].nome}` : '';
}

export const FAIXA: Record<Saude['faixa'], [string, string]> = {
  bem: ['Indo bem', 'selo-verde'], atencao: ['Atenção', 'selo-laranja'], critica: ['Crítica', 'selo-vermelho'], encerrada: ['Encerrada', ''],
};

/** Quem responde por cada etapa (mesma regra do link das partes). */
export const RESPONSAVEL: Record<string, string> = {
  aviso: 'Imobiliária', agendamento: 'Renova', vistoria: 'Renova', reparos: 'Locatário', contestacao: 'Locatário e proprietário',
  contas: 'Locatário', calculo: 'Imobiliária', acerto: 'Locatário', chaves: 'Locatário', orcamento: 'FixIn e proprietário', sinistro: 'Imobiliária',
};

export const TIPOS_OCORRENCIA: Record<string, { nome: string; gravidade: 'alta' | 'media' | 'baixa'; resp: string; horas: number; abordagem: string }> = {
  vistoria: { nome: 'Discorda da vistoria', gravidade: 'alta', resp: 'Renova', horas: 48,
    abordagem: 'Compare as fotos da entrada e da saída do item citado e responda com elas. Se a parte tiver razão, a Renova corrige a vistoria antes do cálculo.' },
  dano: { nome: 'Dano ou reparo contestado', gravidade: 'alta', resp: 'Renova e imobiliária', horas: 48,
    abordagem: 'Separe desgaste natural de dano. Peça o orçamento da FixIn por item para a conversa sair do "acho caro" e ir para os valores.' },
  cobranca: { nome: 'Cobrança ou valor', gravidade: 'media', resp: 'Imobiliária', horas: 72,
    abordagem: 'Mostre a conta linha por linha (base, dias, valor). Valor proporcional com a fórmula escrita resolve a maior parte das dúvidas.' },
  prazo: { nome: 'Prazo ou data', gravidade: 'media', resp: 'Imobiliária', horas: 24,
    abordagem: 'Confirme por escrito a nova data e o que muda no aluguel proporcional. Prazo combinado só por telefone vira discussão no acerto.' },
  contato: { nome: 'Sem resposta ou sem contato', gravidade: 'media', resp: 'Imobiliária', horas: 24,
    abordagem: 'Reenvie o link por e-mail e WhatsApp e ligue no mesmo dia. Registre a tentativa aqui para o histórico.' },
  outro: { nome: 'Outro assunto', gravidade: 'baixa', resp: 'Imobiliária', horas: 120, abordagem: 'Responda pelo link para ficar registrado.' },
};

export const ORIGEM: Record<string, string> = { locatario: 'Locatário', locador: 'Proprietário', fiador: 'Fiador', imobiliaria: 'Imobiliária', fixin: 'FixIn', renova: 'Renova', sistema: 'Sistema' };
export const PAPEL: Record<string, string> = { inquilino: 'Locatário', locador: 'Proprietário', fiador: 'Fiador', imobiliaria: 'Imobiliária', renova: 'Renova', sistema: 'Sistema', nova: 'Nova' };
export { ROTULO_GARANTIA as GARANTIA } from '../../ui/Garantia';

/** Melhor abordagem para o caso, a partir do fator que mais pesa na nota. */
export function abordagem(s: Saude, oc: Ocorrencia[] = []): string {
  const aberta = oc.find((o) => o.situacao !== 'resolvida' && o.gravidade === 'alta');
  if (aberta) return TIPOS_OCORRENCIA[aberta.tipo]?.abordagem ?? TIPOS_OCORRENCIA.outro.abordagem;
  const f = s.fatores[0]?.fator ?? '';
  if (/atraso/i.test(f)) return `Cobre a etapa atrasada de quem responde por ela hoje. ${f}.`;
  if (/nunca abriu|sem abrir/i.test(f)) return 'Reenvie o link (e-mail e WhatsApp) e ligue: parte que não acompanha chega no acerto discordando de tudo.';
  if (/reclama|conflito/i.test(f)) return 'Ligue antes de responder por escrito. Conversa curta, depois registre aqui o que foi combinado.';
  if (/entrada/i.test(f)) return 'Anexe a vistoria de entrada: sem ela a saída não tem com o que comparar e qualquer apontamento vira discussão.';
  if (/apólice/i.test(f)) return 'Anexe a apólice do seguro fiança: o sinistro precisa dela e o prazo da seguradora corre a partir das chaves.';
  if (s.nota === 0) return 'Nada pesando agora. Mantenha as partes avisadas a cada etapa (os avisos automáticos já saem por e-mail).';
  return 'Acompanhe os fatores abaixo; resolva primeiro o que mais pesa.';
}

export function totalCalculo(itens: ItemCalculo[]) {
  const deb = itens.filter((i) => i.tipo !== 'credito').reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const cre = itens.filter((i) => i.tipo === 'credito').reduce((s, i) => s + (Number(i.valor) || 0), 0);
  return { deb, cre, saldo: deb - cre };
}
