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

/** rotulo: texto antes da data ("Liberada"); vazio quando já está embaixo do rótulo "Liberada" do andamento. */
export function QuemLiberou({ l, className, rotulo = 'Liberada', icone = true }: { l: LinhaV; className?: string; rotulo?: string; icone?: boolean }) {
  const [nomes, setNomes] = useState<Record<string, string>>({});
  useEffect(() => { let vivo = true; nomesEquipe().then((n) => vivo && setNomes(n)); return () => { vivo = false; }; }, []);
  if (!l.liberada_em) return null;
  const em = (l.revisor_email ?? '').trim().toLowerCase();
  const quem = em === 'ia' ? 'pela IA' : em ? `por ${nomes[em] ?? em.split('@')[0]}` : '';
  return (
    <span className={className ?? 'vt-lib'} title={em && em !== 'ia' ? l.revisor_email ?? '' : undefined}>
      {icone && <Icone nome="ok" tam={14} />}{rotulo ? `${rotulo} ` : ''}{quando(l.liberada_em)}{quem ? ` ${quem}` : ''}
    </span>
  );
}

// Desempenho da liberação (Tiago, 03/12/2026): tempo entre o fim da vistoria no app (ou o início, se não houver fim)
// e a liberação, comparado ao prazo do Onboarding: vistoria de manhã → até 15h do mesmo dia; à tarde → até 10h do
// dia seguinte (alto padrão, 24 h, não entra aqui).
export function tempoLiberacao(l: LinhaV): { texto: string; noPrazo: boolean } | null {
  const fimIso = l.realizada_fim ?? l.realizada_inicio;
  if (!l.liberada_em || !fimIso) return null;
  const fim = new Date(fimIso), lib = new Date(l.liberada_em);
  const ms = +lib - +fim;
  if (ms < 0) return null;
  const min = Math.round(ms / 60000);
  const texto = min < 60 ? `${Math.max(1, min)} min`
    : min < 48 * 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
    : `${Math.round(min / 1440)} dias`;
  const prazo = new Date(fim);
  if (fim.getHours() < 12) prazo.setHours(15, 0, 0, 0);
  else { prazo.setDate(prazo.getDate() + 1); prazo.setHours(10, 0, 0, 0); }
  return { texto, noPrazo: +lib <= +prazo };
}

export function TempoLiberacao({ l, className }: { l: LinhaV; className?: string }) {
  const t = tempoLiberacao(l);
  if (!t) return null;
  return (
    <span className={`${className ?? 'vt-perf'} ${t.noPrazo ? 'ok' : 'atraso'}`}
      title="Do fim da vistoria no app até a liberação. Prazo: vistoria de manhã, até 15h do mesmo dia; à tarde, até 10h do dia seguinte.">
      Em {t.texto} após a vistoria · {t.noPrazo ? 'no prazo' : 'fora do prazo'}
    </span>
  );
}
