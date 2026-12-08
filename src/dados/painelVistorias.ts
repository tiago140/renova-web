// Painel › Vistorias ("guarda-chuva"): etapas, linhas e contas da tela.
//  - Gestor: uma chamada, rv_vistorias_painel(p_de, p_ate, p_filtros) → linhas + contas (backend/supabase/sql/vistorias_painel.sql).
//  - Imobiliária: monta o mesmo formato com o que ela já pode ler (rv_imob_agenda + rv_imob_vistorias), com 4 etapas só.
//  - Demonstração: linhas fictícias (painelVistoriasDemo.ts) e as mesmas contas feitas aqui (montarPainel).
import { DEMO } from '../config';
import { sb } from './supabase';
import { hojeIso, semAcento, somarDias } from '../util';

export type EtapaV = 'agendada' | 'frustrada' | 'campo' | 'recebida' | 'revisao' | 'ajustes' | 'liberada' | 'contestacao';
export const ETAPAS_V: EtapaV[] = ['agendada', 'frustrada', 'campo', 'recebida', 'revisao', 'ajustes', 'liberada', 'contestacao'];
/** Imobiliária: sem as etapas internas. */
export const ETAPAS_IMOB: EtapaV[] = ['agendada', 'frustrada', 'campo', 'revisao', 'liberada'];

export const ROTULO_ETAPA_V: Record<EtapaV, string> = {
  agendada: 'Agendada', frustrada: 'Frustrada', campo: 'Em campo', recebida: 'Aguardando revisão', revisao: 'Em revisão',
  ajustes: 'Ajustes com o vistoriador', liberada: 'Liberada', contestacao: 'Contestação',
};
export const ROTULO_ETAPA_IMOB: Partial<Record<EtapaV, string>> = { agendada: 'Agendada', frustrada: 'Frustrada', campo: 'Em andamento', revisao: 'Em revisão', liberada: 'Liberada' };
export const DICA_ETAPA_V: Record<EtapaV, string> = {
  agendada: 'Na agenda, ainda sem vistoria começada no app.',
  frustrada: 'O vistoriador foi ao imóvel e não conseguiu fazer (registro com foto e localização).',
  campo: 'O vistoriador abriu no app e ainda não enviou.',
  recebida: 'Chegou do app e ninguém (nem a IA) passou por ela ainda.',
  revisao: 'A IA ou a equipe já está revisando.',
  ajustes: 'A equipe pediu para o vistoriador refazer itens.',
  liberada: 'Laudo liberado para a imobiliária (inclui encerradas).',
  contestacao: 'Liberada e com contestação aberta pelas partes.',
};
export const DICA_ETAPA_IMOB: Partial<Record<EtapaV, string>> = {
  agendada: 'Pedido na agenda da Renova.', frustrada: 'O vistoriador foi e não conseguiu fazer; abra o laudo da frustrada.', campo: 'Vistoria acontecendo hoje.', revisao: 'Feita; a Renova está revisando o laudo.', liberada: 'Laudo pronto para você.',
};
export const corEtapaV = (e: EtapaV) => `var(--etapa-${e})`;
export const rotuloEtapa = (e: EtapaV, imob: boolean) => (imob ? ROTULO_ETAPA_IMOB[e] ?? ROTULO_ETAPA_V[e] : ROTULO_ETAPA_V[e]);

export type AlertaV = 'aguardando_24h' | 'prontas' | 'parada_app';
export const ROTULO_ALERTA: Record<AlertaV, string> = {
  aguardando_24h: 'Aguardando revisão há mais de 24 h',
  prontas: 'Prontas para liberar',
  parada_app: 'Paradas no app há mais de 2 dias',
};
/** Tipos na ordem validada das barras (vizinhos distintos também sob daltonismo); cores = as do laudo. */
export const TIPOS_V = ['ENTRADA', 'CONSTATACAO', 'SAIDA', 'REVISTORIA'] as const;

export interface LinhaV {
  origem: 'vistoria' | 'agenda';
  /** Vistoria cancelada (rv_agendas_canceladas): só aparece na lista, em laranja; fora das contas. */
  cancelada?: { motivo: string | null; por_tipo: string; em: string } | null;
  /** Base da saída/revistoria no agendamento (só equipe; rv_agenda_base_info): PDF anexado, vistoria nossa ligada, ZIP de fotos. */
  base?: { pdf: boolean; origem: boolean; zip: boolean } | null;
  /** id da vistoria do app ou do agendamento */
  chave: string;
  vistoria_id: string | null;
  agenda_id: string | null;
  codigo_rv: string | null;
  tipo: string; // ENTRADA | SAIDA | REVISTORIA | CONSTATACAO
  endereco: string | null;
  cidade: string | null; // maiúsculas, sem acento
  regiao: string | null;
  imob_id: string | null;
  imobiliaria: string | null;
  vistoriador: string | null;
  vistoriador_email: string | null;
  data: string | null;
  etapa: EtapaV;
  /** desde quando está na etapa */
  desde: string | null;
  /** última mexida no app */
  mexida_em: string | null;
  situacao: string | null;
  total_fotos: number;
  fotos_confirmadas: number;
  ia_em: string | null;
  revisor_email: string | null;
  liberada_em: string | null;
  achados_abertos: number;
  refazer_pendentes: number;
  contestacoes_abertas: number;
  atrasada: boolean;
  /** agendada, o dia passou e não há vistoria do app ligada */
  sem_registro: boolean;
  alerta: AlertaV | null;
  lat: number | null;
  lng: number | null;
  /** Agendamento feito pelo painel (portal_agenda.origem_painel = 'rv'): sem vistoriador, a imobiliária ainda edita. */
  agenda_painel?: boolean;
  /** Visão em tabela (rv_vistorias_painel_tabela; ausentes na imobiliária e na demonstração antiga). */
  agendada_para?: string | null;
  realizada_inicio?: string | null;
  realizada_fim?: string | null;
  ultima_interacao?: string | null;
  obs?: string | null;
  codigo_imovel?: string | null;
}
export type PorEtapaV = Record<EtapaV, number>;
export interface GrupoV {
  chave: string; // '-' = sem
  nome: string;
  total: number;
  atrasadas: number;
  tempo_medio_h: number | null;
  lat: number | null;
  lng: number | null;
  etapas: PorEtapaV;
  tipos: Record<string, number>;
}
export interface PainelV {
  periodo: { de: string; ate: string; anterior_de: string; anterior_ate: string };
  gerado_em: string;
  linhas: LinhaV[];
  total_linhas: number;
  etapas: PorEtapaV;
  anterior: PorEtapaV;
  atrasadas: number;
  sem_registro: number;
  tempo_medio_h: number | null;
  alertas: Record<AlertaV, number>;
  grupos: { imob: GrupoV[]; cidade: GrupoV[]; regiao: GrupoV[] };
  serie: { dia: string; n: number }[];
  /** só imobiliária: o período foi encurtado (a agenda da imobiliária vai até 92 dias) */
  aviso?: string;
}
export interface FiltrosV {
  tipo?: string;
  vistoriador?: string;
  imob?: string;
  cidade?: string;
  regiao?: string;
  busca?: string;
  etapa?: EtapaV;
  alerta?: AlertaV;
}

// ---------------------------------------------------------------------------
// Contas (as mesmas de rv_vistorias_painel), para demonstração e imobiliária
// ---------------------------------------------------------------------------
const zeroEtapas = (): PorEtapaV => ({ agendada: 0, frustrada: 0, campo: 0, recebida: 0, revisao: 0, ajustes: 0, liberada: 0, contestacao: 0 });
const H = 3600000;
const diaDe = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(+d) ? iso.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Atraso, "sem registro" e alerta de uma linha (mesmas regras do banco). */
export function classificar(l: Omit<LinhaV, 'atrasada' | 'sem_registro' | 'alerta'>, agora = Date.now()): LinhaV {
  const ha = (iso: string | null) => (iso ? agora - +new Date(iso) : 0);
  const atrasada =
    (l.etapa === 'campo' && ha(l.mexida_em) > 48 * H) ||
    (l.etapa === 'recebida' && ha(l.desde) > 24 * H) ||
    ((l.etapa === 'revisao' || l.etapa === 'ajustes') && ha(l.desde) > 48 * H);
  const sem_registro = l.etapa === 'agendada' && diaDe(l.data) < hojeIso();
  const alerta: AlertaV | null =
    l.etapa === 'recebida' && ha(l.desde) > 24 * H ? 'aguardando_24h'
      : l.etapa === 'revisao' && l.ia_em && l.achados_abertos === 0 && l.refazer_pendentes === 0 && l.fotos_confirmadas >= l.total_fotos ? 'prontas'
        : l.etapa === 'campo' && ha(l.mexida_em) > 48 * H ? 'parada_app' : null;
  return { ...l, atrasada, sem_registro, alerta };
}

const casaTexto = (l: LinhaV, b: string) =>
  semAcento([l.codigo_rv, l.chave, l.endereco, l.cidade, l.imobiliaria, l.vistoriador].filter(Boolean).join(' ')).includes(b);
const casaGrupo = (v: string | undefined, x: string | null) => !v || (v === '-' ? !x : x === v);

function agrupar(ls: LinhaV[], chave: (l: LinhaV) => string | null, nome: (l: LinhaV) => string | null, sem: string): GrupoV[] {
  const m = new Map<string, LinhaV[]>();
  for (const l of ls) {
    const k = chave(l) ?? '-';
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(l);
  }
  return [...m.entries()].map(([k, g]) => {
    const etapas = zeroEtapas();
    const tipos: Record<string, number> = { ENTRADA: 0, CONSTATACAO: 0, SAIDA: 0, REVISTORIA: 0, OUTRO: 0 };
    for (const l of g) {
      etapas[l.etapa]++;
      tipos[(TIPOS_V as readonly string[]).includes(l.tipo) ? l.tipo : 'OUTRO']++;
    }
    const geo = g.filter((l) => l.lat != null && l.lng != null);
    return {
      chave: k, nome: k === '-' ? sem : nome(g[0]!) ?? sem, total: g.length, atrasadas: g.filter((l) => l.atrasada).length,
      tempo_medio_h: tempoMedio(g), etapas, tipos,
      lat: geo.length ? geo.reduce((s, l) => s + l.lat!, 0) / geo.length : null,
      lng: geo.length ? geo.reduce((s, l) => s + l.lng!, 0) / geo.length : null,
    };
  }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}
function tempoMedio(ls: LinhaV[]): number | null {
  const t = ls.filter((l) => l.liberada_em && l.data && +new Date(l.liberada_em) > +new Date(l.data)).map((l) => (+new Date(l.liberada_em!) - +new Date(l.data!)) / H);
  return t.length ? Math.round((10 * t.reduce((s, x) => s + x, 0)) / t.length) / 10 : null;
}

/** Mesmo formato de rv_vistorias_painel, a partir de linhas já classificadas. */
export function montarPainel(todas: LinhaV[], de: string, ate: string, f: FiltrosV, limite = 300): PainelV {
  const n = Math.round((+new Date(ate) - +new Date(de)) / 86400000) + 1;
  const pate = somarDias(de, -1), pde = somarDias(de, -n);
  const b = f.busca ? semAcento(f.busca.trim()) : '';
  const f0 = todas.filter((l) => (!f.tipo || l.tipo === f.tipo) && (!f.vistoriador || l.vistoriador_email === f.vistoriador.toLowerCase()) && (!b || casaTexto(l, b)));
  const fg = f0.filter((l) => casaGrupo(f.imob, l.imob_id) && casaGrupo(f.cidade, l.cidade) && casaGrupo(f.regiao, l.regiao));
  const noPer = (l: LinhaV, a: string, z: string) => { const d = diaDe(l.data); return d >= a && d <= z; };
  const cur = fg.filter((l) => noPer(l, de, ate));
  const ant = fg.filter((l) => noPer(l, pde, pate));
  const sel = (f.alerta ? fg.filter((l) => l.alerta === f.alerta) : cur.filter((l) => !f.etapa || l.etapa === f.etapa))
    .sort((x, y) => (y.data ?? '').localeCompare(x.data ?? ''));
  const contar = (ls: LinhaV[]) => { const e = zeroEtapas(); for (const l of ls) e[l.etapa]++; return e; };
  const g0 = f0.filter((l) => noPer(l, de, ate));
  const serie = new Map<string, number>();
  for (const l of cur) serie.set(diaDe(l.data), (serie.get(diaDe(l.data)) ?? 0) + 1);
  return {
    periodo: { de, ate, anterior_de: pde, anterior_ate: pate },
    gerado_em: new Date().toISOString(),
    linhas: sel.slice(0, limite),
    total_linhas: sel.length,
    etapas: contar(cur),
    anterior: contar(ant),
    atrasadas: cur.filter((l) => l.atrasada).length,
    sem_registro: cur.filter((l) => l.sem_registro).length,
    tempo_medio_h: tempoMedio(cur),
    alertas: {
      aguardando_24h: fg.filter((l) => l.alerta === 'aguardando_24h').length,
      prontas: fg.filter((l) => l.alerta === 'prontas').length,
      parada_app: fg.filter((l) => l.alerta === 'parada_app').length,
    },
    grupos: {
      imob: agrupar(g0, (l) => l.imob_id, (l) => l.imobiliaria, 'Sem imobiliária'),
      cidade: agrupar(g0, (l) => l.cidade, (l) => l.cidade, 'Sem cidade'),
      regiao: agrupar(g0, (l) => l.regiao, (l) => l.regiao, 'Sem região'),
    },
    serie: [...serie.entries()].sort().map(([dia, n]) => ({ dia, n })),
  };
}

// ---------------------------------------------------------------------------
// Imobiliária: agenda dela + laudos liberados → 4 etapas (Agendada / Em andamento / Em revisão / Liberada)
// ---------------------------------------------------------------------------
type AgendaImob = {
  id: string; codigo_rv: string | null; dia: string; inicio: string | null; tipo: string | null; imovel: string | null; bairro: string | null;
  cidade: string | null; grupo: string | null; imob_id: string | null; empresa: string | null; vist_nome: string | null; vist_email: string | null;
  geo_lat?: number | null; geo_lng?: number | null; criado_em?: string | null; codigo_cliente?: string | null; origem_painel?: string | null;
  /** situação do portal, quando a linha traz (ex.: "cancelada") */
  status?: string | null; situacao?: string | null;
};
/** Dias depois do agendamento em que a vistoria ainda pode estar em revisão (a imobiliária só enxerga laudos liberados). */
const DIAS_EM_REVISAO_IMOB = 3;
const cancelado = (a: AgendaImob) => /cancel/i.test(`${a.status ?? ''} ${a.situacao ?? ''}`);
type VistImob = {
  id: string; codigo_rv: string | null; tipo: string; endereco: string; data: string | null; vistoriador: string | null; vistoriador_email: string | null;
  total_fotos: number; fotos_confirmadas: number; situacao: string | null; agenda_id: string | null; imob_id: string | null; imobiliaria: string | null;
  revisor_email: string | null; liberada_em: string | null; contestacoes_abertas: number | null;
};
const cidadeChave = (c: string | null | undefined) => (c && c.trim() ? semAcento(c.trim()).toUpperCase() : null);
const tipoChave = (t: string | null | undefined) => semAcento(t ?? '').toUpperCase() || 'OUTRO';
function horaDoInicio(dia: string, inicio: string | null) {
  const m = (inicio ?? '').match(/(\d{2}):(\d{2})/);
  const h = m ? `${m[1]}:${m[2]}` : semAcento(inicio ?? '').startsWith('tarde') ? '13:00' : '09:00';
  return new Date(`${dia}T${h}:00`).toISOString();
}

export function linhasImob(agenda: AgendaImob[], vists: VistImob[], imobNome: string | null, frustradas: Set<string> = new Set()): LinhaV[] {
  const hoje = hojeIso();
  const porAgenda = new Set(vists.map((v) => v.agenda_id).filter(Boolean) as string[]);
  const ags = new Map(agenda.map((a) => [a.id, a]));
  const base = (x: Partial<LinhaV>): Omit<LinhaV, 'atrasada' | 'sem_registro' | 'alerta'> => ({
    origem: 'agenda', chave: '', vistoria_id: null, agenda_id: null, codigo_rv: null, tipo: 'OUTRO', endereco: null, cidade: null, regiao: null,
    imob_id: null, imobiliaria: imobNome, vistoriador: null, vistoriador_email: null, data: null, etapa: 'agendada', desde: null, mexida_em: null,
    situacao: null, total_fotos: 0, fotos_confirmadas: 0, ia_em: null, revisor_email: null, liberada_em: null, achados_abertos: 0,
    refazer_pendentes: 0, contestacoes_abertas: 0, lat: null, lng: null, ...x,
  });
  const ls: LinhaV[] = [];
  const limiteRevisao = somarDias(hoje, -DIAS_EM_REVISAO_IMOB);
  for (const a of agenda) {
    if (porAgenda.has(a.id) || cancelado(a)) continue; // cancelado não é vistoria em andamento
    // Passado sem laudo liberado: nos primeiros dias é "Em revisão"; depois disso não fica "Em revisão" para sempre —
    // volta a "Agendada" com o aviso "Sem registro" (igual à visão da Renova). A imobiliária não vê vistorias não
    // liberadas, então o prazo é a regra possível daqui.
    const semRegistro = a.dia < limiteRevisao;
    const etapa: EtapaV = frustradas.has(a.id) ? 'frustrada'
      : a.dia > hoje ? 'agendada' : a.dia === hoje ? 'campo' : semRegistro ? 'agendada' : 'revisao';
    const l = base({
      chave: a.id, agenda_id: a.id, codigo_rv: a.codigo_rv, tipo: tipoChave(a.tipo), endereco: a.imovel || a.bairro, cidade: cidadeChave(a.cidade),
      regiao: a.grupo, imob_id: a.imob_id, vistoriador: a.vist_nome, vistoriador_email: a.vist_email?.toLowerCase() ?? null,
      data: horaDoInicio(a.dia, a.inicio), etapa, desde: a.criado_em ?? null, lat: a.geo_lat ?? null, lng: a.geo_lng ?? null,
      codigo_imovel: a.codigo_cliente ?? null, // código do contrato que a imobiliária cadastrou
      agenda_painel: a.origem_painel === 'rv',
    });
    // sem etapas internas: nada de atraso/alerta para a imobiliária
    ls.push({ ...l, atrasada: false, sem_registro: etapa === 'agendada' && semRegistro, alerta: null });
  }
  for (const v of vists) {
    const a = v.agenda_id ? ags.get(v.agenda_id) : undefined;
    const l = base({
      origem: 'vistoria', chave: v.id, vistoria_id: v.id, agenda_id: v.agenda_id, codigo_rv: v.codigo_rv, tipo: tipoChave(v.tipo),
      endereco: v.endereco, cidade: cidadeChave(a?.cidade), regiao: a?.grupo ?? null, imob_id: v.imob_id, imobiliaria: v.imobiliaria ?? imobNome,
      vistoriador: v.vistoriador, vistoriador_email: v.vistoriador_email?.toLowerCase() ?? null, data: v.data, etapa: 'liberada',
      desde: v.liberada_em, situacao: v.situacao, total_fotos: v.total_fotos, fotos_confirmadas: v.fotos_confirmadas,
      liberada_em: v.liberada_em, revisor_email: v.revisor_email, contestacoes_abertas: v.contestacoes_abertas ?? 0,
      lat: a?.geo_lat ?? null, lng: a?.geo_lng ?? null, codigo_imovel: a?.codigo_cliente ?? null,
    });
    ls.push({ ...l, atrasada: false, sem_registro: false, alerta: null });
  }
  return ls;
}

// ---------------------------------------------------------------------------
// Carregar
// ---------------------------------------------------------------------------
type R<T> = { data: T | null; error: { message: string; code?: string } | null };
function ok<T>(r: R<T>, oQue: string): T {
  if (r.error) {
    console.error(oQue, r.error);
    if (r.error.code === '42501') throw new Error(`Sem permissão para ${oQue}.`);
    throw new Error(/[ãçéêíóú]/i.test(r.error.message) ? r.error.message : `Não foi possível ${oQue}. ${r.error.message}`);
  }
  return r.data as T;
}

const semVazios = (f: FiltrosV) => Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && v !== '')) as FiltrosV;

export async function carregarPainel(de: string, ate: string, f: FiltrosV, escopo: { imobId?: string | null }, imobNome: string | null): Promise<PainelV> {
  const filtros = semVazios(f);
  if (DEMO) {
    const { linhasDemo } = await import('./painelVistoriasDemo');
    let ls = linhasDemo();
    if (escopo.imobId) ls = ls.filter((l) => l.imob_id === escopo.imobId).map(paraImob);
    return montarPainel(ls, de, ate, filtros);
  }
  if (!escopo.imobId) {
    const [p, c] = await Promise.all([
      sb().rpc('rv_vistorias_painel', { p_de: de, p_ate: ate, p_filtros: { ...filtros, limite: 300 } }) as unknown as Promise<R<PainelV>>,
      sb().rpc('rv_canceladas_periodo', { p_de: de, p_ate: ate, p_imob_id: null }),
    ]);
    const painel = ok(p, 'ler as vistorias');
    await juntarBase(painel.linhas);
    return { ...painel, linhas: [...painel.linhas, ...linhasCanceladas(c.error ? [] : (c.data as Cancelada[] | null) ?? [], filtros)] };
  }
  // imobiliária: a agenda dela vai até 92 dias por chamada
  let de2 = de, aviso: string | undefined;
  if ((+new Date(ate) - +new Date(de)) / 86400000 > 91) {
    de2 = somarDias(ate, -91);
    aviso = 'Mostrando os últimos 92 dias do período.';
  }
  const [ag, vs, fr] = await Promise.all([
    sb().rpc('rv_imob_agenda', { p_imob_id: escopo.imobId, de: de2, ate }),
    sb().rpc('rv_imob_vistorias', { p_imob_id: escopo.imobId, busca: '', limite: 2000 }),
    sb().rpc('rv_frustradas_lista', { p_de: de2, p_ate: ate }),
  ]);
  // frustradas: se a leitura falhar, a tela segue sem a marca (não derruba o painel)
  const frs = new Set(((fr.error ? [] : fr.data) as { agenda_id: string; situacao?: string }[] | null ?? [])
    .filter((x) => x.situacao !== 'anulada').map((x) => x.agenda_id));
  const ls = linhasImob(ok(ag as R<AgendaImob[]>, 'ler a agenda') ?? [], ok(vs as R<VistImob[]>, 'ler os laudos') ?? [], imobNome, frs);
  const cs = await sb().rpc('rv_canceladas_periodo', { p_de: de2, p_ate: ate, p_imob_id: escopo.imobId });
  const painel = montarPainel(ls, de2, ate, filtros);
  return { ...painel, linhas: [...painel.linhas, ...linhasCanceladas(cs.error ? [] : (cs.data as Cancelada[] | null) ?? [], filtros, imobNome)], aviso };
}

/** Demonstração da visão da imobiliária: as etapas internas viram as 4 dela. */
export function paraImob(l: LinhaV): LinhaV {
  const etapa: EtapaV = l.etapa === 'agendada' || l.etapa === 'frustrada' ? l.etapa
    : l.etapa === 'campo' ? 'campo'
      : l.etapa === 'liberada' || l.etapa === 'contestacao' ? 'liberada' : 'revisao';
  return { ...l, etapa, atrasada: false, sem_registro: l.etapa === 'agendada' && l.sem_registro, alerta: null, achados_abertos: 0, refazer_pendentes: 0, ia_em: null };
}

/** Libera pelo painel (rv_liberar no banco; na demonstração marca a linha). */
export async function liberarLinha(l: LinhaV, liberar: (id: string) => Promise<void>) {
  if (DEMO) {
    const { liberarDemo } = await import('./painelVistoriasDemo');
    liberarDemo(l.chave);
    return;
  }
  if (!l.vistoria_id) throw new Error('Sem vistoria do app para liberar.');
  await liberar(l.vistoria_id);
}

/** Canceladas (rv_canceladas_periodo) viram linhas só de consulta, em laranja. Respeitam os filtros simples da tela. */
interface Cancelada { id: string; dia: string; inicio: string | null; tipo: string; imovel: string | null; bairro: string | null; cidade: string | null;
  imob_id: string | null; empresa: string | null; codigo_rv: string | null; codigo_cliente: string | null; vist_nome: string | null;
  motivo: string | null; por_tipo: string; em: string }
function linhasCanceladas(cs: Cancelada[], f: FiltrosV, imobNome: string | null = null): LinhaV[] {
  const fx = f as Record<string, unknown>;
  return cs
    .filter((c) => (!fx.imob || fx.imob === c.imob_id) && (!fx.tipo || String(fx.tipo).toUpperCase() === tipoChave(c.tipo)) && !fx.vistoriador && !fx.etapa && !fx.alerta && !fx.regiao
      && (!fx.cidade || cidadeChave(c.cidade) === fx.cidade)
      && (!fx.busca || [c.codigo_rv, c.codigo_cliente, c.imovel, c.empresa].join(' ').toLowerCase().includes(String(fx.busca).toLowerCase())))
    .map((c) => ({
      origem: 'agenda', chave: `cancelada:${c.id}`, vistoria_id: null, agenda_id: null, codigo_rv: c.codigo_rv, tipo: tipoChave(c.tipo),
      endereco: c.imovel || c.bairro, cidade: cidadeChave(c.cidade), regiao: null, imob_id: c.imob_id, imobiliaria: c.empresa ?? imobNome,
      vistoriador: c.vist_nome, vistoriador_email: null, data: horaDoInicio(c.dia, c.inicio), etapa: 'agendada', desde: c.em, mexida_em: null,
      situacao: null, total_fotos: 0, fotos_confirmadas: 0, ia_em: null, revisor_email: null, liberada_em: null, achados_abertos: 0,
      refazer_pendentes: 0, contestacoes_abertas: 0, atrasada: false, sem_registro: false, alerta: null, lat: null, lng: null,
      codigo_imovel: c.codigo_cliente, cancelada: { motivo: c.motivo, por_tipo: c.por_tipo, em: c.em },
    } as LinhaV));
}

/** Saída e revistoria: marca na linha se o PDF/base já está no agendamento. Se a leitura falhar, a lista segue sem o selo. */
async function juntarBase(linhas: LinhaV[]) {
  const quer = linhas.filter((l) => l.agenda_id && /^(SAIDA|REVISTORIA)$/.test(String(l.tipo ?? '').toUpperCase()));
  if (!quer.length) return;
  const ids = [...new Set(quer.map((l) => l.agenda_id as string))];
  const r = await sb().rpc('rv_agenda_base_info', { p_ids: ids });
  if (r.error || !Array.isArray(r.data)) return;
  const por = new Map((r.data as { agenda_id: string; tem_origem: boolean; tem_pdf: boolean; tem_zip: boolean }[]).map((x) => [x.agenda_id, x]));
  for (const l of quer) {
    const x = por.get(l.agenda_id as string);
    if (x) l.base = { pdf: x.tem_pdf, origem: x.tem_origem, zip: x.tem_zip };
  }
}
