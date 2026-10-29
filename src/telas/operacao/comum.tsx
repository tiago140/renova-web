// Peças pequenas usadas pelas abas da Operação.
import { useMemo, useState, type ReactNode } from 'react';
import { Icone } from '../../ui/Icone';
import { baixarArquivo } from './util';

type CorKpi = 'azul' | 'verde' | 'vermelho' | 'laranja' | 'aviso';
export function Kpi({ valor, rotulo, icone, cor, extra, dica }: {
  valor: number | string; rotulo: string; icone: Parameters<typeof Icone>[0]['nome']; cor?: CorKpi; extra?: string; dica?: string;
}) {
  return (
    <div className={`op-kpi${cor ? ` op-kpi-${cor}` : ''}`} title={dica}>
      <Icone nome={icone} tam={18} />
      <b>{valor}</b>
      <span>{rotulo}</span>
      {extra && <small>{extra}</small>}
    </div>
  );
}

/** Explicação em português simples, ao passar o mouse ou tocar (ⓘ). */
export function Dica({ texto, children }: { texto: string; children?: ReactNode }) {
  return (
    <span className="op-dica" tabIndex={0} title={texto} aria-label={texto}>
      {children}
      <span className="op-dica-i" aria-hidden="true">i</span>
      <span className="op-dica-balao" role="tooltip">{texto}</span>
    </span>
  );
}

export function Medalha({ pos }: { pos: number }) {
  if (pos > 3) return <span className="suave">{pos}º</span>;
  const nome = ['ouro', 'prata', 'bronze'][pos - 1];
  return <span className={`op-medalha op-medalha-${nome}`} title={`${pos}º lugar`} aria-label={`${pos}º lugar`}>{pos}</span>;
}

/** Minigráfico de linha (score por semana). Vazios viram falhas na linha. */
export function Sparkline({ valores, largura = 96, altura = 26, cor = 'var(--azul)' }: { valores: (number | null)[]; largura?: number; altura?: number; cor?: string }) {
  const n = valores.length;
  if (!n || valores.every((v) => v == null)) return <span className="suave mini">—</span>;
  const x = (i: number) => (n === 1 ? largura / 2 : 3 + (i * (largura - 6)) / (n - 1));
  const y = (v: number) => altura - 3 - (Math.max(0, Math.min(100, v)) / 100) * (altura - 6);
  const trechos: string[] = [];
  let atual = '';
  valores.forEach((v, i) => {
    if (v == null) {
      if (atual) trechos.push(atual);
      atual = '';
      return;
    }
    atual += `${atual ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  if (atual) trechos.push(atual);
  const ultimo = [...valores].reverse().find((v) => v != null) as number;
  const iu = valores.lastIndexOf(ultimo);
  return (
    <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={`Score por semana: ${valores.map((v) => v ?? '—').join(', ')}`}>
      <line x1="0" x2={largura} y1={y(50)} y2={y(50)} stroke="#e2e4ee" strokeDasharray="2 3" />
      {trechos.map((d, i) => <path key={i} d={d} fill="none" stroke={cor} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />)}
      <circle cx={x(iu)} cy={y(ultimo)} r="2.6" fill={cor} />
    </svg>
  );
}

/** Ordenação de tabela por coluna (clique no cabeçalho). */
export function useOrdenar<T>(linhas: T[], inicial: { chave: string; desc: boolean }, valores: Record<string, (l: T) => number | string | null | undefined>) {
  const [ordem, setOrdem] = useState(inicial);
  const ordenadas = useMemo(() => {
    const f = valores[ordem.chave];
    if (!f) return linhas;
    return [...linhas].sort((a, b) => {
      const va = f(a), vb = f(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR');
      return ordem.desc ? -c : c;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, ordem]);
  const cab = (chave: string, rotulo: ReactNode, props: { className?: string; dica?: string } = {}) => (
    <th className={props.className} aria-sort={ordem.chave === chave ? (ordem.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="op-ordenar" onClick={() => setOrdem((o) => ({ chave, desc: o.chave === chave ? !o.desc : true }))} title={props.dica}>
        {rotulo}{ordem.chave === chave ? (ordem.desc ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  );
  return { ordenadas, cab };
}

export function BotaoCsv({ nome, gerar, desabilitado }: { nome: string; gerar: () => string; desabilitado?: boolean }) {
  return (
    <button className="btn btn-p" disabled={desabilitado} onClick={() => baixarArquivo(nome, gerar())}>
      <Icone nome="imprimir" tam={16} /> Exportar CSV
    </button>
  );
}

/** Barra de progresso com meta (metas semanais). */
export function Progresso({ valor, meta, rotulo }: { valor: number; meta: number; rotulo?: string }) {
  const pct = meta > 0 ? Math.min(100, (100 * valor) / meta) : 0;
  const cor = pct >= 100 ? 'var(--ok)' : pct >= 60 ? 'var(--azul)' : 'var(--laranja)';
  return (
    <div className="op-prog" role="progressbar" aria-valuemin={0} aria-valuemax={meta} aria-valuenow={valor} aria-label={rotulo}>
      <i style={{ width: `${pct}%`, background: cor }} />
    </div>
  );
}
