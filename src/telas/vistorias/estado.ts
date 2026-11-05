// Estado da tela Vistorias no endereço (links do menu abrem já filtrados: /vistorias?etapa=revisao).
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ETAPAS_V, type AlertaV, type EtapaV, type FiltrosV } from '../../dados/painelVistorias';
import { hojeIso, somarDias } from '../../util';

export type Periodo = 'ontem' | 'hoje' | 'amanha' | '7d' | '30d' | 'mes' | 'pers';
export type Vista = 'tudo' | 'imob' | 'cidade' | 'regiao';
export const ROTULO_PERIODO: Record<Periodo, string> = { ontem: 'Ontem', hoje: 'Hoje', amanha: 'Amanhã', '7d': '7 dias', '30d': '30 dias', mes: 'Mês', pers: 'Personalizado' };

/** Endereços antigos (?situacao=…) → etapa nova. */
const LEGADO: Record<string, EtapaV> = { em_revisao: 'revisao', liberada: 'liberada', encerrada: 'liberada', em_contestacao: 'contestacao', em_andamento: 'campo', liberada_ia: 'liberada' };

export function intervalo(p: Periodo, de?: string | null, ate?: string | null): { de: string; ate: string } {
  const h = hojeIso();
  if (p === 'hoje') return { de: h, ate: h };
  if (p === 'ontem') { const d = somarDias(h, -1); return { de: d, ate: d }; }
  if (p === 'amanha') { const d = somarDias(h, 1); return { de: d, ate: d }; }
  // 7 e 30 dias: os últimos N dias E os agendamentos dos próximos N dias (a tela vai do agendamento ao laudo; o que já
  // está agendado para frente tem de aparecer, ex. a imobiliária que só tem vistoria amanhã). 29/10/2026.
  if (p === '7d') return { de: somarDias(h, -6), ate: somarDias(h, 7) };
  if (p === 'mes') { const ini = `${h.slice(0, 8)}01`; return { de: ini, ate: somarDias(somarDias(ini, 32).slice(0, 8) + '01', -1) }; }
  if (p === 'pers' && de && ate && de <= ate) return { de, ate };
  return { de: somarDias(h, -29), ate: somarDias(h, 30) };
}

export function useEstadoVistorias() {
  const [qs, setQs] = useSearchParams();
  const legado = qs.get('situacao');
  const etapaQs = qs.get('etapa') ?? (legado ? LEGADO[legado] : null);
  const periodo = (['ontem', 'hoje', 'amanha', '7d', '30d', 'mes', 'pers'].includes(qs.get('periodo') ?? '') ? qs.get('periodo') : '30d') as Periodo;
  const vista = (['tudo', 'imob', 'cidade', 'regiao'].includes(qs.get('vista') ?? '') ? qs.get('vista') : 'tudo') as Vista;
  const est = useMemo(() => {
    const per = intervalo(periodo, qs.get('de'), qs.get('ate'));
    const filtros: FiltrosV = {
      tipo: qs.get('tipo') ?? undefined, vistoriador: qs.get('vist') ?? undefined, imob: qs.get('imob') ?? undefined,
      cidade: qs.get('cidade') ?? undefined, regiao: qs.get('regiao') ?? undefined, busca: qs.get('q') ?? undefined,
      etapa: etapaQs && (ETAPAS_V as string[]).includes(etapaQs) ? (etapaQs as EtapaV) : undefined,
      alerta: (['aguardando_24h', 'prontas', 'parada_app'].includes(qs.get('alerta') ?? '') ? qs.get('alerta') : undefined) as AlertaV | undefined,
    };
    return {
      periodo, vista, ...per, filtros,
      cor: (qs.get('cor') === 'tipo' ? 'tipo' : 'etapa') as 'etapa' | 'tipo',
      // padrão: a tabela; "Por dia" e "Por etapa" (os cartões) ficam no endereço
      agrupar: (qs.get('agrupar') === 'etapa' ? 'etapa' : qs.get('agrupar') === 'dia' ? 'dia' : 'tabela') as 'tabela' | 'dia' | 'etapa',
    };
  }, [qs, periodo, vista, etapaQs]);

  /** Muda chaves do endereço (null/'' apaga). Trocar etapa limpa o alerta e vice-versa. */
  const mudar = useCallback((m: Record<string, string | null | undefined>) => {
    setQs((p) => {
      const n = new URLSearchParams(p);
      const leg = n.get('situacao');
      if (leg && !n.get('etapa') && LEGADO[leg]) n.set('etapa', LEGADO[leg]);
      n.delete('situacao');
      for (const [k, v] of Object.entries(m)) {
        if (v == null || v === '') n.delete(k);
        else n.set(k, v);
      }
      if ('etapa' in m && m.etapa) n.delete('alerta');
      if ('alerta' in m && m.alerta) n.delete('etapa');
      return n;
    }, { replace: true });
  }, [setQs]);

  return { ...est, mudar };
}
