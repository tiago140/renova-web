// Operação › Visão geral: vistorias do período com a etapa de cada uma, frustradas e capacidade por dia/região.
// Uma chamada (rv_visao_geral) traz as linhas; as contas por imobiliária, dia e vistoriador são feitas aqui (puras).
// Contrato: painel/BACKEND.md › "Operação" › rv_visao_geral. Demonstração: derivada de temposDemo (Sorocaba e região).
import { DEMO } from '../config';
import { hojeIso, inicioSemana, somarDias } from '../util';
import { rng, temposDemo } from './operacao';

export type Etapa = 'agendada' | 'em_andamento' | 'concluida' | 'em_revisao' | 'liberada' | 'frustrada';
export const ETAPAS: Etapa[] = ['agendada', 'em_andamento', 'concluida', 'em_revisao', 'liberada', 'frustrada'];
export const ROTULO_ETAPA: Record<Etapa, string> = {
  agendada: 'Agendada', em_andamento: 'Em andamento', concluida: 'Concluída', em_revisao: 'Em revisão', liberada: 'Liberada', frustrada: 'Frustrada',
};
export const DICA_ETAPA: Record<Etapa, string> = {
  agendada: 'Na agenda, ainda sem início no app ou no check-in.',
  em_andamento: 'O vistoriador começou e ainda não terminou.',
  concluida: 'Terminada no campo, ainda sem revisão aberta.',
  em_revisao: 'Laudo em revisão pela equipe.',
  liberada: 'Laudo liberado para a imobiliária (inclui contestadas e encerradas).',
  frustrada: 'Não aconteceu (imóvel fechado, ninguém no local…). Vem da planilha de vistorias.',
};

export interface VgLinha {
  agenda_id: string | null;
  vistoria_id: string | null;
  codigo_rv: string | null;
  tipo: string;
  dia: string;
  slot: string | null; // "09:00" … "16:00", "Manhã", "Tarde" ou null
  previsto: string | null;
  regiao: string | null;
  imob_id: string | null;
  empresa: string | null;
  endereco: string | null;
  bairro: string | null;
  vist_email: string | null;
  vist_nome: string | null;
  inicio: string | null;
  fim: string | null;
  duracao_min: number | null;
  atraso_min: number | null;
  situacao: string | null;
  liberada_em: string | null;
  contestada: boolean;
  atrasada: boolean;
  sem_registro: boolean;
  etapa: Etapa;
}
export interface VgFrustrada { dia: string; imob_id: string | null; empresa: string | null; vistoriador: string | null; tipo: string; regiao: string | null }
export interface VgCapacidade { dia: string; regiao: string; ocupadas: number; vagas: number }
export interface VgDados {
  de: string;
  ate: string;
  gerado_em: string;
  horarios: string[];
  limite_por_horario: number;
  linhas: VgLinha[];
  frustradas: VgFrustrada[];
  capacidade: VgCapacidade[];
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------
async function real(de: string, ate: string, regiao: string | null, tipo: string | null): Promise<VgDados> {
  const { sb } = await import('./supabase');
  const { data, error } = await sb().rpc('rv_visao_geral', { p_de: de, p_ate: ate, p_regiao: regiao, p_tipo: tipo });
  if (error) {
    console.error('ler a visão geral', error);
    if (error.code === '42501') throw new Error('Só a equipe Renova vê a Operação.');
    if (error.code === 'PGRST202' || /does not exist|could not find/i.test(error.message)) {
      throw new Error('A Visão geral ainda não foi instalada no banco (rv_visao_geral).');
    }
    throw new Error(/[ãçéêíóú]/i.test(error.message) ? error.message : `Não foi possível ler a visão geral. ${error.message}`);
  }
  return data as VgDados;
}

// Demonstração: as mesmas paradas de temposDemo, espalhadas por mais imobiliárias e por três regiões.
const IMOBS_DEMO = [
  'Imobiliária Exemplo', 'Lar Ideal Imóveis', 'Casa Nova Negócios', 'Sorocaba Prime Imóveis', 'Morada do Sol Imóveis',
  'Chave Certa Imobiliária', 'Ponto Alto Imóveis', 'Vila Rica Negócios', 'Bairro Bom Imóveis', 'Nova Era Imobiliária',
];
const PESOS = [16, 13, 11, 9, 7, 5, 4, 3, 2, 1];
const REGIAO_VIST: Record<string, string> = {
  'ana.souza@exemplo.com': 'SOROCABA', 'bruno.martins@exemplo.com': 'SOROCABA',
  'carla.nunes@exemplo.com': 'PIRACICABA', 'diego.ramos@exemplo.com': 'CERQUILHO E TIETÊ',
};
const REGIOES_DEMO = ['SOROCABA', 'PIRACICABA', 'CERQUILHO E TIETÊ'];
function imobDemo(chave: string) {
  const r = rng(`imobvg|${chave}`)() * PESOS.reduce((a, b) => a + b, 0);
  let s = 0;
  for (let i = 0; i < PESOS.length; i++) {
    s += PESOS[i];
    if (r < s) return i;
  }
  return 0;
}
const hmBrt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : null;

function demo(de: string, ate: string, regiao: string | null, tipo: string | null): VgDados {
  const hoje = hojeIso();
  const linhas: VgLinha[] = temposDemo(de, ate).map((t) => {
    const ii = imobDemo(t.agenda_id ?? t.codigo_rv ?? '');
    const r = rng(`vg|${t.agenda_id}`);
    const etapa: Etapa = t.situacao === 'liberada' ? 'liberada' : t.situacao === 'em_revisao' ? 'em_revisao'
      : t.status === 'concluida' ? 'concluida' : t.status === 'em_andamento' ? 'em_andamento' : 'agendada';
    return {
      agenda_id: t.agenda_id, vistoria_id: t.vistoria_id, codigo_rv: t.codigo_rv, tipo: t.tipo, dia: t.dia, slot: hmBrt(t.agendada), previsto: t.agendada,
      regiao: REGIAO_VIST[t.vistoriador_email ?? ''] ?? 'SOROCABA', imob_id: `imob-${ii}`, empresa: IMOBS_DEMO[ii], endereco: t.endereco, bairro: null,
      vist_email: t.vistoriador_email, vist_nome: t.vistoriador, inicio: t.inicio, fim: t.fim, duracao_min: t.duracao_min, atraso_min: t.atraso_min,
      situacao: t.situacao, liberada_em: t.liberada_em, contestada: etapa === 'liberada' && r() < 0.1 + ii * 0.012,
      atrasada: t.status === 'atrasada' || t.status === 'sem_registro' || (t.atraso_min ?? 0) > 15, sem_registro: t.status === 'sem_registro', etapa,
    };
  }).filter((l) => {
    // volume desigual entre os dias (segunda cheia, sábado leve), para o calendário ter o que mostrar
    const dow = new Date(`${l.dia}T12:00:00-03:00`).getUTCDay();
    const fator = (0.35 + 0.65 * rng(`vol|${l.dia}`)()) * (dow === 6 ? 0.45 : dow === 1 ? 1.15 : 1);
    return rng(`fica|${l.agenda_id}`)() < fator && (!regiao || l.regiao === regiao) && (!tipo || l.tipo === tipo);
  }).reverse();
  const frustradas: VgFrustrada[] = [];
  for (let d = de; d <= ate && d < hoje; d = somarDias(d, 1)) {
    const r = rng(`fr|${d}`);
    if (new Date(`${d}T12:00:00-03:00`).getUTCDay() === 0 || r() > 0.45) continue;
    const ii = imobDemo(`fr${d}`);
    const vi = Math.floor(r() * 4);
    const f: VgFrustrada = {
      dia: d, imob_id: `imob-${ii}`, empresa: IMOBS_DEMO[ii], vistoriador: ['Ana Souza', 'Bruno Martins', 'Carla Nunes', 'Diego Ramos'][vi],
      tipo: r() < 0.6 ? 'ENTRADA' : 'SAIDA', regiao: Object.values(REGIAO_VIST)[vi],
    };
    if ((!regiao || f.regiao === regiao) && (!tipo || f.tipo === tipo)) frustradas.push(f);
  }
  const capacidade: VgCapacidade[] = [];
  for (let d = de; d <= ate; d = somarDias(d, 1)) {
    const dom = new Date(`${d}T12:00:00-03:00`).getUTCDay() === 0;
    for (const rg of REGIOES_DEMO) {
      if (regiao && rg !== regiao) continue;
      // um pouco de agenda "de fora" (outros painéis) para a ocupação não ficar idêntica ao que aparece aqui
      const extra = dom ? 0 : Math.round(rng(`cap|${d}|${rg}`)() * (rg === 'SOROCABA' ? 14 : 6));
      capacidade.push({ dia: d, regiao: rg, ocupadas: linhas.filter((l) => l.dia === d && l.regiao === rg).length + extra, vagas: dom ? 0 : 30 });
    }
  }
  return { de, ate, gerado_em: new Date().toISOString(), horarios: ['09:00', '10:30', '12:00', '13:00', '14:30', '16:00'], limite_por_horario: 5, linhas, frustradas, capacidade };
}

export async function lerVisao(de: string, ate: string, regiao: string | null, tipo: string | null): Promise<VgDados> {
  if (DEMO) {
    await new Promise((r) => setTimeout(r, 120));
    return demo(de, ate, regiao, tipo);
  }
  return real(de, ate, regiao || null, tipo || null);
}

// ---------------------------------------------------------------------------
// Contas (puras)
// ---------------------------------------------------------------------------
/** Linhas + frustradas num formato só (frustrada não tem código RV nem horário). */
export function itensDe(d: VgDados): VgLinha[] {
  // a planilha traz só o nome do vistoriador: liga ao e-mail pelo começo do nome (mesma regra de rv_operacao_resumo)
  const sa = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const nomes = new Map<string, { email: string | null; nome: string }>();
  for (const l of d.linhas) if (l.vist_nome) nomes.set(sa(l.vist_nome), { email: l.vist_email, nome: l.vist_nome });
  const achar = (n: string | null) => {
    if (!n) return null;
    const x = sa(n);
    for (const [k, v] of nomes) if (x.startsWith(k) || k.startsWith(x)) return v;
    return null;
  };
  const fr: VgLinha[] = d.frustradas.map((f) => ({
    agenda_id: null, vistoria_id: null, codigo_rv: null, tipo: f.tipo, dia: f.dia, slot: null, previsto: null, regiao: f.regiao, imob_id: f.imob_id,
    empresa: f.empresa, endereco: null, bairro: null, vist_email: achar(f.vistoriador)?.email ?? null, vist_nome: achar(f.vistoriador)?.nome ?? f.vistoriador, inicio: null, fim: null, duracao_min: null,
    atraso_min: null, situacao: null, liberada_em: null, contestada: false, atrasada: false, sem_registro: false, etapa: 'frustrada' as const,
  }));
  return [...d.linhas, ...fr];
}

export const chaveImob = (l: Pick<VgLinha, 'imob_id' | 'empresa'>) => l.imob_id ?? (l.empresa ? `nome:${l.empresa}` : 'sem');
export const nomeImob = (l: Pick<VgLinha, 'empresa'>) => l.empresa || 'Sem imobiliária';
export const chaveVist = (l: Pick<VgLinha, 'vist_email' | 'vist_nome'>) => l.vist_email ?? (l.vist_nome ? `nome:${l.vist_nome.toLowerCase()}` : 'sem');
export const nomeVist = (l: Pick<VgLinha, 'vist_nome' | 'vist_email'>) => l.vist_nome || l.vist_email || 'Sem vistoriador';

export type PorEtapa = Record<Etapa, number>;
export const zeroEtapas = (): PorEtapa => ({ agendada: 0, em_andamento: 0, concluida: 0, em_revisao: 0, liberada: 0, frustrada: 0 });
export function contarEtapas(ls: VgLinha[]): PorEtapa {
  const c = zeroEtapas();
  for (const l of ls) c[l.etapa]++;
  return c;
}

export interface Numeros {
  agendadas: number; em_andamento: number; concluidas: number; atrasadas: number; em_revisao: number; liberadas: number; frustradas: number; total: number;
}
/** Números do topo. "Concluídas" = terminadas no campo (inclui as que já estão em revisão ou liberadas). */
export function numeros(ls: VgLinha[]): Numeros {
  const c = contarEtapas(ls);
  return {
    agendadas: ls.filter((l) => l.agenda_id).length, em_andamento: c.em_andamento, concluidas: c.concluida + c.em_revisao + c.liberada,
    atrasadas: ls.filter((l) => l.atrasada).length, em_revisao: c.em_revisao, liberadas: c.liberada, frustradas: c.frustrada, total: ls.length,
  };
}

const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** Horas do horário agendado até a liberação do laudo. */
export function horasAteLiberar(ls: VgLinha[]) {
  const h = ls.filter((l) => l.liberada_em && l.previsto && l.liberada_em > l.previsto).map((l) => (+new Date(l.liberada_em!) - +new Date(l.previsto!)) / 3600_000);
  const m = media(h);
  return m == null ? null : Math.round(m * 10) / 10;
}
export function pctContestadas(ls: VgLinha[]) {
  const lib = ls.filter((l) => l.etapa === 'liberada');
  return lib.length ? Math.round((100 * lib.filter((l) => l.contestada).length) / lib.length) : null;
}
export function tempoMedio(ls: VgLinha[]) {
  const m = media(ls.map((l) => l.duracao_min).filter((x): x is number => x != null));
  return m == null ? null : Math.round(m);
}

export interface Grupo { chave: string; nome: string; itens: VgLinha[]; etapas: PorEtapa; total: number }
export function agrupar(ls: VgLinha[], chave: (l: VgLinha) => string, nome: (l: VgLinha) => string): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const l of ls) {
    const k = chave(l);
    let g = m.get(k);
    if (!g) m.set(k, (g = { chave: k, nome: nome(l), itens: [], etapas: zeroEtapas(), total: 0 }));
    g.itens.push(l);
    g.etapas[l.etapa]++;
    g.total++;
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Dias de de..ate (inclusive). */
export function diasEntre(de: string, ate: string) {
  const r: string[] = [];
  for (let d = de; d <= ate && r.length < 400; d = somarDias(d, 1)) r.push(d);
  return r;
}

// ---------------------------------------------------------------------------
// Período
// ---------------------------------------------------------------------------
export type ModoPeriodo = 'ontem' | 'hoje' | 'amanha' | 'semana' | 'mes' | 'custom';
export const fimDoMes = (iso: string) => {
  const [a, m] = iso.split('-').map(Number);
  const d = new Date(a, m, 0, 12);
  return `${a}-${String(m).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const inicioDoMes = (iso: string) => `${iso.slice(0, 7)}-01`;
export function periodoDe(modo: ModoPeriodo, hoje: string, de?: string, ate?: string): [string, string] {
  if (modo === 'hoje') return [hoje, hoje];
  if (modo === 'ontem') return [somarDias(hoje, -1), somarDias(hoje, -1)];
  if (modo === 'amanha') return [somarDias(hoje, 1), somarDias(hoje, 1)];
  if (modo === 'semana') return [inicioSemana(hoje), somarDias(inicioSemana(hoje), 6)];
  if (modo === 'mes') return [inicioDoMes(hoje), fimDoMes(hoje)];
  return [de ?? hoje, ate ?? hoje];
}
/** Período anterior de mesmo tamanho (mês → mês anterior inteiro). */
export function periodoAnterior(modo: ModoPeriodo, de: string, ate: string): [string, string] {
  if (modo === 'mes') {
    const ini = inicioDoMes(somarDias(de, -1));
    return [ini, fimDoMes(ini)];
  }
  const n = diasEntre(de, ate).length;
  return [somarDias(de, -n), somarDias(de, -1)];
}
