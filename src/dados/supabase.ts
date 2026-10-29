import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';

let cliente: SupabaseClient | null = null;

/** Cliente único do Supabase (criado só quando usado: o modo demo e as páginas externas não precisam). */
export function sb(): SupabaseClient {
  if (!cliente) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('Painel sem configuração do Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).');
    cliente = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // Sem storageKey próprio: usa a chave padrão do Supabase e compartilha a sessão (login único) com o portal
      // Gestão Renova, a Universidade e o Comparativo, que ficam na mesma origem.
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return cliente;
}
