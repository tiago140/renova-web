// Área de Correção (Tiago, 21/11/2026): a fila de quem corrige laudos, com prazo, quem está em cada vistoria e a linha
// do tempo do que foi feito. Banco: backend/supabase/sql/correcao_area.sql.
//  - rv_correcao_painel(p_liberadas_desde) → a fila inteira (os filtros são feitos aqui, na hora)
//  - rv_correcao_historico(p_vistoria)     → os passos, com o antes e o depois das correções
//  - rv_correcao_presente(vistoria, aba)   → "estou nesta vistoria" (de 30 em 30 s) e quem mais está
//  - rv_correcao_concluir(vistoria, ok)    → "Correção concluída" (vai para Aguardando liberação)
//  - rv_correcao_sinal (tempo real)        → toda mudança numa vistoria avisa as telas abertas, de todas as pessoas
// Abas do mesmo navegador também conversam por BroadcastChannel (instantâneo, e é o que faz a demonstração funcionar).
import { DEMO, EMBUTIDO, PORTAL } from '../config';
import { sb } from './supabase';

export type EtapaC = 'chegando' | 'pendente' | 'correcao' | 'ajustes' | 'liberar' | 'liberada';
export const ETAPAS_C: EtapaC[] = ['chegando', 'pendente', 'correcao', 'ajustes', 'liberar', 'liberada'];
export const ROTULO_ETAPA_C: Record<EtapaC, string> = {
  chegando: 'Chegando do app', pendente: 'Pendente', correcao: 'Em correção', ajustes: 'Ajustes com vistoriador',
  liberar: 'Aguardando liberação', liberada: 'Liberada',
};
export const CURTO_ETAPA_C: Record<EtapaC, string> = {
  chegando: 'Chegando', pendente: 'Pendente', correcao: 'Em correção', ajustes: 'Ajustes', liberar: 'Liberar', liberada: 'Liberada',
};
export const DICA_ETAPA_C: Record<EtapaC, string> = {
  chegando: 'O vistoriador finalizou e as fotos ainda estão subindo.',
  pendente: 'Chegou inteira e ninguém mexeu ainda (nem a NOVA).',
  correcao: 'A NOVA ou alguém da equipe já está corrigindo.',
  ajustes: 'Foi pedido ao vistoriador para refazer ou reenviar algo.',
  liberar: 'Correção feita: falta só liberar o laudo para a imobiliária.',
  liberada: 'Laudo liberado (no período escolhido).',
};

export interface CorrecoesC { ia: number; a_decidir: number; aceitas: number; desfeitas: number; manuais: number; sugeridas: number }
export interface LinhaC {
  vistoria_id: string;
  codigo_rv: string | null;
  tipo: string;
  endereco: string | null;
  cidade: string | null;
  imob_id: string | null;
  imobiliaria: string | null;
  vistoriador: string | null;
  vistoriador_email: string | null;
  data: string | null;
  etapa: EtapaC;
  etapa_desde: string | null;
  /** fotos terminaram de chegar (começa a contar o prazo) */
  chegada: string;
  /** horas desde a chegada (até a liberação, se liberada) */
  horas: number;
  prazo_em: string;
  total_fotos: number;
  fotos_confirmadas: number;
  correcoes: CorrecoesC;
  /** apontamentos abertos de gravidade alta e média (os leves não contam) */
  achados_abertos: number;
  /** quantos itens têm esses apontamentos */
  itens_apontados?: number;
  refazer_pendentes: number;
  reenvio_pendente: number;
  ia_em: string | null;
  ia_rodando: number;
  ia_na_fila: number;
  /** "Corrigir agora" pedido na área de Correção (rv_ia_urgentes) */
  ia_urgente?: boolean;
  /** NOVA trabalhando (fila, agora ou rodando): itens revisados até aqui */
  ia_progresso?: { total: number; faltam: number } | null;
  correcao_ok_em: string | null;
  correcao_ok_por: string | null;
  revisor: string | null;
  liberada_em: string | null;
  ultima: { em: string; quem: string | null; o_que: string } | null;
  /** só demonstração: a vistoria fictícia que abre ao clicar */
  abrir_id?: string;
}
export interface PresencaC { vistoria_id: string; email: string; nome: string | null; desde: string }
export interface PainelC {
  gerado_em: string;
  prazo_h: number;
  aviso_pct: number;
  liberadas_desde: string;
  linhas: LinhaC[];
  presenca: PresencaC[];
  eu: string | null;
}
export interface ItemPassoC { id?: string; ambiente?: string; item?: string; antes?: string; depois?: string; situacao?: string; tipo?: string }
export interface PassoC { de: string; ate: string; tipo: string; quem: string | null; titulo: string; detalhe?: string; n: number; itens?: ItemPassoC[] }

type R<T> = { data: T | null; error: { message: string } | null };
function ok<T>(r: R<T>, oQue: string): T {
  if (r.error) throw new Error(/[ãçéêíóú]/i.test(r.error.message) ? r.error.message : `Não foi possível ${oQue}. ${r.error.message}`);
  return r.data as T;
}

// ---------------------------------------------------------------------------
// Prazo (o que pinta o cartão)
// ---------------------------------------------------------------------------
export type SituacaoPrazo = 'ok' | 'perto' | 'atrasada' | 'cumprido' | 'estourado';
export interface PrazoC { sit: SituacaoPrazo; pct: number; horas: number; restam: number; texto: string }
/** Situação do prazo agora: dentro, perto (passou de aviso_pct), atrasada; nas liberadas, cumprido ou estourado. */
export function prazoDe(l: LinhaC, p: Pick<PainelC, 'prazo_h' | 'aviso_pct'>, agora = Date.now()): PrazoC {
  const ini = +new Date(l.chegada);
  const fim = l.etapa === 'liberada' && l.liberada_em ? +new Date(l.liberada_em) : agora;
  const horas = Math.max(0, (fim - ini) / 3600000);
  const pct = Math.min(1.5, horas / p.prazo_h);
  const restam = p.prazo_h - horas;
  if (l.etapa === 'liberada') {
    return restam >= 0
      ? { sit: 'cumprido', pct, horas, restam, texto: `Liberada em ${duracao(horas)}` }
      : { sit: 'estourado', pct, horas, restam, texto: `Liberada em ${duracao(horas)} (${duracao(-restam)} além do prazo)` };
  }
  if (restam < 0) return { sit: 'atrasada', pct, horas, restam, texto: `Atrasada ${duracao(-restam)}` };
  if (pct * 100 >= p.aviso_pct) return { sit: 'perto', pct, horas, restam, texto: `Vence em ${duracao(restam)}` };
  return { sit: 'ok', pct, horas, restam, texto: `Faltam ${duracao(restam)}` };
}

/** 0,4 h → "24 min"; 5,5 h → "5 h 30"; 50 h → "2 d 2 h". */
export function duracao(h: number): string {
  const min = Math.round(h * 60);
  if (min < 60) return `${Math.max(1, min)} min`;
  const hh = Math.floor(min / 60), mm = min % 60;
  if (hh < 24) return mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`;
  const d = Math.floor(hh / 24), r = hh % 24;
  return r ? `${d} d ${r} h` : `${d} d`;
}
/** "agora", "há 5 min", "há 3 h", "há 2 d". */
export function ha(iso: string | null | undefined, agora = Date.now()): string {
  if (!iso) return '';
  const h = (agora - +new Date(iso)) / 3600000;
  if (h < 1 / 60) return 'agora';
  return `há ${duracao(h)}`;
}

// ---------------------------------------------------------------------------
// Abrir numa aba nova (dentro do portal, quando o painel está embutido)
// ---------------------------------------------------------------------------
export function linkVistoria(l: Pick<LinhaC, 'vistoria_id' | 'abrir_id'>, rota: '' | '/laudo' = ''): string {
  const id = l.abrir_id ?? l.vistoria_id;
  const caminho = `/vistorias/${id}${rota}`;
  if (rota === '/laudo') return `${import.meta.env.BASE_URL}vistorias/${id}/laudo`; // a impressão abre solta
  return EMBUTIDO ? PORTAL.painel(caminho) : `${import.meta.env.BASE_URL}vistorias/${id}`;
}

/** Abre várias vistorias de uma vez, cada uma numa aba. Devolve quantas o navegador deixou abrir. */
export function abrirEmAbas(ls: LinhaC[]): number {
  let n = 0;
  for (const l of ls) {
    const w = window.open(linkVistoria(l), `rv-vistoria-${l.abrir_id ?? l.vistoria_id}`);
    if (w) n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Chamadas
// ---------------------------------------------------------------------------
export async function carregarCorrecao(liberadasDesde: string): Promise<PainelC> {
  if (DEMO) return demoPainel(liberadasDesde);
  const p = ok(await sb().rpc('rv_correcao_painel', { p_liberadas_desde: liberadasDesde }) as R<PainelC>, 'ler a fila de correção');
  return { ...p, linhas: p.linhas ?? [], presenca: p.presenca ?? [] };
}

export async function historicoCorrecao(vistoriaId: string): Promise<PassoC[]> {
  if (DEMO) return demoHistorico(vistoriaId);
  return ok(await sb().rpc('rv_correcao_historico', { p_vistoria: vistoriaId }) as R<PassoC[]>, 'ler a linha do tempo') ?? [];
}

export interface PresenteC { email: string; nome: string | null; desde: string; eu: boolean }
export interface PresencaVistoria { presentes: PresenteC[]; correcao_ok_em: string | null; correcao_ok_por: string | null }
export async function marcarPresenca(vistoriaId: string, aba: string, sair = false): Promise<PresencaVistoria> {
  if (DEMO) return demoPresenca(vistoriaId, aba, sair);
  const r = ok(await sb().rpc('rv_correcao_presente', { p_vistoria: vistoriaId, p_aba: aba, p_sair: sair }) as R<PresencaVistoria>, 'marcar a presença');
  return { presentes: r?.presentes ?? [], correcao_ok_em: r?.correcao_ok_em ?? null, correcao_ok_por: r?.correcao_ok_por ?? null };
}

// ---------------------------------------------------------------------------
// Corrigir com a NOVA, várias de uma vez (rv_correcao_nova)
// ---------------------------------------------------------------------------
export type ModoNova = 'previa' | 'lote' | 'agora';
export interface LinhaNova { vistoria_id: string; itens: number; na_fila: number; motivo: string | null; custo_agora: number; custo_lote: number; urgente: boolean }
export interface ResultadoNova {
  modo: ModoNova; vistorias: number; itens: number; linhas: LinhaNova[];
  custo_item: number; custo_agora: number; custo_lote: number; politica: string | null;
}
export async function corrigirComNova(ids: string[], modo: ModoNova): Promise<ResultadoNova> {
  if (DEMO) return demoNova(ids, modo);
  const r = ok(await sb().rpc('rv_correcao_nova', { p_vistorias: ids, p_modo: modo }) as R<ResultadoNova>, 'pedir a correção à NOVA');
  if (modo !== 'previa') for (const id of ids) avisarAbas(id, 'nova');
  return r;
}

export async function concluirCorrecao(vistoriaId: string, okConcluida: boolean): Promise<void> {
  if (DEMO) { demoConcluir(vistoriaId, okConcluida); avisarAbas(vistoriaId); return; }
  ok(await sb().rpc('rv_correcao_concluir', { p_vistoria: vistoriaId, p_ok: okConcluida }) as R<null>, 'marcar a correção');
  avisarAbas(vistoriaId);
}

/** Identidade desta aba. Fica só na memória da página: o sessionStorage é copiado para a aba aberta por
 *  window.open, e as duas ficariam com o mesmo id (uma ignoraria os avisos da outra). */
const ABA = Math.random().toString(36).slice(2, 10);
export function idAba(): string {
  return ABA;
}

// ---------------------------------------------------------------------------
// Tempo real: banco (todas as pessoas) + BroadcastChannel (abas deste navegador)
// ---------------------------------------------------------------------------
let canal: BroadcastChannel | null = null;
function canalAbas(): BroadcastChannel | null {
  if (canal) return canal;
  try { canal = new BroadcastChannel('rv-correcao'); } catch { canal = null; }
  return canal;
}
/** Avisa as outras abas deste navegador que a vistoria mudou (o banco avisa as outras pessoas). */
export function avisarAbas(vistoriaId: string, oQue = 'painel') {
  try { canalAbas()?.postMessage({ vistoria_id: vistoriaId, aba: idAba(), o_que: oQue }); } catch { /* sem canal */ }
}

export type EstadoAoVivo = 'conectando' | 'ao_vivo' | 'sem_conexao';
/** Escuta mudanças (de uma vistoria ou de todas). Devolve a função que para de escutar. */
export function ouvirCorrecao(aoMudar: (vistoriaId: string | null, oQue: string | null) => void, opcoes: { vistoriaId?: string; aoEstado?: (e: EstadoAoVivo) => void } = {}): () => void {
  const { vistoriaId, aoEstado } = opcoes;
  const eu = idAba();
  const c = canalAbas();
  const doCanal = (ev: MessageEvent) => {
    const d = ev.data as { vistoria_id?: string; aba?: string; o_que?: string } | null;
    if (!d || d.aba === eu) return;
    if (vistoriaId && d.vistoria_id !== vistoriaId) return;
    aoMudar(d.vistoria_id ?? null, d.o_que ?? null);
  };
  c?.addEventListener('message', doCanal);
  if (DEMO) {
    aoEstado?.('ao_vivo');
    return () => c?.removeEventListener('message', doCanal);
  }
  aoEstado?.('conectando');
  const ch = sb().channel(`rv-correcao-${vistoriaId ?? 'fila'}-${eu}-${Math.random().toString(36).slice(2, 6)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rv_correcao_sinal', ...(vistoriaId ? { filter: `vistoria_id=eq.${vistoriaId}` } : {}) },
      (p) => {
        const n = (p.new ?? {}) as { vistoria_id?: string; o_que?: string };
        const o = (p.old ?? {}) as { vistoria_id?: string };
        aoMudar(n.vistoria_id ?? o.vistoria_id ?? null, n.o_que ?? null);
      })
    .subscribe((st) => {
      if (st === 'SUBSCRIBED') aoEstado?.('ao_vivo');
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') aoEstado?.('sem_conexao');
    });
  return () => {
    c?.removeEventListener('message', doCanal);
    void sb().removeChannel(ch);
  };
}

// ---------------------------------------------------------------------------
// Demonstração (dados fictícios; a presença e o "concluída" ficam no navegador, para testar várias abas)
// ---------------------------------------------------------------------------
const H = 3600000;
const PESSOAS = [
  { email: 'ana@exemplo.com', nome: 'Ana Ribeiro' },
  { email: 'bruno@exemplo.com', nome: 'Bruno Costa' },
  { email: 'carla@exemplo.com', nome: 'Carla Mendes' },
];
const VIST = ['Pedro Alves', 'Marina Souza', 'Lucas Pereira', 'Rafael Lima'];
const IMOBS = [['imob-horizonte', 'Imobiliária Horizonte'], ['imob-central', 'Central Imóveis'], ['imob-vale', 'Vale Verde Imóveis'], ['imob-norte', 'Norte Sul Negócios']];
const RUAS = ['Rua das Acácias, 120 — ap 32', 'Av. Brasil, 1450', 'Rua Sete de Setembro, 88', 'Rua dos Ipês, 501 — casa 2', 'Av. Independência, 2300 — ap 104',
  'Rua Pernambuco, 77', 'Rua Monte Alegre, 912', 'Rua Barão de Itapetininga, 15', 'Rua XV de Novembro, 640', 'Av. São Paulo, 3010 — ap 12',
  'Rua Tiradentes, 230', 'Rua Rio Branco, 1200', 'Rua das Palmeiras, 45', 'Rua Santos Dumont, 318', 'Av. Itavuvu, 990', 'Rua Coronel Nogueira, 52',
  'Rua Humaitá, 404', 'Rua da Penha, 1180', 'Rua Gonçalves Dias, 66', 'Av. Washington Luiz, 777'];
const CIDADES = ['SOROCABA', 'VOTORANTIM', 'ITU', 'PIRACICABA'];
// [etapa, horas desde a chegada, a decidir, achados, refazer, pessoa presente (índice) ou -1, concluída]
const PLANO: [EtapaC, number, number, number, number, number, boolean][] = [
  ['chegando', 0.4, 0, 0, 0, -1, false], ['chegando', 1.2, 0, 0, 0, -1, false],
  ['pendente', 2.5, 0, 0, 0, -1, false], ['pendente', 19.5, 0, 0, 0, -1, false], ['pendente', 30, 0, 0, 0, -1, false], ['pendente', 6, 0, 0, 0, -1, false],
  ['correcao', 3, 8, 2, 0, 0, false], ['correcao', 21, 3, 0, 0, 1, false], ['correcao', 27.5, 12, 4, 0, -1, false], ['correcao', 11, 0, 1, 0, 2, false],
  ['correcao', 15, 5, 0, 0, 0, false],
  ['ajustes', 26, 0, 0, 2, -1, false], ['ajustes', 9, 0, 0, 1, -1, false],
  ['liberar', 17, 0, 0, 0, -1, true], ['liberar', 23.2, 0, 0, 0, -1, false], ['liberar', 5, 0, 0, 0, -1, true],
  ['liberada', 14, 0, 0, 0, -1, true], ['liberada', 31, 0, 0, 0, -1, true], ['liberada', 8, 0, 0, 0, -1, true], ['liberada', 20, 0, 0, 0, -1, true],
];
function demoLer<T>(k: string, padrao: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : padrao; } catch { return padrao; }
}
function demoGravar(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ }
}
const demoId = (i: number) => `c0e1d2a3-0000-4000-8000-${String(i).padStart(12, '0')}`;
/** As 8 primeiras linhas abrem as 8 vistorias fictícias da demonstração (uma cada); as demais, a 1ª ou a 4ª. */
const demoAbrir = (i: number) => `7f1c2a10-0000-4000-8000-00000000000${i < 8 ? i + 1 : i % 2 === 0 ? 1 : 4}`;
/** Presença marcada na revisão (id da vistoria fictícia) → a linha da fila que abre essa vistoria. */
const demoLinhaDe = (abrirId: string) => { for (let i = 0; i < 8; i++) if (demoAbrir(i) === abrirId) return demoId(i + 1); return abrirId; };
const demoBase = Date.now();

type NovaDemo = Record<string, { modo: 'lote' | 'agora'; em: number; total: number }>;
/** Itens fictícios por vistoria pendente (para a prévia e o progresso da demonstração). */
const demoItens = (i: number) => 28 + ((i * 11) % 30);
function demoLinhas(): LinhaC[] {
  const concl = demoLer<Record<string, string | null>>('rv_demo_concluidas', {});
  const nova = demoLer<NovaDemo>('rv_demo_nova', {});
  return PLANO.map(([etapa0, horas, aDecidir, achados, refazer, , concluida], i) => {
    const id = demoId(i + 1);
    const chegada = new Date(demoBase - horas * H).toISOString();
    const [imobId, imob] = IMOBS[i % IMOBS.length]!;
    const tipo = i % 3 === 1 ? 'SAIDA' : i % 7 === 4 ? 'REVISTORIA' : 'ENTRADA';
    const ok = id in concl ? concl[id] : concluida && etapa0 !== 'liberada' ? new Date(demoBase - 0.6 * H).toISOString() : null;
    let etapa = etapa0;
    if (etapa0 === 'liberar' && !ok) etapa = 'correcao';
    if ((etapa0 === 'correcao' || etapa0 === 'pendente') && ok && achados === 0 && refazer === 0) etapa = 'liberar';
    const liberada = etapa === 'liberada';
    const liberadaEm = liberada ? new Date(demoBase - Math.max(0.5, 30 - horas) * H).toISOString() : null;
    const ia = etapa === 'chegando' || etapa === 'pendente' ? 0 : 6 + ((i * 7) % 18);
    const fotos = 80 + ((i * 37) % 160);
    const quem = PESSOAS[i % PESSOAS.length]!;
    return {
      vistoria_id: id, codigo_rv: `RV-${String(1200 + i).padStart(5, '0')}`, tipo, endereco: RUAS[i % RUAS.length]!, cidade: CIDADES[i % CIDADES.length]!,
      imob_id: imobId, imobiliaria: imob, vistoriador: VIST[i % VIST.length]!, vistoriador_email: `${VIST[i % VIST.length]!.split(' ')[0]!.toLowerCase()}@exemplo.com`,
      data: new Date(demoBase - (horas + 2) * H).toISOString(), etapa,
      etapa_desde: new Date(demoBase - Math.max(0.2, horas / 3) * H).toISOString(),
      chegada, horas: liberada && liberadaEm ? (+new Date(liberadaEm) - +new Date(chegada)) / H : horas,
      prazo_em: new Date(+new Date(chegada) + 24 * H).toISOString(),
      total_fotos: fotos, fotos_confirmadas: etapa === 'chegando' ? Math.round(fotos * (0.4 + i * 0.2)) : fotos,
      correcoes: { ia, a_decidir: etapa === 'liberar' || liberada ? 0 : aDecidir, aceitas: Math.max(0, ia - aDecidir - (i % 3)), desfeitas: i % 3, manuais: i % 4, sugeridas: 0 },
      achados_abertos: etapa === 'liberar' || liberada ? 0 : achados, itens_apontados: etapa === 'liberar' || liberada ? 0 : achados, refazer_pendentes: refazer, reenvio_pendente: 0,
      ia_em: ia ? new Date(+new Date(chegada) + 0.3 * H).toISOString() : null, ia_rodando: etapa === 'pendente' && i === 5 ? 1 : 0, ia_na_fila: etapa === 'pendente' && i === 3 ? 1 : 0,
      correcao_ok_em: etapa === 'liberar' || liberada ? ok ?? new Date(demoBase - 0.6 * H).toISOString() : null,
      correcao_ok_por: etapa === 'liberar' || liberada ? quem.nome : null,
      revisor: liberada ? quem.nome : null, liberada_em: liberadaEm,
      ultima: etapa === 'chegando' || etapa === 'pendente' ? null
        : { em: new Date(demoBase - ((i * 13) % 50 + 5) * 60000).toISOString(), quem: liberada ? quem.nome : etapa === 'ajustes' ? quem.nome : quem.nome,
            o_que: liberada ? 'liberou' : etapa === 'ajustes' ? 'pediu refazer' : etapa === 'liberar' ? 'concluiu a correção' : 'decidiu' },
      abrir_id: demoAbrir(i),
    };
  }).map((l, i) => {
    const n = nova[l.vistoria_id];
    if (!n || (l.etapa !== 'pendente' && l.etapa !== 'correcao')) return l;
    // "agora": ~3 itens por segundo; "lote": fica na fila (na demonstração, 40 s) e depois corre igual
    const comeca = n.modo === 'agora' ? n.em : n.em + 40000;
    const feitos = Math.max(0, Math.min(n.total, Math.floor((Date.now() - comeca) / 330)));
    if (feitos >= n.total) {
      return { ...l, etapa: 'correcao' as EtapaC, ia_em: new Date(comeca + n.total * 330).toISOString(), ia_urgente: false, ia_progresso: null, ia_na_fila: 0, ia_rodando: 0,
        correcoes: { ...l.correcoes, ia: Math.round(n.total * 0.4), a_decidir: Math.round(n.total * 0.25) }, achados_abertos: 1 + (i % 3),
        ultima: { em: new Date(comeca + n.total * 330).toISOString(), quem: 'NOVA', o_que: 'corrigiu' } };
    }
    return { ...l, ia_urgente: n.modo === 'agora', ia_na_fila: n.modo === 'lote' && feitos === 0 ? n.total : 0, ia_rodando: feitos > 0 ? 1 : 0,
      ia_progresso: { total: n.total, faltam: n.total - feitos } };
  });
}
async function demoNova(ids: string[], modo: ModoNova): Promise<ResultadoNova> {
  await new Promise((r) => setTimeout(r, 300));
  const ls = demoLinhas();
  const nova = demoLer<NovaDemo>('rv_demo_nova', {});
  const linhas: LinhaNova[] = ids.map((id) => {
    const i = ls.findIndex((x) => x.vistoria_id === id);
    const l = ls[i];
    const base = { vistoria_id: id, itens: 0, na_fila: 0, custo_agora: 0, custo_lote: 0, urgente: !!l?.ia_urgente };
    if (!l) return { ...base, motivo: 'Vistoria não encontrada.' };
    if (l.etapa === 'liberada') return { ...base, motivo: 'Já liberada.' };
    if (l.etapa === 'chegando') return { ...base, motivo: 'Fotos ainda chegando do app.' };
    if (l.ia_progresso) return { ...base, motivo: 'A NOVA já está corrigindo agora.' };
    if (l.ia_em) return { ...base, motivo: 'A NOVA já corrigiu tudo.' };
    const itens = demoItens(i);
    return { ...base, itens, motivo: null, custo_agora: Math.min(1.5, itens * 0.08), custo_lote: Math.min(1.5, itens * 0.04) };
  });
  if (modo !== 'previa') {
    for (const x of linhas) if (!x.motivo) nova[x.vistoria_id] = { modo, em: Date.now(), total: x.itens };
    demoGravar('rv_demo_nova', nova);
    for (const id of ids) avisarAbas(id, 'nova');
  }
  const ok_ = linhas.filter((x) => !x.motivo);
  return {
    modo, vistorias: ok_.length, itens: ok_.reduce((s, x) => s + x.itens, 0), linhas, custo_item: 0.08,
    custo_agora: +ok_.reduce((s, x) => s + x.custo_agora, 0).toFixed(2), custo_lote: +ok_.reduce((s, x) => s + x.custo_lote, 0).toFixed(2), politica: 'economico',
  };
}
type PresencaDemo = Record<string, { vistoria_id: string; email: string; nome: string; desde: string; visto: number }>;
function demoPresencaAtiva(): PresencaC[] {
  const fixas: PresencaC[] = PLANO.map((p, i): PresencaC | null => (p[5] >= 0 ? {
    vistoria_id: demoId(i + 1), email: PESSOAS[p[5]]!.email, nome: PESSOAS[p[5]]!.nome, desde: new Date(demoBase - (8 + i * 3) * 60000).toISOString(),
  } : null)).filter((x): x is PresencaC => !!x);
  const minhas = Object.values(demoLer<PresencaDemo>('rv_demo_presenca', {})).filter((x) => Date.now() - x.visto < 90000);
  return [...fixas, ...minhas.map(({ visto: _v, ...x }) => ({ ...x, vistoria_id: demoLinhaDe(x.vistoria_id) }))];
}
async function demoPainel(desde: string): Promise<PainelC> {
  await new Promise((r) => setTimeout(r, 250));
  const lim = +new Date(`${desde}T00:00:00`);
  return {
    gerado_em: new Date().toISOString(), prazo_h: 24, aviso_pct: 75, liberadas_desde: new Date(lim).toISOString(),
    linhas: demoLinhas().filter((l) => l.etapa !== 'liberada' || +new Date(l.liberada_em!) >= lim - 2 * H),
    presenca: demoPresencaAtiva(), eu: 'gestor@exemplo.com',
  };
}
function demoPresenca(vistoriaId: string, aba: string, sair: boolean): PresencaVistoria {
  const p = demoLer<PresencaDemo>('rv_demo_presenca', {});
  const k = `${vistoriaId}|${aba}`;
  if (sair) delete p[k];
  else p[k] = { vistoria_id: vistoriaId, email: 'gestor@exemplo.com', nome: 'Você', desde: p[k]?.desde ?? new Date().toISOString(), visto: Date.now() };
  demoGravar('rv_demo_presenca', p);
  const nova = !sair && Date.now() - +new Date(p[k]!.desde) < 2000;
  if (sair || nova) avisarAbas(vistoriaId, 'rv_correcao_presenca');
  const concl = demoLer<Record<string, string | null>>('rv_demo_concluidas', {});
  return {
    presentes: demoPresencaAtiva().filter((x) => x.vistoria_id === demoLinhaDe(vistoriaId)).map((x) => ({ ...x, eu: x.email === 'gestor@exemplo.com' })),
    correcao_ok_em: concl[demoLinhaDe(vistoriaId)] ?? null, correcao_ok_por: concl[demoLinhaDe(vistoriaId)] ? 'Você' : null,
  };
}
function demoConcluir(vistoriaId: string, okC: boolean) {
  const c = demoLer<Record<string, string | null>>('rv_demo_concluidas', {});
  c[demoLinhaDe(vistoriaId)] = okC ? new Date().toISOString() : null;
  demoGravar('rv_demo_concluidas', c);
}
async function demoHistorico(vistoriaId: string): Promise<PassoC[]> {
  await new Promise((r) => setTimeout(r, 200));
  const l = demoLinhas().find((x) => x.vistoria_id === vistoriaId);
  if (!l) return [];
  const t = (h: number) => new Date(+new Date(l.chegada) + h * H).toISOString();
  const passos: PassoC[] = [
    { de: new Date(+new Date(l.chegada) - 2.2 * H).toISOString(), ate: new Date(+new Date(l.chegada) - 2.2 * H).toISOString(), tipo: 'app', quem: l.vistoriador, titulo: 'Vistoria aberta no app', n: 1 },
    { de: l.chegada, ate: l.chegada, tipo: 'fotos', quem: l.vistoriador, titulo: 'Fotos recebidas do app', detalhe: `${l.total_fotos} fotos e vídeos`, n: l.total_fotos },
  ];
  if (l.etapa === 'chegando' || l.etapa === 'pendente') return passos.slice(0, l.etapa === 'chegando' ? 1 : 2);
  passos.push({ de: t(0.2), ate: t(0.3), tipo: 'nova', quem: 'NOVA', titulo: 'NOVA revisou', n: 34 });
  passos.push({
    de: t(0.3), ate: t(0.3), tipo: 'nova_corrigiu', quem: 'NOVA', titulo: 'NOVA corrigiu', n: l.correcoes.ia, itens: [
      { ambiente: 'Sala', item: 'Piso', antes: 'Porcelanato em bom estado na cor cinza, rodapé no mesmo padrão.', depois: 'Porcelanato em bom estado na cor cinza; rodapé no mesmo padrão do piso.', situacao: 'aceita', tipo: 'escrita' },
      { ambiente: 'Cozinha', item: 'Torneira', antes: 'Foi colocado uma torneira com filtro pelo inquilino.', depois: 'Foi colocada uma torneira com filtro pelo inquilino.', situacao: 'aceita', tipo: 'escrita' },
      { ambiente: 'Banheiro', item: 'Iluminação', antes: 'plafon de plástico com lâmpada led funcionando.', depois: 'Plafon de plástico com uma lâmpada de LED funcionando.', situacao: l.correcoes.desfeitas ? 'desfeita' : 'aceita', tipo: 'escrita' },
      { ambiente: 'Quarto 1', item: 'Porta', antes: 'Madeira em bom estado, fechadura completa com chave.', depois: 'De madeira em bom estado; maçaneta e fechadura completas, com chave; batente no mesmo padrão da porta.', situacao: 'aplicada', tipo: 'escrita' },
    ],
  });
  const quem = l.correcao_ok_por ?? l.ultima?.quem ?? 'Ana Ribeiro';
  passos.push({ de: t(Math.max(0.5, l.horas * 0.55)), ate: t(Math.max(0.5, l.horas * 0.55)), tipo: 'abriu', quem, titulo: 'Abriu para corrigir', detalhe: 'ficou 34 min', n: 1 });
  passos.push({ de: t(Math.max(0.6, l.horas * 0.57)), ate: t(Math.max(0.6, l.horas * 0.6)), tipo: 'aceitou', quem, titulo: 'Aceitou correções da NOVA', n: l.correcoes.aceitas });
  if (l.correcoes.desfeitas) passos.push({ de: t(l.horas * 0.6), ate: t(l.horas * 0.6), tipo: 'desfez', quem, titulo: 'Desfez correções da NOVA', n: l.correcoes.desfeitas,
    itens: [{ ambiente: 'Banheiro', item: 'Iluminação', antes: 'plafon de plástico com lâmpada led funcionando.', depois: 'Plafon de plástico com uma lâmpada de LED funcionando.', situacao: 'desfeita' }] });
  if (l.correcoes.manuais) passos.push({ de: t(l.horas * 0.62), ate: t(l.horas * 0.64), tipo: 'corrigiu', quem, titulo: 'Corrigiu', n: l.correcoes.manuais,
    itens: [{ ambiente: 'Área de serviço', item: 'Tanque', antes: 'Tanque de louça em bom estado.', depois: 'Tanque de louça branca em bom estado, com torneira funcionando.', situacao: 'aplicada' }] });
  if (l.etapa === 'ajustes') passos.push({ de: t(l.horas * 0.66), ate: t(l.horas * 0.66), tipo: 'refazer', quem, titulo: 'Pediu ao vistoriador para refazer', detalhe: 'Fotos do box estão escuras; refazer com flash.', n: 1 });
  if (l.correcao_ok_em) passos.push({ de: l.correcao_ok_em, ate: l.correcao_ok_em, tipo: 'dados', quem, titulo: 'Concluiu a correção', n: 1 });
  if (l.liberada_em) {
    passos.push({ de: l.liberada_em, ate: l.liberada_em, tipo: 'liberou', quem: l.revisor, titulo: 'Liberou o laudo', n: 1 });
    passos.push({ de: new Date(+new Date(l.liberada_em) + 60000).toISOString(), ate: new Date(+new Date(l.liberada_em) + 60000).toISOString(), tipo: 'pdf', quem: 'Sistema', titulo: 'Gerou o laudo em PDF', detalhe: 'versão 1', n: 1 });
  }
  return passos.sort((a, b) => a.de.localeCompare(b.de));
}
