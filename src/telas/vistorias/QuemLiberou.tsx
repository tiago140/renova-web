// "Liberada em 03/12 às 14:05 por Fulano" na lista e na tabela de Vistorias, só para a equipe (Tiago, 03/12/2026).
// Quem liberou = rv_revisoes.revisor_email (rv_liberar grava o e-mail de quem clicou; 'IA' na liberação automática).
// O nome vem de rv_nomes_equipe (gestores), lido uma vez por sessão.
import { useEffect, useState } from 'react';
import { DEMO } from '../../config';
import { sb } from '../../dados/supabase';
import { Icone } from '../../ui/Icone';
import type { LinhaV } from '../../dados/painelVistorias';

let cache: Promise<Record<string, string>> | null = null;
function nomesEquipe(): Promise<Record<string, string>> {
  if (DEMO) return Promise.resolve({});
  cache ??= Promise.resolve(sb().rpc('rv_nomes_equipe'))
    .then(({ data, error }) => (error ? {} : ((data as Record<string, string>) ?? {})))
    .catch(() => ({}));
  return cache;
}

const quando = (iso: string) => {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function QuemLiberou({ l, className }: { l: LinhaV; className?: string }) {
  const [nomes, setNomes] = useState<Record<string, string>>({});
  useEffect(() => { let vivo = true; nomesEquipe().then((n) => vivo && setNomes(n)); return () => { vivo = false; }; }, []);
  if (!l.liberada_em) return null;
  const em = (l.revisor_email ?? '').trim().toLowerCase();
  const quem = em === 'ia' ? 'pela IA' : em ? `por ${nomes[em] ?? em.split('@')[0]}` : '';
  return (
    <span className={className ?? 'vt-lib'} title={em && em !== 'ia' ? l.revisor_email ?? '' : undefined}>
      <Icone nome="ok" tam={14} />Liberada {quando(l.liberada_em)}{quem ? ` ${quem}` : ''}
    </span>
  );
}
