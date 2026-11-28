// Indicadores (Tiago, 28/11/2026): um lugar só para os números da empresa, no formato de painel executivo.
// Regra (Tiago): entrada e saída são a BASE (o ticket médio e o piso valem só para elas); móveis e planejados são
// adicionais cobrados à parte; revistoria é complemento; constatação é serviço extra. O faturado soma tudo.
// 1ª aba: Fechamentos — ticket médio contra o piso (R$ 120; rv_ajustes 'ticket_minimo'), quem precisa de reajuste,
// por que o ticket está baixo e as divergências do cadastro. RPC em backend/supabase/sql/indicadores.sql.
// Só Master, Financeiro e Administrativo, com o código do celular. Na demonstração, dados fictícios.
import { DEMO } from '../config';
import { sb } from './supabase';

export interface ImobFech {
  id: string | null; nome: string; n: number; receita: number; ticket: number | null; ticket_ant: number | null; frustradas: number;
  sem_m2: number; m2_medio: number | null; pequenos: number; com_m2: number; outros_tipos: number;
}
export interface Fechamentos {
  piso: number;
  periodo: { de: string; ate: string; anterior_de: string; anterior_ate: string };
  resumo: {
    receita: number; receita_ant: number; vistorias: number; vistorias_ant: number; ticket: number | null; ticket_ant: number | null;
    frustradas: number; sem_valor: number; sem_m2: number; abaixo: number; imobs: number; falta: number;
  };
  /** De onde vem o faturamento: base (entrada e saída), adicionais (móveis e planejados), revistoria, constatação. */
  composicao: { nome: string; valor: number; n: number }[];
  serie: { mes: string; receita: number; n: number; ticket: number | null; frustradas: number }[];
  imobs: ImobFech[];
  tipos: { tipo: string; n: number; ticket: number; receita: number }[];
  faixas: { faixa: string; n: number; ticket: number }[];
  mobilia: { vistoria_id: string; codigo: string | null; dia: string; imob: string | null; endereco: string | null; itens: number; exemplos: string }[];
}

export async function indFechamentos(de: string, ate: string): Promise<Fechamentos> {
  if (DEMO) return demo(de, ate);
  const { data, error } = await sb().rpc('rv_ind_fechamentos', { p_de: de, p_ate: ate });
  if (error) throw new Error(error.message);
  return data as Fechamentos;
}

function demo(de: string, ate: string): Fechamentos {
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const nomes = ['Imobiliária Exemplo', 'Casa Nova Negócios', 'Prime Lar Consultoria', 'Vale do Tietê Imóveis', 'Morada Certa', 'Lar & Cia', 'Central de Locações', 'Porto Seguro Imóveis', 'Habitar Mais', 'Chave de Ouro'];
  const imobs: ImobFech[] = nomes.map((nome, i) => {
    const n = Math.round(380 - i * 34 + r() * 30), ticket = 92 + r() * 70;
    return { id: `i${i}`, nome, n, receita: Math.round(n * ticket), ticket, ticket_ant: ticket + (r() - 0.5) * 12, frustradas: Math.round(r() * 12), sem_m2: Math.round(r() * n * 0.3), m2_medio: 55 + r() * 60, pequenos: Math.round(n * (0.2 + r() * 0.5)), com_m2: Math.round(n * 0.8), outros_tipos: Math.round(n * r() * 0.15) };
  });
  const meses: string[] = [];
  for (let d = new Date(`${de}-01T12:00:00`); d.toISOString().slice(0, 7) <= ate; d.setMonth(d.getMonth() + 1)) meses.push(d.toISOString().slice(0, 7));
  const tot = imobs.reduce((a, x) => a + x.n, 0), rec = imobs.reduce((a, x) => a + x.receita, 0);
  const abaixo = imobs.filter((x) => (x.ticket ?? 0) < 120);
  return {
    piso: 120, periodo: { de, ate, anterior_de: de, anterior_ate: de },
    resumo: { receita: rec, receita_ant: rec * 0.93, vistorias: tot, vistorias_ant: Math.round(tot * 0.95), ticket: rec / tot, ticket_ant: (rec / tot) * 1.02, frustradas: 64, sem_valor: 12, sem_m2: 310, abaixo: abaixo.length, imobs: imobs.length, falta: abaixo.reduce((a, x) => a + (120 - (x.ticket ?? 0)) * x.n, 0) },
    serie: meses.map((mes) => { const n = Math.round(tot / meses.length * (0.85 + r() * 0.3)), t = rec / tot * (0.93 + r() * 0.14); return { mes, n, ticket: t, receita: Math.round(n * t), frustradas: Math.round(r() * 20) }; }),
    imobs,
    composicao: [{ nome: 'Entrada e saída (base)', valor: rec * 0.82, n: tot }, { nome: 'Móveis e planejados (adicional)', valor: rec * 0.15, n: Math.round(tot * 0.4) }, { nome: 'Revistoria (complemento)', valor: rec * 0.025, n: Math.round(tot * 0.05) }, { nome: 'Constatação (serviço extra)', valor: rec * 0.005, n: Math.round(tot * 0.01) }],
    tipos: [{ tipo: 'ENTRADA', n: Math.round(tot * 0.6), ticket: 131, receita: rec * 0.63 }, { tipo: 'SAIDA', n: Math.round(tot * 0.32), ticket: 127, receita: rec * 0.33 }],
    faixas: [['até 40 m²', 105], ['41 a 70 m²', 104], ['71 a 100 m²', 108], ['101 a 150 m²', 125], ['acima de 150 m²', 243], ['sem m²', 106]].map(([faixa, ticket], i) => ({ faixa: String(faixa), ticket: Number(ticket), n: [90, 600, 430, 310, 380, 560][i] })),
    mobilia: [{ vistoria_id: 'demo-1', codigo: 'REVIST-2026-00210', dia: `${ate}-12`, imob: nomes[1], endereco: 'Rua das Flores, 120, Centro', itens: 4, exemplos: 'Eletrodomésticos, Moveis, Sofá' }],
  };
}
