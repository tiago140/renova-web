// Lições da NOVA (rv_ia_licoes — backend/supabase/sql/ia_licoes.sql), só gestor:
//   - ensinar(): ao marcar um achado da IA como "Não é problema", guarda o caso com o motivo;
//     a painel-ia manda as lições ativas do mesmo tipo de item junto nas próximas revisões;
//   - listarLicoes() / ligarLicao(): a lista em Ajustes; desligar não apaga (ativa = false).
// No modo demonstração tudo fica na memória da aba.
import { DEMO } from '../config';
import type { AchadoIa } from './tipos';

export interface Licao {
  id: string;
  criado_em: string;
  por: string;
  escopo: 'item' | 'geral';
  tipo: string;
  item_nome: string | null;
  achado: string;
  trecho: string | null;
  motivo: string;
  ativa: boolean;
}

/** Motivos rápidos do "Não é problema" (o texto livre completa ou substitui). */
export const MOTIVOS_NAO_PROBLEMA = [
  'O texto já diz isso',
  'Não se aplica a este item',
  'Fora de contexto',
  'Já está no padrão Renova',
  'A foto não mostra isso',
];

const demo: Licao[] = [];

async function tabela() {
  const { sb } = await import('./supabase');
  return sb().from('rv_ia_licoes');
}

export async function ensinar(a: AchadoIa, motivo: string, itemNome: string | null, trecho: string | null): Promise<void> {
  const l = {
    achado_id: a.id, escopo: (a.item_id ? 'item' : 'geral') as Licao['escopo'], tipo: a.tipo, item_nome: itemNome?.trim() || null,
    achado: a.descricao.slice(0, 2000), trecho: trecho?.trim().slice(0, 1500) || null, motivo: motivo.trim().slice(0, 500),
  };
  if (DEMO) {
    demo.unshift({ ...l, id: crypto.randomUUID(), criado_em: new Date().toISOString(), por: 'demo@renova', ativa: true });
    return;
  }
  const r = await (await tabela()).insert(l);
  if (r.error) throw new Error(r.error.message || 'Não foi possível guardar a lição.');
}

export async function listarLicoes(): Promise<Licao[]> {
  if (DEMO) return structuredClone(demo);
  const r = await (await tabela()).select('id,criado_em,por,escopo,tipo,item_nome,achado,trecho,motivo,ativa')
    .order('criado_em', { ascending: false }).limit(500);
  if (r.error) throw new Error(r.error.message || 'Não foi possível ler as lições.');
  return (r.data ?? []) as Licao[];
}

export async function ligarLicao(id: string, ativa: boolean): Promise<void> {
  if (DEMO) {
    const l = demo.find((x) => x.id === id);
    if (l) l.ativa = ativa;
    return;
  }
  const r = await (await tabela()).update({ ativa }).eq('id', id);
  if (r.error) throw new Error(r.error.message || 'Não foi possível mudar a lição.');
}
