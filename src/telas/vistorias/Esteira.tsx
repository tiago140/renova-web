// Esteira de etapas (Agendada → … → Liberada → Contestação): um cartão por etapa com o total, a tendência contra o
// período anterior e o que pede ação. Tocar no cartão filtra a lista (a "Revisão" é só uma etapa daqui).
import { Icone } from '../../ui/Icone';
import {
  DICA_ETAPA_IMOB, DICA_ETAPA_V, ETAPAS_IMOB, ETAPAS_V, ROTULO_ALERTA, corEtapaV, rotuloEtapa,
  type AlertaV, type EtapaV, type PainelV,
} from '../../dados/painelVistorias';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function Alertas({ p, sel, aoEscolher }: { p: PainelV; sel?: AlertaV; aoEscolher: (a: AlertaV | null) => void }) {
  const itens: { a: AlertaV; cls: string; ic: 'relogio' | 'ok' | 'alerta' }[] = [
    { a: 'aguardando_24h', cls: 'warn', ic: 'relogio' },
    { a: 'prontas', cls: 'ok', ic: 'ok' },
    { a: 'parada_app', cls: 'bad', ic: 'alerta' },
  ];
  return (
    <div className="vt-acoes" role="group" aria-label="Precisa de ação (em qualquer data)">
      {itens.map(({ a, cls, ic }) => {
        const n = p.alertas[a] ?? 0;
        return (
          <button key={a} className={`vt-acao ${cls}${n ? '' : ' zero'}`} aria-pressed={sel === a} disabled={!n && sel !== a}
            onClick={() => aoEscolher(sel === a ? null : a)} title={n ? 'Mostrar só estas (em qualquer data)' : 'Nada agora'}>
            <span className="vt-acao-ic"><Icone nome={ic} tam={16} /></span>
            <b>{n}</b><span>{ROTULO_ALERTA[a]}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Esteira({ p, sel, selAlerta, imob, aoEscolher, aoAlerta }: {
  p: PainelV; sel?: EtapaV; selAlerta?: AlertaV; imob: boolean; aoEscolher: (e: EtapaV | null) => void; aoAlerta?: (a: AlertaV | null) => void;
}) {
  const etapas = imob ? ETAPAS_IMOB : ETAPAS_V;
  // O aviso do cartão é o próprio filtro do alerta (Tiago, 03/11/2026: sem a linha de alertas repetindo os números).
  const flag = (e: EtapaV): { t: string; cls: string; alerta?: AlertaV } | null => {
    if (imob) return null;
    const a = p.alertas;
    if (e === 'agendada' && p.sem_registro) return { t: `${p.sem_registro} sem registro no app`, cls: 'mudo' };
    if (e === 'campo' && a.parada_app) return { t: `${plural(a.parada_app, 'parada', 'paradas')} > 2 dias`, cls: 'bad', alerta: 'parada_app' };
    if (e === 'recebida' && a.aguardando_24h) return { t: `${a.aguardando_24h} há > 24 h`, cls: 'warn', alerta: 'aguardando_24h' };
    if (e === 'revisao' && a.prontas) return { t: `${plural(a.prontas, 'pronta', 'prontas')} p/ liberar`, cls: 'ok', alerta: 'prontas' };
    if (e === 'contestacao' && p.etapas.contestacao) return { t: 'Responder', cls: 'bad' };
    return null;
  };
  return (
    <div className="vt-esteira" style={{ ['--n' as string]: etapas.length }} role="group" aria-label="Etapas — toque para filtrar a lista">
      {etapas.map((e) => {
        const n = p.etapas[e] ?? 0;
        const d = n - (p.anterior[e] ?? 0);
        const f = flag(e);
        return (
          <button key={e} className={`vt-etapa e-${e}${n ? '' : ' vt-vazia'}`} style={{ ['--cor' as string]: corEtapaV(e) }} aria-pressed={sel === e}
            title={(imob ? DICA_ETAPA_IMOB[e] : DICA_ETAPA_V[e]) ?? ''} onClick={() => aoEscolher(sel === e ? null : e)}>
            <span className="vt-etapa-cab"><i aria-hidden="true" />{e === 'contestacao' && <Icone nome="contestacao" tam={14} />}{rotuloEtapa(e, imob)}</span>
            <span className="vt-etapa-num">{n}</span>
            {!imob && (
              <span className="vt-etapa-delta" title="Contra o período anterior de mesmo tamanho">
                {d === 0 ? '= anterior' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} vs. anterior`}
              </span>
            )}
            {f && (f.alerta && aoAlerta
              ? <span role="button" tabIndex={0} className={`vt-etapa-flag ${f.cls} clicavel${selAlerta === f.alerta ? ' sel' : ''}`}
                  title={`${ROTULO_ALERTA[f.alerta]} — mostrar só estas (em qualquer data)`}
                  onClick={(ev) => { ev.stopPropagation(); aoAlerta(selAlerta === f.alerta ? null : f.alerta!); }}
                  onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); aoAlerta(selAlerta === f.alerta ? null : f.alerta!); } }}>
                  {f.t}
                </span>
              : <span className={`vt-etapa-flag ${f.cls}`}>{f.t}</span>)}
          </button>
        );
      })}
    </div>
  );
}
