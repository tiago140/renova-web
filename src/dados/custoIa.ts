// Custo da IA (Ajustes → Custo da IA; só gestor) — documentação: painel/CUSTO_IA.md.
// Tudo por RPC (backend/supabase/sql/ia_custos.sql):
//   - custoIaPainel(dias): rv_ia_custo_painel — mês e hoje × orçamento, por origem/modelo/rota, média por vistoria,
//     top 10 vistorias, taxa de acerto do cache, série diária, cache de fotos e a configuração vigente;
//   - salvarConfigIa(p): rv_ia_salvar_config — modo, modelos por rota, orçamento, câmbio e "liberar por N horas";
//     devolve a política vigente (rv_ia_politica).
// Só metadados: rv_ia_custos guarda rota, modelo, tokens, tempo e custo — nunca o texto nem a foto.
// No modo demonstração tudo fica na memória da aba.
import { DEMO } from '../config';

export type ModoIa = 'economico' | 'completo';
export type ModoEfetivo = ModoIa | 'minimo';
export type Origem = 'app' | 'painel' | 'api';
export type RotaIa = 'corrigir' | 'descrever' | 'comparar' | 'comparar_texto' | 'ler_laudo' | 'painel_texto' | 'painel_foto' | 'painel_critico' | 'painel_geral' | 'intel';
export type Modelo = 'claude-haiku-5-5' | 'claude-sonnet-5-5' | 'claude-opus-5-5';

export const MODELOS: { id: Modelo; rotulo: string; ajuda: string }[] = [
  { id: 'claude-haiku-5-5', rotulo: 'Haiku', ajuda: 'o mais barato (texto e checagem rápida de foto)' },
  { id: 'claude-sonnet-5-5', rotulo: 'Sonnet', ajuda: 'equilíbrio (fotos, comparação, leitura de laudo)' },
  { id: 'claude-opus-5-5', rotulo: 'Opus', ajuda: 'o mais caro (só no modo completo)' },
];
export const ROTULO_MODELO: Record<string, string> = Object.fromEntries(MODELOS.map((m) => [m.id, m.rotulo]));
export const nomeModelo = (m: string) => ROTULO_MODELO[m] ?? m;

export const ROTAS: { id: RotaIa; origem: Origem; rotulo: string; ajuda: string }[] = [
  { id: 'corrigir', origem: 'app', rotulo: 'Corrigir texto', ajuda: 'correção automática ao sair de cada item (muito volume)' },
  { id: 'descrever', origem: 'app', rotulo: 'Descrever item', ajuda: 'escreve a descrição a partir de 4 fotos a ~768 px (botão ✨)' },
  { id: 'comparar_texto', origem: 'app', rotulo: 'Comparar só pelos textos', ajuda: 'copiloto da saída, 1ª passada sem fotos (itens sem alteração)' },
  { id: 'comparar', origem: 'app', rotulo: 'Comparar com fotos', ajuda: 'copiloto da saída: 2+2 fotos a ~768 px; crítico 4+4 a 1024 px' },
  { id: 'ler_laudo', origem: 'app', rotulo: 'Ler laudo (PDF)', ajuda: 'transcreve a entrada de outra empresa' },
  { id: 'painel_texto', origem: 'painel', rotulo: 'Revisão: texto', ajuda: 'nível 1 do funil, 100% dos itens' },
  { id: 'painel_foto', origem: 'painel', rotulo: 'Revisão: foto', ajuda: 'nível 2, ~512 px por foto' },
  { id: 'painel_critico', origem: 'painel', rotulo: 'Revisão: item crítico', ajuda: 'nível 3, ~1024 px, estrutura/umidade/medidor/chaves' },
  { id: 'painel_geral', origem: 'painel', rotulo: 'Revisão geral', ajuda: 'uma passada no laudo inteiro' },
  { id: 'intel', origem: 'painel', rotulo: 'Inteligência de dados', ajuda: 'lê cada vistoria liberada e marca os problemas (só texto)' },
];
export const ROTULO_ROTA: Record<string, string> = Object.fromEntries(ROTAS.map((r) => [r.id, r.rotulo]));
export const ROTULO_ORIGEM: Record<string, string> = { app: 'App do vistoriador', painel: 'Revisão no painel', api: 'API da Nova' };

export interface Orcamento {
  mensal_brl: number | null;
  diario_brl: number | null;
  alerta_pct: number;
  mes_brl: number;
  dia_brl: number;
  pct_mes: number | null;
  pct_dia: number | null;
  inicio_mes: string;
  inicio_dia: string;
  estourou: 'mensal' | 'reserva' | 'diario' | null;
  /** Cota de hoje = o que sobra do mês ÷ dias que faltam (28/11/2026). */
  cota_dia_brl?: number | null;
  dias_restantes?: number;
  reserva_pct?: number;
  forcado: boolean;
  forcar_ate: string | null;
  forcado_por: string | null;
}

export interface Politica {
  modo: ModoIa;
  modo_efetivo: ModoEfetivo;
  bloqueado?: boolean;
  automatico_pausado?: boolean;
  motivo: string | null;
  modelos: Partial<Record<RotaIa, Modelo>>;
  limiares: { nitidez_min: number; brilho_min: number; brilho_max: number };
  orcamento: Orcamento;
  /** rv_ajustes.ia_lote (ausente em servidor antigo). */
  lote?: { ativo: boolean; dias: number; espera_fotos_min: number };
}

export interface PrecoModelo {
  entrada: number;
  saida: number;
  cache_leitura: number;
  cache_escrita: number;
}

export interface CustoPainel {
  politica: Politica;
  modelos_config: Record<ModoIa, Partial<Record<RotaIa, Modelo>>>;
  precos: { usd_brl: number; fonte: string; lote_desconto: number; modelos: Record<string, PrecoModelo> };
  dias: number;
  mes: { brl: number; usd: number; chamadas: number };
  por_origem: { origem: Origem; brl: number; chamadas: number }[];
  por_modelo: { modelo: string; brl: number; chamadas: number; tokens_entrada: number; tokens_saida: number }[];
  por_rota: { origem: Origem; rota: string; nivel: number | null; brl: number; chamadas: number; brl_medio: number }[];
  por_dia: { dia: string; brl: number; chamadas: number }[];
  por_vistoria: { vistorias: number; brl_medio: number };
  top_vistorias: { vistoria_id: string; brl: number; chamadas: number; ultimo: string; tipo: string | null; endereco: string | null; codigo_rv: string | null }[];
  cache: { leitura: number; escrita: number; sem_cache: number; taxa_acerto: number | null };
  fotos_cache: { vereditos: number; reaproveitados: number };
  /** Cache da comparação do app (Revisão da Nova ao concluir a saída). */
  comparar_cache?: { respostas: number; reaproveitadas: number };
  /** Revisão em lote do painel (Message Batches, 50% de desconto). */
  lote?: { chamadas: number; brl: number; economia_brl: number; fila: number; enviado: number; erros_6h: number };
}

/** O que o gestor pode salvar (tudo opcional; só o que vier é alterado). */
export interface ConfigIa {
  modo?: ModoIa;
  modelos?: Partial<Record<ModoIa, Partial<Record<RotaIa, Modelo>>>>;
  mensal_brl?: number;
  diario_brl?: number;
  alerta_pct?: number;
  /** Libera o modo normal por N horas mesmo com o orçamento estourado; 0 tira a liberação. */
  forcar_horas?: number;
  usd_brl?: number;
  /** Liga/desliga a revisão em lote do painel (rv_ajustes.ia_lote.ativo). */
  lote_ativo?: boolean;
}

// ---------------------------------------------------------------- Supabase

async function rpc<T>(nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const { sb } = await import('./supabase');
  const r = await sb().rpc(nome, args);
  if (r.error) throw new Error(r.error.message || 'Falha ao falar com o servidor.');
  return r.data as T;
}

export async function custoIaPainel(dias = 30): Promise<CustoPainel> {
  if (DEMO) return structuredClone(demo(dias));
  return rpc<CustoPainel>('rv_ia_custo_painel', { p_dias: dias });
}

/** "Por que gastou" (28/11/2026): o gasto do mês por origem/rota/modelo, dias e vistorias que mais pesaram. */
export interface PorQue {
  desde: string;
  total_brl: number;
  vistorias: number;
  brl_por_vistoria: number | null;
  causas: { origem: string; rota: string; modelo: string; chamadas: number; brl: number; pct: number | null }[];
  dias: { dia: string; chamadas: number; brl: number }[];
  vistorias_top: { vistoria_id: string; chamadas: number; brl: number }[];
}

export async function porQueGastou(): Promise<PorQue | null> {
  if (DEMO) return null;
  return rpc<PorQue>('rv_ia_por_que', {});
}

export async function salvarConfigIa(p: ConfigIa): Promise<Politica> {
  if (DEMO) return salvarDemo(p);
  return rpc<Politica>('rv_ia_salvar_config', { p });
}

// ---------------------------------------------------------------- utilidades de exibição

export const reais = (v: number | null | undefined, casas = 2) =>
  v == null ? '—' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
export const inteiro = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('pt-BR'));
export const milhares = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1000 ? `${Math.round(n / 1000).toLocaleString('pt-BR')} mil` : String(n));

// ---------------------------------------------------------------- demonstração

let estadoDemo: CustoPainel | null = null;

function demo(dias: number): CustoPainel {
  if (estadoDemo && estadoDemo.dias === dias) return estadoDemo;
  const hoje = new Date();
  const diaIso = (i: number) => {
    const d = new Date(hoje.getTime() - i * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const por_dia: CustoPainel['por_dia'] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const fds = [0, 6].includes(new Date(hoje.getTime() - i * 86400000).getDay());
    const vistorias = fds ? 1 : 4 + ((i * 7) % 4);
    const brl = Math.round(vistorias * (2.9 + ((i * 13) % 10) / 10) * 100) / 100;
    por_dia.push({ dia: diaIso(i), brl, chamadas: vistorias * 68 });
  }
  const diaDoMes = hoje.getDate();
  const doMes = por_dia.slice(-diaDoMes);
  const mesBrl = Math.round(doMes.reduce((s, d) => s + d.brl, 0) * 100) / 100;
  const mesChamadas = doMes.reduce((s, d) => s + d.chamadas, 0);
  const hojeBrl = por_dia[por_dia.length - 1].brl;
  const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const iniDia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const economico: Partial<Record<RotaIa, Modelo>> = {
    corrigir: 'claude-haiku-5-5', descrever: 'claude-haiku-5-5', comparar: 'claude-sonnet-5-5', comparar_texto: 'claude-haiku-5-5',
    ler_laudo: 'claude-sonnet-5-5', painel_texto: 'claude-haiku-5-5', painel_foto: 'claude-haiku-5-5', painel_critico: 'claude-sonnet-5-5',
    painel_geral: 'claude-haiku-5-5',
  };
  const completo: Partial<Record<RotaIa, Modelo>> = {
    corrigir: 'claude-sonnet-5-5', descrever: 'claude-opus-5-5', comparar: 'claude-opus-5-5', comparar_texto: 'claude-sonnet-5-5',
    ler_laudo: 'claude-opus-5-5', painel_texto: 'claude-sonnet-5-5', painel_foto: 'claude-haiku-5-5', painel_critico: 'claude-opus-5-5',
    painel_geral: 'claude-sonnet-5-5',
  };
  const f = (x: number) => Math.round(mesBrl * x * 100) / 100;
  const vistorias = Math.max(1, Math.round(mesChamadas / 68));
  const top: CustoPainel['top_vistorias'] = [
    ['RV-2611', 'Rua das Acácias, 120 — Jardim Europa', 'saida', 7.9], ['RV-2598', 'Av. Brasil, 1500, ap. 72', 'entrada', 6.4],
    ['RV-2603', 'Rua Tiradentes, 48', 'saida', 5.8], ['RV-2590', 'Al. Santos, 900, casa 3', 'entrada', 5.1],
    ['RV-2577', 'Rua do Comércio, 77, sala 4', 'constatacao', 4.6], ['RV-2581', 'Rua Ipê Amarelo, 15', 'entrada', 4.2],
    ['RV-2566', 'Rua das Flores, 300, ap. 11', 'revistoria', 3.7], ['RV-2572', 'Rua Marechal, 219', 'saida', 3.3],
    ['RV-2559', 'Av. Paulista, 2000, cj. 51', 'entrada', 3.0], ['RV-2550', 'Rua Bela Vista, 9', 'entrada', 2.8],
  ].map(([codigo_rv, endereco, tipo, brl], i) => ({
    vistoria_id: `00000000-0000-4000-8000-00000000${String(i + 1).padStart(4, '0')}`, brl: brl as number, chamadas: 60 + i * 5,
    ultimo: new Date(hoje.getTime() - (i + 1) * 36e5 * 7).toISOString(), tipo: tipo as string, endereco: endereco as string, codigo_rv: codigo_rv as string,
  }));
  estadoDemo = {
    politica: {
      modo: 'economico', modo_efetivo: 'economico', motivo: null, modelos: economico,
      limiares: { nitidez_min: 12, brilho_min: 35, brilho_max: 240 },
      orcamento: {
        mensal_brl: 500, diario_brl: 40, alerta_pct: 80, mes_brl: mesBrl, dia_brl: hojeBrl,
        pct_mes: Math.round(mesBrl / 5 * 10) / 10, pct_dia: Math.round(hojeBrl / 40 * 1000) / 10,
        inicio_mes: ini.toISOString(), inicio_dia: iniDia.toISOString(), estourou: null, forcado: false, forcar_ate: null, forcado_por: null,
      },
      lote: { ativo: true, dias: 14, espera_fotos_min: 30 },
    },
    modelos_config: { economico, completo },
    precos: {
      usd_brl: 5.6, fonte: 'Referência da API Claude (preços de 2026-10-06), prompts até 100K tokens', lote_desconto: 0.5,
      modelos: {
        'claude-haiku-5-5': { entrada: 0.1, saida: 0.5, cache_leitura: 0.01, cache_escrita: 0.125 },
        'claude-sonnet-5-5': { entrada: 2, saida: 10, cache_leitura: 0.2, cache_escrita: 2.5 },
        'claude-opus-5-5': { entrada: 4, saida: 20, cache_leitura: 0.2, cache_escrita: 5 },
      },
    },
    dias,
    mes: { brl: mesBrl, usd: Math.round(mesBrl / 5.6 * 10000) / 10000, chamadas: mesChamadas },
    por_origem: [
      { origem: 'app', brl: f(0.62), chamadas: Math.round(mesChamadas * 0.78) },
      { origem: 'painel', brl: f(0.33), chamadas: Math.round(mesChamadas * 0.2) },
      { origem: 'api', brl: f(0.05), chamadas: Math.round(mesChamadas * 0.02) },
    ],
    por_modelo: [
      { modelo: 'claude-sonnet-5-5', brl: f(0.71), chamadas: Math.round(mesChamadas * 0.2), tokens_entrada: mesChamadas * 9000, tokens_saida: mesChamadas * 500 },
      { modelo: 'claude-haiku-5-5', brl: f(0.29), chamadas: Math.round(mesChamadas * 0.8), tokens_entrada: mesChamadas * 30000, tokens_saida: mesChamadas * 1400 },
    ],
    por_rota: [
      { origem: 'app', rota: 'descrever', nivel: null, brl: f(0.34), chamadas: vistorias * 12, brl_medio: 0.21 },
      { origem: 'app', rota: 'corrigir', nivel: null, brl: f(0.2), chamadas: vistorias * 60, brl_medio: 0.025 },
      { origem: 'painel', rota: 'painel_critico', nivel: 3, brl: f(0.14), chamadas: vistorias * 6, brl_medio: 0.17 },
      { origem: 'painel', rota: 'painel_texto', nivel: 1, brl: f(0.11), chamadas: vistorias * 60, brl_medio: 0.014 },
      { origem: 'app', rota: 'comparar', nivel: null, brl: f(0.08), chamadas: vistorias * 4, brl_medio: 0.15 },
      { origem: 'painel', rota: 'painel_foto', nivel: 2, brl: f(0.06), chamadas: vistorias * 90, brl_medio: 0.005 },
      { origem: 'api', rota: 'corrigir', nivel: null, brl: f(0.05), chamadas: vistorias * 3, brl_medio: 0.025 },
      { origem: 'painel', rota: 'painel_geral', nivel: 1, brl: f(0.02), chamadas: vistorias, brl_medio: 0.15 },
    ],
    por_dia,
    por_vistoria: { vistorias, brl_medio: Math.round(mesBrl / vistorias * 100) / 100 },
    top_vistorias: top,
    cache: { leitura: mesChamadas * 7600, escrita: mesChamadas * 380, sem_cache: mesChamadas * 1900, taxa_acerto: 95.2 },
    fotos_cache: { vereditos: vistorias * 95, reaproveitados: vistorias * 31 },
    comparar_cache: { respostas: vistorias * 18, reaproveitadas: vistorias * 6 },
    lote: { chamadas: vistorias * 70, brl: f(0.28), economia_brl: f(0.28), fila: 0, enviado: 12, erros_6h: 0 },
  };
  return estadoDemo;
}

function salvarDemo(p: ConfigIa): Politica {
  const d = demo(estadoDemo?.dias ?? 30);
  if (p.modo) {
    d.politica.modo = p.modo;
    d.politica.modelos = d.modelos_config[p.modo];
  }
  if (p.modelos) {
    for (const [modo, rotas] of Object.entries(p.modelos) as [ModoIa, Partial<Record<RotaIa, Modelo>>][]) {
      d.modelos_config[modo] = { ...d.modelos_config[modo], ...rotas };
    }
    d.politica.modelos = d.modelos_config[d.politica.modo];
  }
  const o = d.politica.orcamento;
  if (p.mensal_brl != null) o.mensal_brl = p.mensal_brl || null;
  if (p.diario_brl != null) o.diario_brl = p.diario_brl || null;
  if (p.alerta_pct != null) o.alerta_pct = p.alerta_pct;
  if (p.usd_brl != null) d.precos.usd_brl = p.usd_brl;
  if (p.lote_ativo != null) d.politica.lote = { ...(d.politica.lote ?? { dias: 14, espera_fotos_min: 30 }), ativo: p.lote_ativo };
  if (p.forcar_horas != null) {
    o.forcado = p.forcar_horas > 0;
    o.forcar_ate = p.forcar_horas > 0 ? new Date(Date.now() + p.forcar_horas * 36e5).toISOString() : null;
    o.forcado_por = p.forcar_horas > 0 ? 'demonstracao@renovavistoria.com.br' : null;
  }
  o.pct_mes = o.mensal_brl ? Math.round(o.mes_brl / o.mensal_brl * 1000) / 10 : null;
  o.pct_dia = o.diario_brl ? Math.round(o.dia_brl / o.diario_brl * 1000) / 10 : null;
  o.estourou = o.mensal_brl && o.mes_brl >= o.mensal_brl ? 'mensal' : o.diario_brl && o.dia_brl >= o.diario_brl ? 'diario' : null;
  d.politica.modo_efetivo = o.estourou && !o.forcado ? 'minimo' : d.politica.modo;
  d.politica.motivo = d.politica.modo_efetivo === 'minimo'
    ? `Orçamento ${o.estourou === 'mensal' ? 'do mês' : 'do dia'} da IA atingido: só regras e correção de texto (Haiku), sem IA nas fotos, até o próximo período.`
    : null;
  return structuredClone(d.politica);
}
