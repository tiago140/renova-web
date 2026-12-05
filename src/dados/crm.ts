// CRM comercial (Tiago, 05/12/2026): oportunidades (crm_contas), histórico de etapas, atividades e indicadores.
// Acesso pelo RLS: master/adm/comercial veem tudo; comercial edita as próprias oportunidades e as sem responsável.
import { sb } from './supabase';

export const ETAPAS = [
  ['lead', 'Lead'],
  ['contato_feito', 'Contato feito'],
  ['reuniao_agendada', 'Reunião agendada'],
  ['reuniao_realizada', 'Reunião realizada'],
  ['proposta_enviada', 'Proposta enviada'],
  ['negociacao', 'Negociação'],
  ['ganho', 'Fechado ganho'],
  ['perdido', 'Fechado perdido'],
] as const;
export type Etapa = (typeof ETAPAS)[number][0];
export const ROTULO_ETAPA = Object.fromEntries(ETAPAS) as Record<Etapa, string>;
export const ETAPAS_ABERTAS = ETAPAS.slice(0, 6).map(([k]) => k) as Etapa[];

export const TIPOS_CLIENTE: [string, string][] = [
  ['imobiliaria', 'Imobiliária'], ['administradora', 'Administradora'], ['locadora', 'Locadora'], ['galpao', 'Galpão'], ['alto_padrao', 'Alto padrão'],
];
export const ORIGENS: [string, string][] = [['indicacao', 'Indicação'], ['prospeccao', 'Prospecção'], ['duo', 'Duo'], ['outro', 'Outro']];
export const MOTIVOS_PERDA = ['Preço', 'Ficou com concorrente', 'Volume baixo', 'Sem resposta', 'Momento (voltar depois)', 'Exigência que não atendemos', 'Outro'];

export interface Oportunidade {
  id: string;
  nome: string;
  contato_nome: string | null;
  contato_cargo: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  regiao: string | null;
  tipo_cliente: string | null;
  vistorias_mes: number | null;
  ticket_estimado: number | null;
  mix_moveis_pct: number | null;
  mix_planejados_pct: number | null;
  mix_galpao_pct: number | null;
  origem: string | null;
  etapa: Etapa;
  etapa_em: string;
  dono_email: string | null;
  prox_acao: string | null;
  prox_acao_em: string | null;
  motivo_perda: string | null;
  obs: string | null;
  imob_id: string | null;
  ganho_em: string | null;
  perdido_em: string | null;
  criado_em: string;
}
export type OportunidadeEdit = Partial<Omit<Oportunidade, 'id' | 'etapa_em' | 'ganho_em' | 'perdido_em' | 'criado_em'>>;

export interface Atividade { id: string; conta_id: string; tipo: string; texto: string | null; autor_email: string | null; em: string }
export interface HistEtapa { id: number; de: string | null; para: string; em: string; por: string | null }

const COLS = 'id,nome,contato_nome,contato_cargo,telefone,email,cidade,regiao,tipo_cliente,vistorias_mes,ticket_estimado,mix_moveis_pct,mix_planejados_pct,mix_galpao_pct,origem,etapa,etapa_em,dono_email,prox_acao,prox_acao_em,motivo_perda,obs,imob_id,ganho_em,perdido_em,criado_em';

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(traduzir(r.error.message));
  return r.data as T;
}
function traduzir(m: string) {
  if (/row-level security|violates row-level/i.test(m)) return 'Sem permissão: só o responsável (ou um administrador) altera esta oportunidade.';
  if (/crm_contas_etapa_check/.test(m)) return 'Etapa inválida.';
  return m;
}

export const crm = {
  async listar(): Promise<Oportunidade[]> {
    return ok(await sb().from('crm_contas').select(COLS).order('prox_acao_em', { ascending: true, nullsFirst: true }).limit(2000)) as Oportunidade[];
  },
  async criar(o: OportunidadeEdit): Promise<Oportunidade> {
    return ok(await sb().from('crm_contas').insert(o).select(COLS).single()) as Oportunidade;
  },
  async salvar(id: string, o: OportunidadeEdit): Promise<void> {
    const r = await sb().from('crm_contas').update(o).eq('id', id).select('id');
    if (ok(r)?.length === 0) throw new Error(traduzir('row-level security'));
  },
  async apagar(id: string): Promise<void> {
    const r = await sb().from('crm_contas').delete().eq('id', id).select('id');
    if (ok(r)?.length === 0) throw new Error('Só um administrador apaga oportunidades.');
  },
  async fecharGanho(id: string, imobId: string | null): Promise<string> {
    return ok(await sb().rpc('crm_fechar_ganho', { p_conta: id, p_imob: imobId })) as string;
  },
  async atividades(id: string): Promise<Atividade[]> {
    return ok(await sb().from('crm_atividades').select('*').eq('conta_id', id).order('em', { ascending: false }).limit(200)) as Atividade[];
  },
  async registrar(id: string, tipo: 'nota' | 'email' | 'ligacao' | 'reuniao', texto: string, autor: string): Promise<void> {
    ok(await sb().from('crm_atividades').insert({ conta_id: id, tipo, texto: texto || null, autor_email: autor }));
  },
  async historico(id: string): Promise<HistEtapa[]> {
    return ok(await sb().from('crm_etapas_hist').select('id,de,para,em,por').eq('conta_id', id).order('em')) as HistEtapa[];
  },
  async imobiliarias(): Promise<{ id: string; nome: string }[]> {
    return ok(await sb().from('portal_imobiliarias').select('id,nome').order('nome').limit(1000)) as { id: string; nome: string }[];
  },
  async indicadores(de: string, ate: string): Promise<Indicadores> {
    return ok(await sb().rpc('crm_indicadores', { p_de: de, p_ate: ate })) as Indicadores;
  },
  async estimadoRealizado(): Promise<EstimadoRealizado[]> {
    return ok(await sb().rpc('crm_estimado_realizado')) as EstimadoRealizado[];
  },
  async salvarMetas(mes: string, m: { emails: number; reunioes: number; clientes: number }): Promise<void> {
    ok(await sb().from('crm_metas').upsert({ mes, vendedor_email: '*', meta_emails: m.emails, meta_reunioes: m.reunioes, meta_clientes: m.clientes }, { onConflict: 'mes,vendedor_email' }));
  },
};

export interface FunilPeriodo { emails: number; perdidos: number; funil: Record<Exclude<Etapa, 'perdido'>, number> }
export interface Indicadores {
  de: string; ate: string; mes: string;
  meta: { emails: number; reunioes: number; clientes: number };
  semana: FunilPeriodo; mes_ate_agora: FunilPeriodo;
  ciclo_medio_dias: number | null; ganhos_ciclo: number;
  abertas: number; atrasadas: number; pipeline_mensal: number;
  vistorias_30d: number; faturamento_30d: number;
  maior_cliente: { imob_id: string | null; nome: string | null; vistorias: number | null; pct: number | null; alerta: boolean };
  perdas_motivos: { motivo: string; n: number }[];
  semanas: { inicio: string; emails: number; reunioes: number; ganhos: number }[];
}
export interface EstimadoRealizado {
  conta_id: string; nome: string; imob_id: string | null; ganho_em: string | null;
  vist_estimadas: number | null; ticket_estimado: number | null; fat_estimado: number;
  vist_30d: number; vist_mes_90d: number; fat_30d: number; ticket_real: number | null; aderencia_pct: number | null;
}

export const reais = (v: number | null | undefined) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
