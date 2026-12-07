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
