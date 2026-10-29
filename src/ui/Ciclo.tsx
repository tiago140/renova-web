// Código RV e linha do ciclo da vistoria (Agendada → … → Liberada → Devolvida ao portal).
import { copiar, useAviso } from './comum';
import { Icone } from './Icone';

export function CodigoRV({ c, grande }: { c?: string | null; grande?: boolean }) {
  const aviso = useAviso();
  if (!c) return null;
  return (
    <button type="button" className={`codigo-rv${grande ? ' grande' : ''}`} title="Copiar o código" onClick={async (e) => { e.preventDefault(); e.stopPropagation(); aviso((await copiar(c)) ? `Código ${c} copiado.` : c); }}>
      {c}
    </button>
  );
}

export type Etapa = 'agendada' | 'no_app' | 'concluida' | 'em_revisao' | 'liberada' | 'devolvida';
const ORDEM: Etapa[] = ['agendada', 'no_app', 'concluida', 'em_revisao', 'liberada', 'devolvida'];

/** Etapa a partir do que se sabe: situação da revisão (rv_revisoes), se a vistoria existe e se já tem vistoriador. */
export function etapaDe(x: { situacao?: string | null; temVistoria?: boolean; vist?: string | null }): Etapa {
  if (x.situacao && x.situacao !== 'em_revisao') return 'liberada';
  if (x.situacao === 'em_revisao') return 'em_revisao';
  if (x.temVistoria) return 'concluida';
  return x.vist ? 'no_app' : 'agendada';
}

export function Ciclo({ etapa, liberadaIa, rescisao }: { etapa: Etapa; liberadaIa?: boolean; rescisao?: boolean }) {
  const passos: [Etapa, string][] = [
    ['agendada', 'Agendada'],
    ['no_app', 'No app do vistoriador'],
    ['concluida', 'Concluída no app'],
    ['em_revisao', 'Em revisão'],
    ['liberada', liberadaIa ? 'Liberada pela IA' : 'Liberada'],
    ...(rescisao ? ([['devolvida', 'Devolvida ao portal']] as [Etapa, string][]) : []),
  ];
  const atual = ORDEM.indexOf(etapa);
  return (
    <ol className="ciclo" aria-label="Andamento">
      {passos.map(([k, t]) => {
        const i = ORDEM.indexOf(k);
        const est = i < atual ? 'feito' : i === atual ? 'atual' : 'futuro';
        return (
          <li key={k} className={est} aria-current={est === 'atual' ? 'step' : undefined}>
            <span className="bolinha">{est === 'feito' || (est === 'atual' && k !== 'agendada' && (k === 'liberada' || k === 'devolvida')) ? <Icone nome="ok" tam={12} /> : null}</span>
            <span className="rot">{t}</span>
          </li>
        );
      })}
    </ol>
  );
}
