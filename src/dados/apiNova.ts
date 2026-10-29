// API da Nova (chaves de API para integrações externas) — docs/API_NOVA.md.
// Tudo por RPC (backend/supabase/sql/painel_rv.sql, seção 16), só para gestor:
//   - listarChaves(): rv_listar_chaves_api (sem o hash; ativas primeiro, com usos de hoje e de 30 dias);
//   - criarChave(): rv_criar_chave_api — a chave em claro volta UMA vez (o banco guarda só o SHA-256);
//   - revogarChave(): rv_revogar_chave_api (não apaga: o histórico de uso continua);
//   - usoApi(dias): rv_uso_api — só metadados (rota, status, tempo, tokens), nunca o conteúdo.
// No modo demonstração tudo fica na memória da aba.
import { DEMO, SUPABASE_URL } from '../config';

export const URL_BASE_API = `${SUPABASE_URL || 'https://xzpgufkdhtsyfiljvosi.supabase.co'}/functions/v1/nova-api/v1`;

export type Escopo = 'descrever' | 'corrigir' | 'comparar' | 'ler-laudo' | 'conhecimento';
export const ESCOPOS: { id: Escopo; rotulo: string; ajuda: string }[] = [
  { id: 'corrigir', rotulo: 'Corrigir texto', ajuda: 'Revisa o texto do vistoriador no padrão Renova' },
  { id: 'descrever', rotulo: 'Descrever item', ajuda: 'Escreve a descrição a partir das fotos e campos' },
  { id: 'comparar', rotulo: 'Comparar saída × entrada', ajuda: 'Classifica cada divergência (Lei 8.245/91)' },
  { id: 'ler-laudo', rotulo: 'Ler laudo', ajuda: 'Transcreve um laudo em PDF ou texto para JSON' },
  { id: 'conhecimento', rotulo: 'Conhecimento', ajuda: 'Termos, fichas e regras do padrão Renova (sem IA)' },
];
export const ROTULO_ESCOPO: Record<string, string> = Object.fromEntries(ESCOPOS.map((e) => [e.id, e.rotulo]));
export const ROTULO_ROTA: Record<string, string> = { ...ROTULO_ESCOPO, saude: 'Saúde' };
export const LIMITE_PADRAO = 500;

export interface ChaveApi {
  id: string;
  nome: string;
  prefixo: string;
  criada_por: string | null;
  criada_em: string;
  revogada_em: string | null;
  ativa: boolean;
  limite_dia: number;
  escopos: Escopo[];
  ultimo_uso: string | null;
  usos_hoje: number;
  usos_30d: number;
}

/** Resposta da criação: a única vez em que a chave inteira aparece. */
export interface ChaveCriada {
  id: string;
  nome: string;
  prefixo: string;
  chave: string;
  limite_dia: number;
  escopos: Escopo[];
  criada_em: string;
  criada_por: string | null;
}

export interface UsoDia {
  dia: string;
  chamadas: number;
  erros: number;
  ms_medio: number | null;
  tokens_entrada: number;
  tokens_saida: number;
}
export interface UsoApi {
  dias: number;
  desde: string;
  por_dia: UsoDia[];
  por_chave: { chave_id: string; nome: string; prefixo: string; ativa: boolean; chamadas: number; erros: number; tokens_entrada: number; tokens_saida: number; ultimo: string }[];
  por_rota: { rota: string; chamadas: number; erros: number; ms_medio: number | null; tokens_entrada: number; tokens_saida: number }[];
}

// ---------------------------------------------------------------- Supabase

async function rpc<T>(nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const { sb } = await import('./supabase');
  const r = await sb().rpc(nome, args);
  if (r.error) throw new Error(r.error.message || 'Falha ao falar com o servidor.');
  return r.data as T;
}

export async function listarChaves(): Promise<ChaveApi[]> {
  if (DEMO) return structuredClone(demo().chaves);
  return (await rpc<ChaveApi[]>('rv_listar_chaves_api')) ?? [];
}

export async function criarChave(nome: string, limiteDia: number, escopos: Escopo[]): Promise<ChaveCriada> {
  const n = nome.trim();
  if (!n || n.length > 80) throw new Error('Dê um nome à chave (até 80 caracteres), ex.: "Integração CRM".');
  if (!Number.isInteger(limiteDia) || limiteDia < 1 || limiteDia > 100000) throw new Error('O limite por dia deve ficar entre 1 e 100.000 chamadas.');
  if (!escopos.length) throw new Error('Escolha pelo menos uma permissão.');
  if (DEMO) return criarDemo(n, limiteDia, escopos);
  return rpc<ChaveCriada>('rv_criar_chave_api', { p_nome: n, p_limite_dia: limiteDia, p_escopos: escopos });
}

export async function revogarChave(id: string): Promise<void> {
  if (DEMO) {
    const c = demo().chaves.find((k) => k.id === id);
    if (c && !c.revogada_em) {
      c.revogada_em = new Date().toISOString();
      c.ativa = false;
    }
    return;
  }
  await rpc('rv_revogar_chave_api', { p_id: id });
}

export async function usoApi(dias = 30): Promise<UsoApi> {
  if (DEMO) return structuredClone(demo().uso);
  return rpc<UsoApi>('rv_uso_api', { p_dias: dias });
}

// ---------------------------------------------------------------- demonstração

interface Demo {
  chaves: ChaveApi[];
  uso: UsoApi;
}
let estadoDemo: Demo | null = null;

function aleatorio(n: number): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return [...b].map((x) => abc[x % 64]).join('');
}

function demo(): Demo {
  if (estadoDemo) return estadoDemo;
  const hoje = new Date();
  const dia = (i: number) => {
    const d = new Date(hoje.getTime() - i * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const por_dia: UsoDia[] = [];
  for (let i = 29; i >= 0; i--) {
    const fimDeSemana = [0, 6].includes(new Date(hoje.getTime() - i * 86400000).getDay());
    const chamadas = fimDeSemana ? Math.round(3 + ((i * 7) % 5)) : Math.round(18 + ((i * 13) % 23));
    por_dia.push({ dia: dia(i), chamadas, erros: i % 9 === 0 ? 1 : 0, ms_medio: 9000 + ((i * 577) % 6000), tokens_entrada: chamadas * 11800, tokens_saida: chamadas * 1300 });
  }
  const total = por_dia.reduce((s, d) => s + d.chamadas, 0);
  const iso = (dias: number) => new Date(hoje.getTime() - dias * 86400000).toISOString();
  const chaves: ChaveApi[] = [
    { id: 'demo-1', nome: 'Sistema da imobiliária (CRM)', prefixo: 'nova_Q7c', criada_por: 'gestor@renovavistoria.com.br', criada_em: iso(40), revogada_em: null, ativa: true, limite_dia: 500, escopos: ['corrigir', 'descrever', 'comparar', 'conhecimento'], ultimo_uso: iso(0.02), usos_hoje: por_dia[29].chamadas, usos_30d: total - 12 },
    { id: 'demo-2', nome: 'Teste do desenvolvedor', prefixo: 'nova_x2P', criada_por: 'gestor@renovavistoria.com.br', criada_em: iso(12), revogada_em: null, ativa: true, limite_dia: 50, escopos: ['corrigir', 'conhecimento'], ultimo_uso: iso(3), usos_hoje: 0, usos_30d: 12 },
    { id: 'demo-3', nome: 'Integração antiga', prefixo: 'nova_mm9', criada_por: 'gestor@renovavistoria.com.br', criada_em: iso(90), revogada_em: iso(35), ativa: false, limite_dia: 200, escopos: ['ler-laudo'], ultimo_uso: iso(36), usos_hoje: 0, usos_30d: 0 },
  ];
  const rotas = [['corrigir', 0.55], ['descrever', 0.25], ['comparar', 0.12], ['conhecimento', 0.08]] as const;
  estadoDemo = {
    chaves,
    uso: {
      dias: 30,
      desde: por_dia[0].dia,
      por_dia,
      por_chave: [
        { chave_id: 'demo-1', nome: chaves[0].nome, prefixo: chaves[0].prefixo, ativa: true, chamadas: total - 12, erros: 3, tokens_entrada: (total - 12) * 11800, tokens_saida: (total - 12) * 1300, ultimo: chaves[0].ultimo_uso! },
        { chave_id: 'demo-2', nome: chaves[1].nome, prefixo: chaves[1].prefixo, ativa: true, chamadas: 12, erros: 1, tokens_entrada: 12 * 9000, tokens_saida: 12 * 900, ultimo: chaves[1].ultimo_uso! },
      ],
      por_rota: rotas.map(([rota, f]) => {
        const chamadas = Math.round(total * f);
        const ia = rota !== 'conhecimento';
        return { rota, chamadas, erros: rota === 'corrigir' ? 3 : rota === 'comparar' ? 1 : 0, ms_medio: ia ? (rota === 'comparar' ? 21000 : rota === 'descrever' ? 9000 : 15000) : 300, tokens_entrada: ia ? chamadas * 12000 : 0, tokens_saida: ia ? chamadas * 1300 : 0 };
      }),
    },
  };
  return estadoDemo;
}

function criarDemo(nome: string, limite: number, escopos: Escopo[]): ChaveCriada {
  const chave = `nova_${aleatorio(40)}`;
  const c: ChaveApi = {
    id: `demo-${Date.now()}`, nome, prefixo: chave.slice(0, 8), criada_por: 'demonstracao@renovavistoria.com.br',
    criada_em: new Date().toISOString(), revogada_em: null, ativa: true, limite_dia: limite, escopos: [...escopos].sort() as Escopo[],
    ultimo_uso: null, usos_hoje: 0, usos_30d: 0,
  };
  demo().chaves.unshift(c);
  return { id: c.id, nome, prefixo: c.prefixo, chave, limite_dia: limite, escopos: c.escopos, criada_em: c.criada_em, criada_por: c.criada_por };
}
