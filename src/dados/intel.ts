// Inteligência de dados (Tiago, 27/11/2026): onde estão os problemas dos imóveis — por cidade, região, bairro,
// imobiliária, prédio e endereço — com a linha do tempo, entrada × saída, mapa e as fichas. Tudo por RPC
// (backend/supabase/sql/inteligencia_dados.sql); a leitura das vistorias é da função intel-dados (NOVA, só texto).
// Só para quem está em rv_ajustes 'intel_dados' (Tiago, Luiz e Junno), com o código do celular.
// No modo demonstração, dados fictícios gerados aqui (mesmo formato).
import { DEMO } from '../config';
import { sb } from './supabase';

export interface Categoria { codigo: string; nome: string; cor: string; ativa?: boolean }
export interface PorCategoria { codigo: string; nome: string; cor: string; vistorias: number; itens: number; danificados: number; vistorias_ant: number }
export interface Camada { chave: string; nome: string; vistorias: number; com_problema: number; itens: number; top: { categoria: string; n: number }[]; cidade: string | null; lat: number | null; lng: number | null }
export type Dim = 'cidade' | 'regiao' | 'bairro' | 'imob' | 'predio' | 'endereco';
export interface Ponto { lat: number; lng: number; vistoria_id: string; codigo: string | null; endereco: string | null; categoria: string; n: number; danificado: boolean }
export interface IntelPainel {
  periodo: { de: string; ate: string; anterior_de: string; anterior_ate: string };
  categorias: Categoria[];
  resumo: {
    vistorias: number; com_problema: number; itens_problema: number; danificados: number;
    vistorias_ant: number; com_problema_ant: number; ultima_leitura: string | null; pendentes: number; sugestoes: number;
  };
  por_categoria: PorCategoria[];
  serie: { mes: string; vistorias: number; com_problema: number; itens?: number; danificados?: number; cats: Record<string, number> }[];
  camadas: Partial<Record<Dim, Camada[]>>;
  entrada_saida: { codigo: string; nome: string; cor: string; entrada: number; saida: number }[];
  base_tipos: { ENTRADA: number; SAIDA: number };
  pontos: Ponto[];
  opcoes: { cidades: string[]; regioes: string[]; bairros: string[]; imobs: { id: string; nome: string }[] };
}
export interface FiltrosIntel {
  cidade?: string; regiao?: string; bairro?: string; imob?: string; predio?: string; endereco?: string;
  categoria?: string; tipo?: string; gravidade?: string;
}
export interface Ficha {
  tipo: string; chave: string; nome: string | null;
  resumo: { categoria: string; n: number; danificados: number }[];
  vistorias: {
    vistoria_id: string; codigo: string | null; tipo: string; data: string; endereco: string | null; complemento: string | null;
    imob: string | null; itens: number;
    problemas: { ambiente: string; item: string; categoria: string; gravidade: 'atencao' | 'danificado'; trecho: string }[];
  }[];
}
export interface Visao { id: number; nome: string; filtros: FiltrosIntel & { de?: string; ate?: string; periodo?: string }; dono: string; minha: boolean }
export interface Sugestao { id: number; nome: string; exemplos: string[]; vezes: number }

export const ROTULO_DIM: Record<Dim, string> = {
  cidade: 'Cidade', regiao: 'Região', bairro: 'Bairro', imob: 'Imobiliária', predio: 'Prédio', endereco: 'Endereço',
};
/** Abaixo disso o número ainda é frágil: a tela marca "poucos dados". */
export const POUCOS = 5;

const limpo = (f: FiltrosIntel) => Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && v !== ''));

export async function intelPainel(de: string | null, ate: string | null, f: FiltrosIntel): Promise<IntelPainel> {
  if (DEMO) return demoPainel(de, ate, f);
  const { data, error } = await sb().rpc('rv_intel_painel', { p_de: de, p_ate: ate, p_filtros: limpo(f) });
  if (error) throw new Error(error.message);
  return data as IntelPainel;
}
export async function intelFicha(tipo: string, chave: string): Promise<Ficha> {
  if (DEMO) return demoFicha(tipo, chave);
  const { data, error } = await sb().rpc('rv_intel_ficha', { p_tipo: tipo, p_chave: chave });
  if (error) throw new Error(error.message);
  return data as Ficha;
}
let visoesDemo: Visao[] = [{ id: 1, nome: 'Piracicaba · infiltração', filtros: { cidade: 'Piracicaba', categoria: 'infiltracao' }, dono: 'demo', minha: true }];
export async function intelVisoes(): Promise<Visao[]> {
  if (DEMO) return visoesDemo;
  const { data, error } = await sb().rpc('rv_intel_visoes_listar');
  if (error) throw new Error(error.message);
  return (data ?? []) as Visao[];
}
export async function intelSalvarVisao(nome: string, filtros: Visao['filtros']): Promise<void> {
  if (DEMO) { visoesDemo = [...visoesDemo, { id: Date.now(), nome, filtros, dono: 'demo', minha: true }]; return; }
  const { error } = await sb().rpc('rv_intel_visao_salvar', { p_nome: nome, p_filtros: filtros });
  if (error) throw new Error(error.message);
}
export async function intelApagarVisao(id: number): Promise<void> {
  if (DEMO) { visoesDemo = visoesDemo.filter((v) => v.id !== id); return; }
  const { error } = await sb().rpc('rv_intel_visao_apagar', { p_id: id });
  if (error) throw new Error(error.message);
}
let sugestoesDemo: Sugestao[] = [{ id: 1, nome: 'Telhado e calhas', exemplos: ['calha com pontos de ferrugem e vazamento', 'telhas quebradas sobre a garagem'], vezes: 3 }];
export async function intelSugestoes(): Promise<Sugestao[]> {
  if (DEMO) return sugestoesDemo;
  const { data, error } = await sb().rpc('rv_intel_sugestoes_listar');
  if (error) throw new Error(error.message);
  return (data ?? []) as Sugestao[];
}
export async function intelDecidirSugestao(id: number, acao: 'criar' | 'ignorar', nome?: string): Promise<void> {
  if (DEMO) { sugestoesDemo = sugestoesDemo.filter((s) => s.id !== id); return; }
  const { error } = await sb().rpc('rv_intel_sugestao_decidir', { p_id: id, p_acao: acao, p_nome: nome ?? null });
  if (error) throw new Error(error.message);
}
/** Lê agora a fila (as vistorias liberadas que ainda não foram lidas). O cron já faz isso a cada 2 min. */
export async function intelLerAgora(): Promise<{ lidas: number; problemas: number }> {
  if (DEMO) return { lidas: 0, problemas: 0 };
  const { data, error } = await sb().functions.invoke('intel-dados', { body: { acao: 'rodar' } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? await ctx.json().then((j: { erro?: string }) => j?.erro).catch(() => null) : null;
    throw new Error(msg || error.message);
  }
  return data as { lidas: number; problemas: number };
}

// ------------------------------------------------------------------ demonstração (dados fictícios)
const CATS_DEMO: Categoria[] = [
  { codigo: 'infiltracao', nome: 'Infiltração e umidade', cor: '#257de0' },
  { codigo: 'eletrica', nome: 'Elétrica', cor: '#f47230' },
  { codigo: 'hidraulica', nome: 'Hidráulica e vazamentos', cor: '#00b894' },
  { codigo: 'trincas', nome: 'Trincas e fissuras', cor: '#f2a600' },
  { codigo: 'esquadrias', nome: 'Portas, janelas e fechaduras', cor: '#ee7fac' },
  { codigo: 'pintura', nome: 'Pintura', cor: '#008a17' },
  { codigo: 'piso', nome: 'Piso e revestimentos', cor: '#6a4ce2' },
  { codigo: 'pragas', nome: 'Pragas', cor: '#ec4647' },
  { codigo: 'outros', nome: 'Outros problemas', cor: '#8a8e96' },
];
interface VDemo {
  id: string; codigo: string; tipo: string; data: string; cidade: string; regiao: string; bairro: string; imob: string; imobNome: string;
  predio: string; predioNome: string; comp: string; lat: number; lng: number;
  probs: { categoria: string; gravidade: 'atencao' | 'danificado'; ambiente: string; item: string; trecho: string }[];
}
let base: VDemo[] | null = null;
function rnd(s: number) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function gerar(): VDemo[] {
  const r = rnd(42);
  const lugares = [
    { cidade: 'Piracicaba', regiao: 'PIRACICABA', lat: -22.725, lng: -47.649, bairros: ['Centro', 'Pompéia', 'Paulicéia', 'Nova América', 'Vila Rezende'], pesoInf: 0.45 },
    { cidade: 'Sorocaba', regiao: 'SOROCABA', lat: -23.501, lng: -47.458, bairros: ['Campolim', 'Centro', 'Jardim Europa', 'Wanel Ville'], pesoInf: 0.25 },
    { cidade: 'Tietê', regiao: 'CERQUILHO E TIETÊ', lat: -23.101, lng: -47.714, bairros: ['Centro', 'Jardim Bela Vista'], pesoInf: 0.3 },
    { cidade: 'Limeira', regiao: 'LIMEIRAPAULINIA', lat: -22.564, lng: -47.401, bairros: ['Centro', 'Vila Cláudia', 'Jardim Glória'], pesoInf: 0.2 },
  ];
  const imobs = [['i1', 'Imobiliária Exemplo'], ['i2', 'Casa Nova Negócios'], ['i3', 'Prime Lar Consultoria'], ['i4', 'Vale do Tietê Imóveis']];
  const predios = ['Av. Rio das Pedras, 2201', 'Rua do Rosário, 861', 'Av. Dom Pedro II, 913', 'Rua dos Ipês, 1368', 'Av. Carlos Botelho, 475'];
  const ex: Record<string, [string, string, string][]> = {
    infiltracao: [['Banheiro', 'Teto', 'manchas de umidade e mofo próximo ao box'], ['Dormitório', 'Paredes', 'infiltração no canto com a parede externa'], ['Cozinha', 'Paredes', 'pintura com bolhas por umidade atrás da pia']],
    eletrica: [['Sala', 'Tomadas', 'duas tomadas sem funcionar'], ['Banheiro', 'Chuveiro', 'chuveiro elétrico não aquece'], ['Cozinha', 'Interruptor', 'espelho do interruptor quebrado']],
    hidraulica: [['Cozinha', 'Pia', 'sifão com vazamento'], ['Banheiro', 'Vaso sanitário', 'caixa acoplada com vazamento contínuo'], ['Área de serviço', 'Tanque', 'torneira pingando']],
    trincas: [['Sala', 'Paredes', 'trinca diagonal acima da janela'], ['Garagem', 'Piso', 'piso com trincas']],
    esquadrias: [['Dormitório', 'Porta', 'fechadura sem funcionar'], ['Sala', 'Janela', 'trilho emperrado']],
    pintura: [['Sala', 'Paredes', 'pintura velha com falhas'], ['Dormitório', 'Paredes', 'marcas de móveis e riscos']],
    piso: [['Cozinha', 'Piso', 'peças trincadas e rejunte faltando'], ['Banheiro', 'Revestimento', 'azulejo solto']],
    pragas: [['Dormitório', 'Porta', 'sinais de cupim no batente']],
    outros: [['Garagem', 'Portão', 'motor do portão sem controle']],
  };
  const out: VDemo[] = [];
  const hoje = new Date();
  for (let k = 0; k < 140; k++) {
    const L = lugares[Math.floor(r() * lugares.length)];
    const bairro = L.bairros[Math.floor(r() * L.bairros.length)];
    const [imob, imobNome] = imobs[Math.floor(r() * imobs.length)];
    const ehPredio = r() < 0.35;
    const predioNome = ehPredio ? predios[Math.floor(r() * predios.length)] : `Rua ${['das Flores', 'XV de Novembro', 'São José', 'Boa Vista', 'Moraes Barros'][Math.floor(r() * 5)]}, ${100 + Math.floor(r() * 1900)}`;
    const d = new Date(hoje.getTime() - Math.floor(r() * 330) * 86400000);
    const tipo = r() < 0.62 ? 'ENTRADA' : 'SAIDA';
    const probs: VDemo['probs'] = [];
    const pesos: Record<string, number> = {
      infiltracao: L.pesoInf + (bairro === 'Pompéia' ? 0.2 : 0), eletrica: 0.28, hidraulica: 0.3, trincas: 0.18,
      esquadrias: tipo === 'SAIDA' ? 0.35 : 0.15, pintura: tipo === 'SAIDA' ? 0.6 : 0.25, piso: 0.15, pragas: 0.05, outros: 0.06,
    };
    for (const [c, p] of Object.entries(pesos)) {
      if (r() < p) {
        const e = ex[c][Math.floor(r() * ex[c].length)];
        probs.push({ categoria: c, gravidade: r() < 0.3 ? 'danificado' : 'atencao', ambiente: e[0], item: e[1], trecho: e[2] });
      }
    }
    out.push({
      id: `demo-${k}`, codigo: `REVIST-2026-${String(200 + k).padStart(5, '0')}`, tipo, data: d.toISOString().slice(0, 10),
      cidade: L.cidade, regiao: L.regiao, bairro, imob, imobNome, predio: predioNome.toUpperCase(), predioNome,
      comp: ehPredio ? `apto. ${10 + Math.floor(r() * 90)}` : '', lat: L.lat + (r() - 0.5) * 0.06, lng: L.lng + (r() - 0.5) * 0.06, probs,
    });
  }
  return out;
}
function demoPainel(de: string | null, ate: string | null, f: FiltrosIntel): IntelPainel {
  base ??= gerar();
  const fim = ate ?? new Date().toISOString().slice(0, 10);
  const ini = de ?? base.reduce((m, v) => (v.data < m ? v.data : m), fim);
  const dias = (Date.parse(fim) - Date.parse(ini)) / 86400000;
  const aAte = new Date(Date.parse(ini) - 86400000).toISOString().slice(0, 10);
  const aDe = new Date(Date.parse(ini) - (dias + 1) * 86400000).toISOString().slice(0, 10);
  const passa = (v: VDemo) => (!f.cidade || v.cidade === f.cidade) && (!f.regiao || v.regiao === f.regiao) && (!f.bairro || v.bairro === f.bairro)
    && (!f.imob || v.imob === f.imob) && (!f.predio || v.predio === f.predio) && (!f.endereco || `${v.predio}|${v.comp}` === f.endereco)
    && (!f.tipo || v.tipo === f.tipo);
  const probsDe = (v: VDemo) => v.probs.filter((p) => (!f.categoria || p.categoria === f.categoria) && (!f.gravidade || p.gravidade === f.gravidade));
  const cur = base.filter((v) => passa(v) && v.data >= ini && v.data <= fim);
  const ant = base.filter((v) => passa(v) && v.data >= aDe && v.data <= aAte);
  const comP = (l: VDemo[]) => l.filter((v) => probsDe(v).length).length;
  const porCat = CATS_DEMO.map((c) => ({
    ...c, vistorias: cur.filter((v) => probsDe(v).some((p) => p.categoria === c.codigo)).length,
    itens: cur.reduce((s, v) => s + probsDe(v).filter((p) => p.categoria === c.codigo).length, 0),
    danificados: cur.reduce((s, v) => s + probsDe(v).filter((p) => p.categoria === c.codigo && p.gravidade === 'danificado').length, 0),
    vistorias_ant: ant.filter((v) => probsDe(v).some((p) => p.categoria === c.codigo)).length,
  })).filter((c) => c.vistorias || c.vistorias_ant).sort((a, b) => b.vistorias - a.vistorias);
  const meses: string[] = [];
  for (let d = new Date(ini.slice(0, 7) + '-01T12:00:00'); d.toISOString().slice(0, 7) <= fim.slice(0, 7); d.setMonth(d.getMonth() + 1)) meses.push(d.toISOString().slice(0, 7));
  const serie = meses.map((m) => {
    const l = cur.filter((v) => v.data.startsWith(m));
    const cats: Record<string, number> = {};
    for (const v of l) for (const c of new Set(probsDe(v).map((p) => p.categoria))) cats[c] = (cats[c] ?? 0) + 1;
    return { mes: m, vistorias: l.length, com_problema: comP(l), itens: l.reduce((x, v) => x + probsDe(v).length, 0), danificados: l.reduce((x, v) => x + probsDe(v).filter((q) => q.gravidade === 'danificado').length, 0), cats };
  });
  const chaveDe = (v: VDemo, d: Dim) => ({ cidade: v.cidade, regiao: v.regiao, bairro: `${v.bairro} · ${v.cidade}`, imob: v.imob, predio: v.predio, endereco: `${v.predio}|${v.comp}` })[d];
  const nomeDe = (v: VDemo, d: Dim) => ({ cidade: v.cidade, regiao: v.regiao, bairro: v.bairro, imob: v.imobNome, predio: v.predioNome, endereco: [v.predioNome, v.comp].filter(Boolean).join(' · ') })[d];
  const camadas: Partial<Record<Dim, Camada[]>> = {};
  for (const d of ['cidade', 'regiao', 'bairro', 'imob', 'predio', 'endereco'] as Dim[]) {
    const g = new Map<string, VDemo[]>();
    for (const v of cur) { const k = chaveDe(v, d); g.set(k, [...(g.get(k) ?? []), v]); }
    camadas[d] = [...g.entries()]
      .filter(([, l]) => d !== 'predio' || new Set(l.map((v) => v.comp)).size > 1 || l.length > 1)
      .map(([k, l]) => {
        const t = new Map<string, number>();
        for (const v of l) for (const c of new Set(probsDe(v).map((p) => p.categoria))) t.set(c, (t.get(c) ?? 0) + 1);
        return {
          chave: k, nome: nomeDe(l[0], d), vistorias: l.length, com_problema: comP(l), itens: l.reduce((s, v) => s + probsDe(v).length, 0),
          top: [...t.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([categoria, n]) => ({ categoria, n })),
          cidade: l[0].cidade, lat: l[0].lat, lng: l[0].lng,
        };
      }).sort((a, b) => b.com_problema - a.com_problema || b.vistorias - a.vistorias).slice(0, 60);
  }
  return {
    periodo: { de: ini, ate: fim, anterior_de: aDe, anterior_ate: aAte },
    categorias: CATS_DEMO,
    resumo: {
      vistorias: cur.length, com_problema: comP(cur), itens_problema: cur.reduce((s, v) => s + probsDe(v).length, 0),
      danificados: cur.reduce((s, v) => s + probsDe(v).filter((p) => p.gravidade === 'danificado').length, 0),
      vistorias_ant: ant.length, com_problema_ant: comP(ant), ultima_leitura: new Date().toISOString(), pendentes: 0, sugestoes: sugestoesDemo.length,
    },
    por_categoria: porCat,
    serie,
    camadas,
    entrada_saida: CATS_DEMO.map((c) => ({
      ...c, entrada: cur.filter((v) => v.tipo === 'ENTRADA' && probsDe(v).some((p) => p.categoria === c.codigo)).length,
      saida: cur.filter((v) => v.tipo === 'SAIDA' && probsDe(v).some((p) => p.categoria === c.codigo)).length,
    })),
    base_tipos: { ENTRADA: cur.filter((v) => v.tipo === 'ENTRADA').length, SAIDA: cur.filter((v) => v.tipo === 'SAIDA').length },
    pontos: cur.filter((v) => probsDe(v).length).map((v) => ({
      lat: v.lat, lng: v.lng, vistoria_id: v.id, codigo: v.codigo, endereco: `${v.predioNome}, ${v.bairro}, ${v.cidade}`,
      categoria: probsDe(v)[0].categoria, n: probsDe(v).length, danificado: probsDe(v).some((p) => p.gravidade === 'danificado'),
    })),
    opcoes: {
      cidades: [...new Set(base.map((v) => v.cidade))].sort(), regioes: [...new Set(base.map((v) => v.regiao))].sort(),
      bairros: [...new Set(base.filter((v) => !f.cidade || v.cidade === f.cidade).map((v) => v.bairro))].sort(),
      imobs: [...new Map(base.map((v) => [v.imob, { id: v.imob, nome: v.imobNome }])).values()],
    },
  };
}
function demoFicha(tipo: string, chave: string): Ficha {
  base ??= gerar();
  const l = base.filter((v) => (tipo === 'predio' ? v.predio === chave : tipo === 'endereco' ? `${v.predio}|${v.comp}` === chave
    : tipo === 'bairro' ? `${v.bairro} · ${v.cidade}` === chave : tipo === 'cidade' ? v.cidade === chave : tipo === 'regiao' ? v.regiao === chave : v.imob === chave));
  const t = new Map<string, { n: number; d: number }>();
  for (const v of l) for (const c of new Set(v.probs.map((p) => p.categoria))) {
    const x = t.get(c) ?? { n: 0, d: 0 };
    x.n++; x.d += v.probs.filter((p) => p.categoria === c && p.gravidade === 'danificado').length; t.set(c, x);
  }
  return {
    tipo, chave, nome: l[0] ? (tipo === 'predio' ? l[0].predioNome : tipo === 'imob' ? l[0].imobNome : tipo === 'bairro' ? `${l[0].bairro} · ${l[0].cidade}` : chave) : chave,
    resumo: [...t.entries()].map(([categoria, x]) => ({ categoria, n: x.n, danificados: x.d })).sort((a, b) => b.n - a.n),
    vistorias: l.sort((a, b) => b.data.localeCompare(a.data)).slice(0, 40).map((v) => ({
      vistoria_id: v.id, codigo: v.codigo, tipo: v.tipo, data: v.data, endereco: `${v.predioNome}, ${v.bairro}, ${v.cidade}`,
      complemento: v.comp || null, imob: v.imobNome, itens: 20, problemas: v.probs,
    })),
  };
}
