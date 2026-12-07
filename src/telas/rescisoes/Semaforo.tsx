// Semáforo da nota de saúde da rescisão: verde (indo bem), amarelo (atenção) ou vermelho (crítica).
import type { Saude } from './dados';

const LUZ: Record<Saude['faixa'], number> = { critica: 0, atencao: 1, bem: 2, encerrada: -1 };
const ROTULO: Record<Saude['faixa'], string> = { bem: 'verde: indo bem', atencao: 'amarelo: atenção', critica: 'vermelho: crítica', encerrada: 'apagado: encerrada' };
const COR = ['#e5322b', '#f5a623', '#2fb463'];

export function Semaforo({ faixa, tam = 96 }: { faixa: Saude['faixa']; tam?: number }) {
  const acesa = LUZ[faixa];
  return (
    <svg className={`rs-semaforo${tam >= 60 ? ' grande' : ''}`} width={tam * 0.5} height={tam} viewBox="0 0 52 104" role="img" aria-label={`Semáforo ${ROTULO[faixa]}`}>
      <rect x="4" y="2" width="44" height="100" rx="12" fill="#1c2433" />
      {[20, 52, 84].map((cy, i) => (i === acesa
        ? <g key={i}><circle className="rs-luz-halo" cx="26" cy={cy} r="15" fill={COR[i]} opacity=".35" /><circle cx="26" cy={cy} r="12" fill={COR[i]} stroke="#fff" strokeWidth="2.5" /></g>
        : <circle key={i} cx="26" cy={cy} r="11" fill="#4a5568" />))}
    </svg>
  );
}

const ROSTO: Record<Saude['faixa'], { fundo: string; borda: string; traco: string; nome: string }> = {
  bem: { fundo: '#bfe8cf', borda: '#1e8a4c', traco: '#0f5a30', nome: 'feliz: indo bem' },
  atencao: { fundo: '#fbd88a', borda: '#b9770e', traco: '#6e4605', nome: 'séria: atenção' },
  critica: { fundo: '#f6b5b0', borda: '#c0392b', traco: '#7a1d14', nome: 'brava: crítica' },
  encerrada: { fundo: '#e3e7ee', borda: '#9aa5b5', traco: '#5e6b7e', nome: 'neutra: encerrada' },
};

/** Carinha da nota de saúde, para os cartões da lista: feliz (verde), séria (amarela) ou brava (vermelha). */
export function Carinha({ faixa, tam = 48 }: { faixa: Saude['faixa']; tam?: number }) {
  const c = ROSTO[faixa];
  return (
    <svg className={`rs-carinha faixa-${faixa}`} width={tam} height={tam} viewBox="0 0 104 104" role="img" aria-label={`Carinha ${c.nome}`}>
      <circle cx="52" cy="52" r="46" fill={c.fundo} stroke={c.borda} strokeWidth="5" />
      <circle cx="36" cy={faixa === 'critica' ? 46 : 42} r="6.5" fill={c.traco} /><circle cx="68" cy={faixa === 'critica' ? 46 : 42} r="6.5" fill={c.traco} />
      {faixa === 'critica' && <g stroke={c.traco} strokeWidth="5.5" strokeLinecap="round"><line x1="24" y1="30" x2="44" y2="37" /><line x1="80" y1="30" x2="60" y2="37" /></g>}
      {faixa === 'bem' ? <path d="M29 60 Q52 86 75 60" fill="none" stroke={c.traco} strokeWidth="6" strokeLinecap="round" />
        : faixa === 'critica' ? <path d="M30 78 Q52 58 74 78" fill="none" stroke={c.traco} strokeWidth="6" strokeLinecap="round" />
        : <line x1="32" y1="68" x2="72" y2="68" stroke={c.traco} strokeWidth="6" strokeLinecap="round" />}
    </svg>
  );
}
