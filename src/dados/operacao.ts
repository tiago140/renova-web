// Operação: controle do dia de campo (mapa, linha do tempo, tempos e ranking).
// Fica fora de api.ts/real.ts/demo.ts de propósito: é um módulo só de leitura, com a sua própria
// versão de demonstração (Sorocaba e região, dados fictícios). Contrato: painel/BACKEND.md › "Operação".
import { DEMO, SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';
import { hojeIso, somarDias } from '../util';
import { demoExtra } from './operacaoDemo';

export type StatusOp = 'agendada' | 'em_andamento' | 'concluida' | 'atrasada' | 'sem_registro';

export interface OpVistoriador {
  email: string | null;
  nome: string;
  agendadas: number;
  concluidas: number;
  em_andamento: number;
  atrasadas: number;
  sem_registro: number;
  tempo_medio_min: number | null;
  atraso_medio_min: number | null;
  com_local: number;
  fora: number;
  pct_fora: number | null;
  nota: number | null;
  frustradas: number;
}

export interface OpResumo {
  de: string;
  ate: string;
  regiao: string | null;
  gerado_em: string;
  agendadas: number;
  em_andamento: number;
  concluidas: number;
  atrasadas: number;
  sem_registro: number;
  sem_vistoriador: number;
  frustradas: number;
  em_revisao: number;
  liberadas: number;
  tempo_medio_min: number | null;
  agendamento_liberacao_h: number | null;
  hoje: { dia: string; agendadas: number; em_andamento: number; concluidas: number; atrasadas: number };
  por_tipo: { tipo: string; qtd: number; tempo_medio_min: number | null }[];
  por_vistoriador: OpVistoriador[];
}

export interface OpParada {
  ordem: number;
  agenda_id: string | null;
  vistoria_id: string | null;
  codigo_rv: string | null;
  tipo: string;
  inicio: string | null; // texto da agenda ("2026-10-26T09:00", "Manhã", "Tarde")
  previsto: string | null;
  empresa: string | null;
  endereco: string | null;
  bairro: string | null;
  cidade: string | null;
  lat: number | null;
  lng: number | null;
  status: StatusOp;
  inicio_real: string | null;
  fim_real: string | null;
  chegada_em: string | null;
  saida_em: string | null;
  duracao_min: number | null;
  dist_m: number | null;
  fora: boolean;
  situacao: string | null;
}

export interface OpPosicao {
  lat: number;
  lng: number;
  acc: number | null;
  em: string;
  bateria: number | null;
  tipo: string; // chegada | saida | posicao
  status: string | null;
}

export interface OpMapaVist {
  email: string | null;
  nome: string;
  paradas: OpParada[];
  ultima: OpPosicao | null;
  rastro: [number, number, string][];
}

export interface OpMapa {
  dia: string;
  gerado_em: string;
  vistoriadores: OpMapaVist[];
}

export interface OpTempo {
  agenda_id: string | null;
  vistoria_id: string | null;
  codigo_rv: string | null;
  tipo: string;
  dia: string;
  vistoriador: string | null;
  vistoriador_email: string | null;
  empresa: string | null;
  endereco: string | null;
  regiao: string | null;
  agendada: string | null;
  inicio: string | null;
  fim: string | null;
  duracao_min: number | null;
  atraso_min: number | null;
  distancia_m: number | null;
  fora: boolean;
  m2: number | null;
  ambientes: number | null;
  fotos: number | null;
  status: StatusOp;
  situacao: string | null;
  liberada_em: string | null;
}

// ---------- GPS ao vivo ----------
export interface OpPosAgora {
  email: string;
  nome: string;
  lat: number;
  lng: number;
  acc: number | null;
  bateria: number | null;
  velocidade: number | null;
  em: string;
  fonte: 'app' | 'campo';
  tipo: string;
  agenda_id: string | null;
  idade_min: number;
}
export interface OpPontoTrilha { lat: number; lng: number; em: string; acc: number | null; fonte: string; tipo: string; bateria: number | null }

// ---------- ranking de qualidade ----------
export interface OpNotas { qualidade: number | null; pontualidade: number | null; velocidade: number | null; volume: number | null }
export interface OpRankVist {
  email: string;
  nome: string;
  vistorias: number;
  poucos_dados: boolean;
  score: number | null;
  notas: OpNotas;
  qualidade: {
    achados_alta: number; achados_media: number; achados_baixa: number; achados_por_vistoria: number | null;
    correcoes_escrita: number; correcoes_fato: number; correcoes_por_vistoria: number | null;
    refazer: number; refazer_por_vistoria: number | null; copiloto_ignorados: number; copiloto_por_vistoria: number | null;
    contestacoes_procedentes: number; pct_liberada_nova: number | null; fotos_por_item: number | null; pct_itens_sem_foto: number | null;
  };
  tempo: {
    duracao_media_min: number | null; por_tipo: Record<string, number>; min_por_10m2: number | null; min_por_ambiente: number | null;
    min_por_item: number | null; pct_pontual: number | null; atrasos: number; atraso_medio_min: number | null;
    conclusao_envio_min: number | null; pct_fora: number | null;
  };
  volume: { concluidas: number; frustradas: number };
  semanas: { semana: string; score: number | null }[];
}
export interface OpRanking {
  de: string; ate: string; pesos: Record<'qualidade' | 'pontualidade' | 'velocidade' | 'volume', number>; min_vistorias: number;
  vistoriadores: OpRankVist[];
}
export interface OpRankDetalhe {
  email: string; nome: string | null; de: string; ate: string;
  semanas: { semana: string; metricas: Omit<OpRankVist, 'semanas'> | null }[];
  piores: { ambiente: string; item: string; total: number; achados_graves: number; achados: number; correcoes: number; refazer: number }[];
  piores_ambientes: { ambiente: string; total: number }[];
  recentes: { vistoria_id: string; codigo_rv: string | null; dia: string; tipo: string; endereco: string | null; duracao_min: number | null;
    fora: boolean; dist_m: number | null; situacao: string | null; achados: number; correcoes: number; refazer: number }[];
}

// ---------- quadro, alertas, imobiliárias, metas, resumo ----------
export type EtapaQuadro = 'agendada' | 'no_app' | 'enviando' | 'em_revisao' | 'refazer' | 'contestacao' | 'liberada' | 'encerrada';
export interface OpCartao {
  etapa: EtapaQuadro; agenda_id: string | null; vistoria_id: string | null; codigo_rv: string | null; tipo: string; dia: string;
  previsto: string | null; endereco: string | null; bairro: string | null; vistoriador: string | null; imobiliaria: string | null;
  desde: string | null; horas: number | null; fotos: number | null; fotos_confirmadas: number | null; alerta: boolean;
}
export interface OpQuadro { gerado_em: string; limites: { revisao_h: number; enviando_h: number }; cartoes: OpCartao[] }
export interface OpAlerta {
  chave: string; tipo: string; gravidade: 'alta' | 'media' | 'baixa'; titulo: string; texto: string; link: string; em: string | null;
  visto: boolean; visto_em: string | null;
}
export interface OpRankImob {
  imob_id: string; nome: string; cidade: string | null; regiao: string | null; agendadas: number; vistorias_app: number; faturadas: number;
  frustradas: number; pct_frustradas: number | null; agendamento_liberacao_h: number | null; liberadas: number;
  pct_contestadas: number | null; pct_procedentes: number | null; pct_saidas_reparo: number | null;
}
export interface OpMeta {
  email: string; nome: string; meta_vistorias: number; meta_score: number; personalizada: boolean; feitas: number; agendadas: number; score: number | null;
}
export interface OpMetas { semana: string; padrao: { vistorias: number; score_min: number }; vistoriadores: OpMeta[] }
export interface OpResumoDiario {
  dia: string; assunto: string; texto: string;
  numeros: { agendadas: number; concluidas: number; em_andamento: number; sem_registro: number; fora: number; tempo_medio_min: number | null; atraso_medio_min: number | null };
  atrasos: { vistoriador: string; previsto: string; inicio: string; atraso_min: number; endereco: string }[];
  alertas: Record<string, number>;
  melhores: { nome: string; score: number; vistorias: number }[];
  atencao: { nome: string; score: number; vistorias: number }[];
}

// ---------- coordenadas automáticas (Edge Function geocodificar; painel/OPERACAO.md › 6) ----------
export interface OpGeoPendentes {
  agenda: number; // agendamentos (7 dias para trás em diante) sem coordenada e ainda não tentados
  agenda_sem_achar: number; // já tentados e o mapa não achou o endereço
  imoveis: number; // rv_imoveis sem lat
  ocupado: boolean; // uma execução (automática ou do botão) está rodando agora
  ultima_em: string | null;
}
export interface OpGeoResultado {
  ok: boolean;
  ocupado?: boolean;
  agenda?: { achados: number; corrigidos: number; do_imovel: number; falhas: number };
  imoveis?: { achados: number; falhas: number };
  parou_por_tempo?: boolean;
  restam?: { agenda: number; imoveis: number };
  erro?: string;
}

export interface DadosOperacao {
  resumo(de: string, ate: string, regiao: string | null): Promise<OpResumo>;
  mapa(dia: string): Promise<OpMapa>;
  tempos(de: string, ate: string, regiao: string | null): Promise<OpTempo[]>;
  regioes(): Promise<string[]>;
  imobiliarias(): Promise<{ id: string; nome: string }[]>;
  posicoesAgora(): Promise<OpPosAgora[]>;
  trilha(email: string, dia: string): Promise<OpPontoTrilha[]>;
  ranking(de: string, ate: string, f: { tipo?: string | null; regiao?: string | null; imobId?: string | null }): Promise<OpRanking>;
  rankingDetalhe(email: string, de: string, ate: string): Promise<OpRankDetalhe>;
  quadro(): Promise<OpQuadro>;
  alertas(): Promise<OpAlerta[]>;
  alertaVisto(chave: string, visto: boolean): Promise<void>;
  rankingImobiliarias(de: string, ate: string, regiao: string | null): Promise<OpRankImob[]>;
  metas(semana?: string | null): Promise<OpMetas>;
  salvarMeta(email: string | null, vistorias: number | null, scoreMin: number | null): Promise<void>;
  resumoDiario(dia: string): Promise<OpResumoDiario>;
  enviarResumo(dia: string): Promise<number>;
}

// ---------------------------------------------------------------------------
// Real (Supabase)
// ---------------------------------------------------------------------------
async function rpc<T>(nome: string, args: Record<string, unknown>, oQue: string): Promise<T> {
  const { sb } = await import('./supabase');
  const { data, error } = await sb().rpc(nome, args);
  if (error) {
    console.error(oQue, error);
    if (error.code === '42501') throw new Error('Só a equipe Renova vê a Operação.');
    if (error.code === 'PGRST202' || /does not exist|could not find/i.test(error.message)) {
      throw new Error('A Operação ainda não foi instalada no banco (rv_operacao_*).');
    }
    throw new Error(/[ãçéêíóú]/i.test(error.message) ? error.message : `Não foi possível ${oQue}. ${error.message}`);
  }
  return data as T;
}

const real: DadosOperacao = {
  resumo: (de, ate, regiao) => rpc<OpResumo>('rv_operacao_resumo', { p_de: de, p_ate: ate, p_regiao: regiao }, 'ler o resumo da operação'),
  mapa: (dia) => rpc<OpMapa>('rv_operacao_mapa', { p_dia: dia }, 'ler o mapa do dia'),
  tempos: async (de, ate, regiao) =>
    ((await rpc<OpTempo[] | null>('rv_operacao_tempos', { p_de: de, p_ate: ate, p_regiao: regiao }, 'ler os tempos')) ?? []).map((t) => ({
      ...t,
      m2: t.m2 == null ? null : Number(t.m2),
    })),
  regioes: async () => ((await rpc<{ regiao: string }[] | null>('rv_regioes', {}, 'ler as regiões')) ?? []).map((r) => r.regiao),
  imobiliarias: async () => ((await rpc<{ id: string; nome: string }[] | null>('rv_imobiliarias', {}, 'ler as imobiliárias')) ?? []),
  posicoesAgora: async () => (await rpc<OpPosAgora[] | null>('rv_posicoes_agora', {}, 'ler o GPS agora')) ?? [],
  trilha: async (email, dia) => (await rpc<{ pontos: OpPontoTrilha[] }>('rv_trilha', { p_email: email, p_dia: dia }, 'ler o caminho do dia')).pontos ?? [],
  ranking: (de, ate, f) => rpc<OpRanking>('rv_ranking_vistoriadores', { p_de: de, p_ate: ate, p_tipo: f.tipo || null, p_regiao: f.regiao || null, p_imob_id: f.imobId || null }, 'ler o ranking'),
  rankingDetalhe: (email, de, ate) => rpc<OpRankDetalhe>('rv_ranking_vistoriador_detalhe', { p_email: email, p_de: de, p_ate: ate }, 'ler o detalhe do vistoriador'),
  quadro: () => rpc<OpQuadro>('rv_operacao_quadro', {}, 'ler o quadro de etapas'),
  alertas: async () => (await rpc<OpAlerta[] | null>('rv_alertas', {}, 'ler os alertas')) ?? [],
  alertaVisto: async (chave, visto) => { await rpc('rv_alerta_visto', { p_chave: chave, p_visto: visto }, 'marcar o alerta'); },
  rankingImobiliarias: async (de, ate, regiao) =>
    (await rpc<{ imobiliarias: OpRankImob[] }>('rv_ranking_imobiliarias', { p_de: de, p_ate: ate, p_regiao: regiao }, 'ler o ranking das imobiliárias')).imobiliarias ?? [],
  metas: (semana) => rpc<OpMetas>('rv_metas_semana', { p_semana: semana ?? null }, 'ler as metas'),
  salvarMeta: async (email, vistorias, scoreMin) => {
    await rpc('rv_salvar_meta', { p_email: email ?? 'padrao', p_vistorias: vistorias, p_score_min: scoreMin }, 'salvar a meta');
  },
  resumoDiario: (dia) => rpc<OpResumoDiario>('rv_resumo_diario', { p_dia: dia }, 'montar o resumo do dia'),
  enviarResumo: async (dia) => (await rpc<{ enfileirados: number }>('rv_enviar_resumo_diario', { p_dia: dia }, 'enviar o resumo')).enfileirados,
};

// ---------------------------------------------------------------------------
// Demonstração: Sorocaba e região, 4 vistoriadores fictícios
// ---------------------------------------------------------------------------
export function rng(semente: string) {
  let h = 1779033703 ^ semente.length;
  for (const c of semente) {
    h = Math.imul(h ^ c.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const EQUIPE = [
  { email: 'ana.souza@exemplo.com', nome: 'Ana Souza' },
  { email: 'bruno.martins@exemplo.com', nome: 'Bruno Martins' },
  { email: 'carla.nunes@exemplo.com', nome: 'Carla Nunes' },
  { email: 'diego.ramos@exemplo.com', nome: 'Diego Ramos' },
];
// [rua, bairro, cidade, lat, lng] — endereços fictícios em bairros reais de Sorocaba/Votorantim
export const LUGARES: [string, string, string, number, number][][] = [
  [
    ['Rua das Acácias, 214 - Ap 32', 'Campolim', 'Sorocaba', -23.5304, -47.4697],
    ['Av. Antônio Carlos Comitre, 980', 'Parque Campolim', 'Sorocaba', -23.5379, -47.4750],
    ['Rua dos Ipês, 88', 'Jardim Santa Rosália', 'Sorocaba', -23.5162, -47.4734],
    ['Rua Ilhéus, 45 - Casa 2', 'Jardim Europa', 'Sorocaba', -23.5098, -47.4785],
    ['Rua das Palmeiras, 300', 'Wanel Ville', 'Sorocaba', -23.5155, -47.4993],
  ],
  [
    ['Rua XV de Novembro, 1020', 'Centro', 'Sorocaba', -23.5015, -47.4580],
    ['Rua da Penha, 410 - Ap 11', 'Vila Haro', 'Sorocaba', -23.4860, -47.4560],
    ['Av. São Paulo, 2210', 'Além Ponte', 'Sorocaba', -23.4983, -47.4381],
    ['Rua Cajuru, 77', 'Cajuru', 'Sorocaba', -23.4830, -47.4430],
    ['Rua Hortências, 15', 'Vila Hortência', 'Sorocaba', -23.4911, -47.4370],
  ],
  [
    ['Av. Itavuvu, 3400 - Bloco B', 'Jardim Simus', 'Sorocaba', -23.4755, -47.4688],
    ['Rua Paulistano, 52', 'Jardim Paulistano', 'Sorocaba', -23.4930, -47.4700],
    ['Rua Vergueiro, 600', 'Jardim Vergueiro', 'Sorocaba', -23.4920, -47.4830],
    ['Rua do Éden, 120', 'Éden', 'Sorocaba', -23.4157, -47.4166],
  ],
  [
    ['Rua Trujillo, 33', 'Vila Trujillo', 'Sorocaba', -23.5080, -47.4430],
    ['Rua Mangal, 908 - Ap 74', 'Mangal', 'Sorocaba', -23.5115, -47.4470],
    ['Rua das Laranjeiras, 41', 'Parque das Laranjeiras', 'Sorocaba', -23.5225, -47.4300],
    ['Av. 31 de Março, 1500', 'Centro', 'Votorantim', -23.5466, -47.4378],
  ],
];
export const IMOBS = ['Imobiliária Exemplo', 'Lar Ideal Imóveis', 'Casa Nova Negócios', 'Sorocaba Prime Imóveis'];
const HORAS = ['09:00', '10:30', '12:00', '13:00', '14:30', '16:00'];
const TIPOS = ['ENTRADA', 'SAIDA', 'ENTRADA', 'REVISTORIA', 'SAIDA', 'CONSTATACAO', 'ENTRADA'];
/** Minutos desde 00:00 em Brasília (a demonstração de "hoje" acompanha o relógio). */
function agoraMin() {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  return Number(p.find((x) => x.type === 'hour')?.value ?? 0) * 60 + Number(p.find((x) => x.type === 'minute')?.value ?? 0);
}

const iso = (dia: string, hm: string, mais = 0) => {
  const [h, m] = hm.split(':').map(Number);
  const t = new Date(`${dia}T00:00:00-03:00`).getTime() + ((h * 60 + m + mais) * 60_000);
  return new Date(t).toISOString();
};

export function mapaDemo(dia: string): OpMapa {
  const hoje = hojeIso();
  const domingo = new Date(`${dia}T12:00:00-03:00`).getUTCDay() === 0;
  const vistoriadores: OpMapaVist[] = EQUIPE.map((v, vi) => {
    const r = rng(`${dia}|${v.email}`);
    const lugares = domingo ? [] : LUGARES[vi];
    let relogio = 0; // minutos já "gastos" no dia (a vistoria anterior empurra a próxima)
    const paradas: OpParada[] = lugares.map((l, i) => {
      const hora = HORAS[Math.min(i + (vi % 2), HORAS.length - 1)];
      const tipo = TIPOS[(i + vi * 2 + Number(dia.slice(-2))) % TIPOS.length];
      const [hh, mm] = hora.split(':').map(Number);
      const slot = hh * 60 + mm;
      const atraso = Math.round((r() - 0.35) * 40) + Math.max(0, relogio - slot);
      const dur = Math.round(35 + r() * 55 + (tipo === 'SAIDA' ? 20 : 0));
      // hoje: o que já passou está concluído, o que está acontecendo está em andamento (uma parada da Carla fica atrasada)
      const agora = agoraMin();
      const status: StatusOp = dia < hoje ? (r() < 0.05 ? 'sem_registro' : 'concluida') : dia > hoje ? 'agendada'
        : vi === 2 && i === 1 && slot + 30 < agora ? 'atrasada'
        : slot + atraso + dur <= agora ? 'concluida' : slot + atraso <= agora ? 'em_andamento' : 'agendada';
      const comeca = status === 'concluida' || status === 'em_andamento';
      const ini = comeca ? iso(dia, hora, atraso) : null;
      const fim = status === 'concluida' ? iso(dia, hora, atraso + dur) : null;
      if (comeca) relogio = slot + atraso + dur + 15;
      const fora = status === 'concluida' && r() < 0.12;
      const dist = comeca ? (fora ? Math.round(450 + r() * 900) : Math.round(8 + r() * 120)) : null;
      const codigo = `REVIST-2026-${String(400 + vi * 37 + i * 7 + Number(dia.slice(-2)) * 3).padStart(5, '0')}`;
      return {
        ordem: i + 1, agenda_id: `demo-${dia}-${vi}-${i}`, vistoria_id: comeca ? `demo-v-${dia}-${vi}-${i}` : null, codigo_rv: codigo, tipo,
        inicio: `${dia}T${hora}`, previsto: iso(dia, hora), empresa: IMOBS[(vi + i) % IMOBS.length], endereco: l[0], bairro: l[1], cidade: l[2],
        lat: l[3], lng: l[4], status, inicio_real: ini, fim_real: fim, chegada_em: ini, saida_em: fim,
        duracao_min: status === 'concluida' ? dur : null, dist_m: dist, fora,
        situacao: status === 'concluida' ? (dia < hoje && r() < 0.8 ? 'liberada' : 'em_revisao') : null,
      };
    });
    // última posição: perto da vistoria em andamento, ou da última concluída
    const ativa = [...paradas].reverse().find((p) => p.status === 'em_andamento' || p.status === 'concluida');
    const ultima: OpPosicao | null = ativa && ativa.lat != null && ativa.lng != null
      ? {
          lat: ativa.lat + (r() - 0.5) * 0.0015, lng: ativa.lng + (r() - 0.5) * 0.0015, acc: Math.round(6 + r() * 20),
          em: ativa.status === 'em_andamento' ? new Date(+new Date(ativa.inicio_real!) + 18 * 60_000).toISOString() : ativa.fim_real!,
          bateria: Math.round(35 + r() * 60), tipo: ativa.status === 'em_andamento' ? 'posicao' : 'saida', status: 'ok',
        }
      : null;
    const rastro: [number, number, string][] = paradas
      .filter((p) => p.chegada_em && p.lat != null && p.lng != null)
      .flatMap((p) => [[p.lat!, p.lng!, p.chegada_em!] as [number, number, string], ...(p.saida_em ? [[p.lat!, p.lng!, p.saida_em] as [number, number, string]] : [])]);
    if (ultima) rastro.push([ultima.lat, ultima.lng, ultima.em]);
    return { email: v.email, nome: v.nome, paradas, ultima, rastro };
  });
  return { dia, gerado_em: new Date().toISOString(), vistoriadores };
}

export function temposDemo(de: string, ate: string): OpTempo[] {
  const linhas: OpTempo[] = [];
  for (let d = ate; d >= de; d = somarDias(d, -1)) {
    const r = rng(`tempos|${d}`);
    for (const v of mapaDemo(d).vistoriadores) {
      for (const p of v.paradas) {
        linhas.push({
          agenda_id: p.agenda_id, vistoria_id: p.vistoria_id, codigo_rv: p.codigo_rv, tipo: p.tipo, dia: d, vistoriador: v.nome,
          vistoriador_email: v.email, empresa: p.empresa, endereco: `${p.endereco} · ${p.bairro}`, regiao: 'SOROCABA',
          agendada: p.previsto, inicio: p.inicio_real, fim: p.fim_real, duracao_min: p.duracao_min,
          atraso_min: p.inicio_real && p.previsto ? Math.round((+new Date(p.inicio_real) - +new Date(p.previsto)) / 60000) : null,
          distancia_m: p.dist_m, fora: p.fora, m2: Math.round(45 + r() * 160), ambientes: p.vistoria_id ? Math.round(5 + r() * 9) : null,
          fotos: p.vistoria_id ? Math.round(60 + r() * 220) : null, status: p.status, situacao: p.situacao,
          liberada_em: p.situacao === 'liberada' && p.fim_real ? new Date(+new Date(p.fim_real) + (3 + r() * 20) * 3600_000).toISOString() : null,
        });
      }
    }
  }
  return linhas;
}

const media = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};

/** Mesmas contas de rv_operacao_resumo, feitas sobre as linhas de tempos (serve à demonstração). */
export function resumoDeTempos(ts: OpTempo[], de: string, ate: string, hoje: OpTempo[]): OpResumo {
  const conc = ts.filter((t) => t.status === 'concluida');
  const tipos = [...new Set(ts.map((t) => t.tipo))];
  const vs = [...new Set(ts.map((t) => t.vistoriador_email ?? ''))];
  return {
    de, ate, regiao: null, gerado_em: new Date().toISOString(),
    agendadas: ts.filter((t) => t.agenda_id).length,
    em_andamento: ts.filter((t) => t.status === 'em_andamento').length,
    concluidas: conc.length,
    atrasadas: ts.filter((t) => t.status === 'atrasada').length,
    sem_registro: ts.filter((t) => t.status === 'sem_registro').length,
    sem_vistoriador: ts.filter((t) => !t.vistoriador_email).length,
    frustradas: Math.round(conc.length * 0.03),
    em_revisao: ts.filter((t) => t.situacao === 'em_revisao').length,
    liberadas: ts.filter((t) => t.liberada_em && t.liberada_em.slice(0, 10) >= de && t.liberada_em.slice(0, 10) <= ate).length,
    tempo_medio_min: media(conc.map((t) => t.duracao_min)),
    agendamento_liberacao_h: (() => {
      const h = ts.filter((t) => t.liberada_em && t.agendada).map((t) => (+new Date(t.liberada_em!) - +new Date(t.agendada!)) / 3600_000);
      return h.length ? Math.round((h.reduce((a, b) => a + b, 0) / h.length) * 10) / 10 : null;
    })(),
    hoje: {
      dia: hojeIso(), agendadas: hoje.length, em_andamento: hoje.filter((t) => t.status === 'em_andamento').length,
      concluidas: hoje.filter((t) => t.status === 'concluida').length, atrasadas: hoje.filter((t) => t.status === 'atrasada').length,
    },
    por_tipo: tipos.map((tipo) => {
      const x = conc.filter((t) => t.tipo === tipo);
      return { tipo, qtd: x.length, tempo_medio_min: media(x.map((t) => t.duracao_min)) };
    }).sort((a, b) => b.qtd - a.qtd),
    por_vistoriador: vs.map((email) => {
      const x = ts.filter((t) => (t.vistoriador_email ?? '') === email);
      const c = x.filter((t) => t.status === 'concluida');
      const comLocal = c.filter((t) => t.distancia_m != null || t.fora).length;
      const fora = c.filter((t) => t.fora).length;
      const r = rng(`nota|${email}`);
      return {
        email: email || null, nome: x[0]?.vistoriador ?? 'Sem vistoriador', agendadas: x.length, concluidas: c.length,
        em_andamento: x.filter((t) => t.status === 'em_andamento').length, atrasadas: x.filter((t) => t.status === 'atrasada').length,
        sem_registro: x.filter((t) => t.status === 'sem_registro').length,
        tempo_medio_min: media(c.map((t) => t.duracao_min)), atraso_medio_min: media(x.map((t) => t.atraso_min)),
        com_local: comLocal, fora, pct_fora: comLocal ? Math.round((100 * fora) / comLocal) : null,
        nota: Math.round((3.8 + r() * 1.2) * 10) / 10, frustradas: Math.round(r() * 2),
      };
    }).sort((a, b) => b.concluidas - a.concluidas),
  };
}

const espera = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const demo: DadosOperacao = {
  async resumo(de, ate) {
    await espera();
    const h = hojeIso();
    return resumoDeTempos(temposDemo(de, ate), de, ate, temposDemo(h, h));
  },
  async mapa(dia) {
    await espera();
    return mapaDemo(dia);
  },
  async tempos(de, ate) {
    await espera();
    return temposDemo(de, ate);
  },
  async regioes() {
    return ['SOROCABA', 'PIRACICABA', 'CERQUILHO E TIETÊ'];
  },
  ...demoExtra,
};

export const operacao: DadosOperacao = DEMO ? demo : real;

// Coordenadas automáticas: fora de DadosOperacao (a demonstração não precisa; o botão some sem pendências).
export const operacaoGeo = DEMO
  ? {
      geoPendentes: async (): Promise<OpGeoPendentes> => ({ agenda: 0, agenda_sem_achar: 0, imoveis: 0, ocupado: false, ultima_em: null }),
      geocodificar: async (): Promise<OpGeoResultado> => ({ ok: true, restam: { agenda: 0, imoveis: 0 } }),
    }
  : {
      geoPendentes: (): Promise<OpGeoPendentes> => rpc<OpGeoPendentes>('rv_geo_pendentes', {}, 'contar os endereços sem coordenada'),
      geocodificar: async (): Promise<OpGeoResultado> => {
        const { sb } = await import('./supabase');
        const { data } = await sb().auth.getSession();
        const jwt = data.session?.access_token;
        if (!jwt) throw new Error('Sessão expirada. Entre de novo.');
        const r = await fetch(`${SUPABASE_URL}/functions/v1/geocodificar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` },
          body: '{}',
        });
        let j: OpGeoResultado | null = null;
        try {
          j = (await r.json()) as OpGeoResultado;
        } catch {
          /* sem corpo */
        }
        if (!r.ok || !j?.ok) throw new Error(j?.erro ? `Não foi possível localizar os endereços. ${j.erro}` : `Não foi possível localizar os endereços (erro ${r.status}).`);
        return j;
      },
    };
