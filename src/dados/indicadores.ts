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

// ------------------------------------------------------------------ Financeiro e Comercial
export interface Financeiro {
  hoje: string;
  resumo: {
    a_receber: number; titulos: number; vencido: number; titulos_vencidos: number; a_pagar: number; contas: number; pagar_vencido: number;
    a_faturar: number; recebido_mes: number; pago_mes: number; lancamentos_pagar: number;
  };
  faixas: { faixa: string; valor: number; n: number }[];
  devedores: { imob_id: string; nome: string; aberto: number; vencido: number; titulos: number; atraso: number; meses: string; sem_cobranca: number }[];
  pagar: { descricao: string; categoria: string; fornecedor: string; valor: number; venc: string | null; atraso: number | null }[];
  gastos: { categoria: string; valor: number }[];
  semanas: { inicio: string; entra: number; sai: number }[];
}
export interface Comercial {
  crm_vazio: boolean;
  resumo: {
    visitas: number; contatos: number; propostas: number; contratos: number; ganhos: number; perdidos: number; receita_nova: number;
    dias_fechar: number | null; em_aberto: number; valor_aberto: number; sem_proxima_acao: number;
  };
  funil: { etapa: string; nome: string; n: number; valor: number }[];
  vendedores: { email: string; nome: string; visitas: number; contatos: number; propostas: number; contratos: number; ganhos: number; receita: number; carteira: number; meta_clientes: number | null; meta_receita: number | null }[];
  perdas: { motivo: string; n: number }[];
  origens: { origem: string; n: number; ganhos: number }[];
  novos: { nome: string; desde: string; vistorias: number }[];
  parados: { nome: string; ultimo: string; antes: number }[];
  ativos: number;
}
export async function indFinanceiro(): Promise<Financeiro> {
  if (DEMO) return demoFin();
  const { data, error } = await sb().rpc('rv_ind_financeiro');
  if (error) throw new Error(error.message);
  return data as Financeiro;
}
export async function indComercial(de: string, ate: string): Promise<Comercial> {
  if (DEMO) return demoCom();
  const { data, error } = await sb().rpc('rv_ind_comercial', { p_de: de, p_ate: ate });
  if (error) throw new Error(error.message);
  return data as Comercial;
}
function demoFin(): Financeiro {
  const hoje = new Date().toISOString().slice(0, 10);
  const dia = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const dev = [['Imobiliária Exemplo', 18400, 9200, 34], ['Casa Nova Negócios', 12650, 12650, 52], ['Prime Lar Consultoria', 9800, 0, 0], ['Vale do Tietê Imóveis', 7300, 7300, 18], ['Morada Certa', 5150, 0, 0]] as const;
  return {
    hoje,
    resumo: { a_receber: 53300, titulos: 7, vencido: 29150, titulos_vencidos: 4, a_pagar: 21480, contas: 9, pagar_vencido: 1850, a_faturar: 61200, recebido_mes: 48700, pago_mes: 32900, lancamentos_pagar: 40 },
    faixas: [['A vencer', 24150, 3], ['1 a 30 dias', 7300, 1], ['31 a 60 dias', 21850, 3], ['61 a 90 dias', 0, 0], ['Mais de 90 dias', 0, 0]].map(([faixa, valor, n]) => ({ faixa: String(faixa), valor: Number(valor), n: Number(n) })),
    devedores: dev.map(([nome, aberto, vencido, atraso], i) => ({ imob_id: `i${i}`, nome, aberto, vencido, titulos: vencido && aberto > vencido ? 2 : 1, atraso, meses: '2026-10', sem_cobranca: i === 3 ? 1 : 0 })),
    pagar: [['Aluguel do escritório', 'Aluguel', 'Imobiliária do prédio', 3200, 3], ['Repasse · vistoriadores · 2026-11', 'Repasse vistoriadores', '', 12400, 7], ['Combustível', 'Veículos', 'Posto', 1850, -4], ['Contabilidade', 'Serviços', 'Escritório contábil', 980, 10], ['Internet e telefone', 'Serviços', 'Operadora', 450, 12]].map(([descricao, categoria, fornecedor, valor, n]) => ({ descricao: String(descricao), categoria: String(categoria), fornecedor: String(fornecedor), valor: Number(valor), venc: dia(Number(n)), atraso: Number(n) < 0 ? -Number(n) : 0 })),
    gastos: [['Repasse vistoriadores', 71200], ['Folha e pró-labore', 38000], ['Aluguel', 19200], ['Veículos', 11300], ['Serviços', 8600], ['Impostos', 7900]].map(([categoria, valor]) => ({ categoria: String(categoria), valor: Number(valor) })),
    semanas: Array.from({ length: 8 }, (_, i) => ({ inicio: dia(i * 7), entra: [29150, 9200, 14950, 0, 0, 0, 0, 0][i], sai: [5050, 12400, 1430, 3200, 0, 980, 0, 0][i] })),
  };
}
function demoCom(): Comercial {
  return {
    crm_vazio: false,
    resumo: { visitas: 14, contatos: 63, propostas: 9, contratos: 4, ganhos: 3, perdidos: 2, receita_nova: 8700, dias_fechar: 23, em_aberto: 17, valor_aberto: 41200, sem_proxima_acao: 5 },
    funil: [['prospeccao', 'Prospecção', 8, 15200], ['contato', 'Primeiro contato', 4, 9800], ['proposta', 'Proposta enviada', 3, 9400], ['negociacao', 'Negociação', 1, 3600], ['contrato', 'Contrato', 1, 3200], ['ganho', 'Fechado', 3, 8700]].map(([etapa, nome, n, valor]) => ({ etapa: String(etapa), nome: String(nome), n: Number(n), valor: Number(valor) })),
    vendedores: [{ email: 'a', nome: 'Ana Souza', visitas: 9, contatos: 38, propostas: 6, contratos: 3, ganhos: 2, receita: 6100, carteira: 10, meta_clientes: 3, meta_receita: 8000 }, { email: 'b', nome: 'Bruno Martins', visitas: 5, contatos: 25, propostas: 3, contratos: 1, ganhos: 1, receita: 2600, carteira: 7, meta_clientes: 3, meta_receita: 8000 }],
    perdas: [{ motivo: 'Preço', n: 1 }, { motivo: 'Já tem fornecedor', n: 1 }],
    origens: [{ origem: 'Indicação', n: 6, ganhos: 2 }, { origem: 'Prospecção ativa', n: 9, ganhos: 1 }, { origem: 'Instagram', n: 2, ganhos: 0 }],
    novos: [{ nome: 'Chave de Ouro', desde: '2026-10', vistorias: 14 }, { nome: 'Habitar Mais', desde: '2026-09', vistorias: 22 }],
    parados: [{ nome: 'Porto Seguro Imóveis', ultimo: '2026-07', antes: 31 }],
    ativos: 27,
  };
}

/** Fechamentos, Financeiro e Comercial são só para Master, Financeiro e Administrativo (com o código do celular). */
export async function podeVerDinheiro(): Promise<boolean> {
  if (DEMO) return true;
  const { data } = await sb().rpc('rv_pode_indicadores');
  return data === true;
}
