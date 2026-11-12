// Avaliação do vistoriador na hora de imprimir ou baixar o laudo (backend/supabase/sql/avaliacao_vistoriador.sql).
// Sem servidor (demonstração) ou com o banco ainda sem a função, nada é pedido: o laudo sai direto.
import { sb } from './supabase';

/** Nota que esta pessoa já deu (1 a 5); null = ainda não avaliou; undefined = não dá para avaliar agora. */
export async function minhaAvaliacao(vistoriaId: string): Promise<number | null | undefined> {
  try {
    const r = await sb().rpc('rv_minha_avaliacao_vistoriador', { p_vistoria: vistoriaId });
    if (r.error) return undefined;
    return typeof r.data === 'number' ? r.data : null;
  } catch {
    return undefined;
  }
}

export async function avaliarVistoriador(vistoriaId: string, nota: number, comentario: string): Promise<void> {
  const r = await sb().rpc('rv_avaliar_vistoriador', { p_vistoria: vistoriaId, p_nota: nota, p_comentario: comentario.trim() || null });
  if (r.error) throw r.error;
}
