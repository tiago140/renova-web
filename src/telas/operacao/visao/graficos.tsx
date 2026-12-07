// Peças de gráfico da Visão geral, feitas à mão (HTML/CSS, sem biblioteca): barra empilhada, colunas empilhadas,
// calendário de calor, legenda e o balão (tooltip). Regras de desenho: skill dataviz (marcas finas, 2 px de vão entre
// partes, ponta arredondada de 4 px, grade em linha fina, legenda sempre que há 2+ séries, balão também no foco).
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { ETAPAS, ROTULO_ETAPA, DICA_ETAPA, type Etapa, type PorEtapa } from '../../../dados/visao';
import { dataLocal, rotuloTipo } from '../../../util';
import { zoomApp } from '../../../util';

// ---------------------------------------------------------------------------
// Cores (tokens em visao.css; aqui só os nomes)
// ---------------------------------------------------------------------------
export const corEtapa = (e: Etapa) => `var(--vg-${e})`;
/** Tipos: 4 primeiros em ordem fixa; o resto vira "Outros" (cinza). */
/** Ordem validada (vizinhos distintos também sob daltonismo): Entrada → Constatação → Saída → Revistoria; cores = as do laudo. */
export const TIPOS_COR = ['ENTRADA', 'CONSTATACAO', 'SAIDA', 'REVISTORIA'] as const;
export const corTipoVg = (t: string) => {
  const i = (TIPOS_COR as readonly string[]).indexOf(t);
  return i < 0 ? 'var(--vg-outro)' : `var(--vg-t${i + 1})`;
};
export const tipoGrupo = (t: string) => ((TIPOS_COR as readonly string[]).includes(t) ? t : 'OUTRO');
export const rotuloTipoVg = (t: string) => (t === 'OUTRO' ? 'Outros' : rotuloTipo(t));

// ---------------------------------------------------------------------------
// Balão (um só por tela; segue o ponteiro e também aparece no foco do teclado)
// ---------------------------------------------------------------------------
type Balao = { x: number; y: number; conteudo: ReactNode } | null;
const BalaoCtx = createContext<{ mostrar: (x: number, y: number, c: ReactNode) => void; esconder: () => void }>({ mostrar: () => {}, esconder: () => {} });

export function ProvedorBalao({ children }: { children: ReactNode }) {
  const [b, setB] = useState<Balao>(null);
  const mostrar = useCallback((x: number, y: number, conteudo: ReactNode) => { const z = zoomApp(); setB({ x: x / z, y: y / z, conteudo }); }, []);
  const esconder = useCallback(() => setB(null), []);
  const api = useMemo(() => ({ mostrar, esconder }), [mostrar, esconder]);
  // mantém o balão dentro da tela
  const larg = 260;
  const esq = b ? Math.max(8, Math.min(b.x + 14, window.innerWidth / zoomApp() - larg - 8)) : 0;
  const topo = b ? (b.y + 160 > window.innerHeight / zoomApp() ? b.y - 14 : b.y + 16) : 0;
  return (
    <BalaoCtx.Provider value={api}>
      {children}
      {b && (
        <div className="vg-balao" role="tooltip" style={{ left: esq, top: topo, transform: b.y + 160 > window.innerHeight / zoomApp() ? 'translateY(-100%)' : undefined }}>
          {b.conteudo}
        </div>
      )}
    </BalaoCtx.Provider>
  );
}

/** Props para um elemento com balão: ponteiro e foco. */
export function useBalao() {
  const { mostrar, esconder } = useContext(BalaoCtx);
  return useCallback(
    (conteudo: () => ReactNode) => ({
      onPointerMove: (e: React.PointerEvent) => mostrar(e.clientX, e.clientY, conteudo()),
      onPointerLeave: esconder,
      onFocus: (e: React.FocusEvent) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        mostrar(r.left + r.width / 2, r.bottom, conteudo());
      },
      onBlur: esconder,
    }),
    [mostrar, esconder],
  );
}

/** Conteúdo padrão do balão: título + linhas "valor  rótulo" com traço da cor. */
export function BalaoLinhas({ titulo, linhas, rodape }: { titulo: ReactNode; linhas: { cor?: string; valor: ReactNode; rotulo: ReactNode }[]; rodape?: ReactNode }) {
  return (
    <>
      <div className="vg-balao-tit">{titulo}</div>
      {linhas.map((l, i) => (
        <div key={i} className="vg-balao-linha">
          {l.cor ? <i style={{ background: l.cor }} /> : <i className="vg-sem-cor" />}
          <b>{l.valor}</b>
          <span>{l.rotulo}</span>
        </div>
      ))}
      {rodape && <div className="vg-balao-rod">{rodape}</div>}
    </>
  );
}

export const linhasEtapas = (c: PorEtapa, so?: Etapa[]) =>
  (so ?? ETAPAS).filter((e) => c[e] > 0).map((e) => ({ cor: corEtapa(e), valor: c[e], rotulo: ROTULO_ETAPA[e] }));

// ---------------------------------------------------------------------------
// Legenda
// ---------------------------------------------------------------------------
export function Legenda({ itens }: { itens: { cor: string; rotulo: string; dica?: string; valor?: number }[] }) {
  return (
    <ul className="vg-legenda" aria-label="Legenda">
      {itens.map((i) => (
        <li key={i.rotulo} title={i.dica}>
          <i style={{ background: i.cor }} aria-hidden="true" />
          {i.rotulo}
          {i.valor != null && <b>{i.valor}</b>}
        </li>
      ))}
    </ul>
  );
}
export const legendaEtapas = (c?: PorEtapa) => ETAPAS.map((e) => ({ cor: corEtapa(e), rotulo: ROTULO_ETAPA[e], dica: DICA_ETAPA[e], valor: c?.[e] }));

// ---------------------------------------------------------------------------
// Barra horizontal empilhada (uma linha do ranking)
// ---------------------------------------------------------------------------
export interface Parte { chave: string; valor: number; cor: string; rotulo: string }
export function BarraEmpilhada({ partes, max, titulo, rotuloTotal = true }: { partes: Parte[]; max: number; titulo: string; rotuloTotal?: boolean }) {
  const balao = useBalao();
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const vis = partes.filter((p) => p.valor > 0);
  return (
    <div className="vg-hbar">
      <div className="vg-hbar-trilho" style={{ width: `${max ? (100 * total) / max : 0}%` }}>
        {vis.map((p) => (
          <span key={p.chave} className="vg-hbar-parte" style={{ flexGrow: p.valor, background: p.cor }}
            {...balao(() => <BalaoLinhas titulo={titulo} linhas={[{ cor: p.cor, valor: p.valor, rotulo: p.rotulo }]} rodape={`${Math.round((100 * p.valor) / total)}% de ${total}`} />)} />
        ))}
      </div>
      {rotuloTotal && <b className="vg-hbar-total">{total}</b>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Colunas empilhadas (dias)
// ---------------------------------------------------------------------------
/** Topo "redondo" do eixo e 3–4 marcas. */
export function escala(max: number): number[] {
  if (max <= 0) return [0, 1];
  const passos = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const passo = passos.find((p) => max / p <= 4) ?? Math.ceil(max / 4);
  const topo = Math.ceil(max / passo) * passo;
  const r: number[] = [];
  for (let v = 0; v <= topo; v += passo) r.push(v);
  return r;
}

export interface Coluna { chave: string; rotulo: string; sub?: string; partes: Parte[]; destaque?: boolean; apagada?: boolean; titulo: string; extra?: ReactNode }
export function ColunasEmpilhadas({ colunas, aoClicar, altura = 170, rotuloAcao }: { colunas: Coluna[]; aoClicar?: (chave: string) => void; altura?: number; rotuloAcao?: string }) {
  const balao = useBalao();
  const max = Math.max(0, ...colunas.map((c) => c.partes.reduce((s, p) => s + p.valor, 0)));
  const marcas = escala(max);
  const topo = marcas[marcas.length - 1] || 1;
  const larga = colunas.length > 16;
  return (
    <div className="vg-rolar">
      <div className="vg-cols" style={{ minWidth: larga ? colunas.length * 26 + 40 : undefined }}>
        <div className="vg-cols-eixo" style={{ height: altura }} aria-hidden="true">
          {marcas.map((m) => <span key={m} style={{ bottom: `${(100 * m) / topo}%` }}>{m}</span>)}
        </div>
        <div className="vg-cols-area">
          <div className="vg-cols-plot" style={{ height: altura }}>
            {marcas.map((m) => <i key={m} className={m === 0 ? 'vg-base' : 'vg-grade'} style={{ bottom: `${(100 * m) / topo}%` }} aria-hidden="true" />)}
            {colunas.map((c) => {
              const total = c.partes.reduce((s, p) => s + p.valor, 0);
              const vis = c.partes.filter((p) => p.valor > 0);
              const Tag = aoClicar ? 'button' : 'div';
              return (
                <Tag key={c.chave} className={`vg-col${c.destaque ? ' vg-col-sel' : ''}${c.apagada ? ' vg-col-apagada' : ''}`}
                  {...(aoClicar ? { type: 'button' as const, onClick: () => aoClicar(c.chave), 'aria-label': `${c.titulo}: ${total} vistorias. ${rotuloAcao ?? ''}` } : {})}
                  {...balao(() => <BalaoLinhas titulo={c.titulo} linhas={vis.map((p) => ({ cor: p.cor, valor: p.valor, rotulo: p.rotulo }))} rodape={<>{c.extra}{total} no total{aoClicar && rotuloAcao ? ` · ${rotuloAcao}` : ''}</>} />)}>
                  <span className="vg-col-pilha" style={{ height: `${(100 * total) / topo}%` }}>
                    {vis.map((p) => <span key={p.chave} style={{ flexGrow: p.valor, background: p.cor }} />)}
                  </span>
                  {total > 0 && !larga && <b className="vg-col-valor" style={{ bottom: `calc(${(100 * total) / topo}% + 2px)` }}>{total}</b>}
                </Tag>
              );
            })}
          </div>
          <div className="vg-cols-x" aria-hidden="true">
            {colunas.map((c) => (
              <span key={c.chave} className={c.destaque ? 'vg-x-sel' : undefined}>
                {c.rotulo}
                {c.sub && <small>{c.sub}</small>}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Calendário de calor (um mês)
// ---------------------------------------------------------------------------
export interface DiaCal { total: number; ocupadas: number; vagas: number; regioes: { regiao: string; ocupadas: number; vagas: number }[]; etapas: PorEtapa }
const NIVEIS = 5;
/** 0 = nada; 1..5 = faixas da escala azul (passos 150 → 550). */
export const nivel = (v: number, max: number) => (v <= 0 || max <= 0 ? 0 : Math.max(1, Math.min(NIVEIS, Math.ceil((NIVEIS * v) / max))));

export function Calendario({ mes, dias, selecionado, de, ate, hoje, aoClicar }: {
  mes: string; dias: Map<string, DiaCal>; selecionado: string | null; de: string; ate: string; hoje: string; aoClicar: (dia: string) => void;
}) {
  const balao = useBalao();
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  const vazioIni = (dataLocal(`${mes}-01`).getDay() + 6) % 7;
  const max = Math.max(0, ...[...dias.values()].map((d) => d.total));
  const celulas: (string | null)[] = [...Array(vazioIni).fill(null), ...Array.from({ length: ultimo }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)];
  while (celulas.length % 7) celulas.push(null);
  const faixa = Array.from({ length: NIVEIS }, (_, i) => Math.ceil(((i + 1) * max) / NIVEIS));
  return (
    <div className="vg-cal-caixa">
      <div className="vg-cal" role="grid" aria-label="Vistorias por dia no mês">
        {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => <span key={d} className="vg-cal-sem" aria-hidden="true">{d}</span>)}
        {celulas.map((d, i) => {
          if (!d) return <span key={`v${i}`} className="vg-cal-vazio" aria-hidden="true" />;
          const x = dias.get(d);
          const n = nivel(x?.total ?? 0, max);
          const pct = x && x.vagas > 0 ? Math.min(100, (100 * x.ocupadas) / x.vagas) : null;
          const cheio = pct != null && pct >= 90;
          return (
            <button key={d} type="button" role="gridcell"
              className={`vg-cal-dia vg-n${n}${d === selecionado ? ' vg-cal-sel' : ''}${d >= de && d <= ate ? ' vg-cal-per' : ''}${d === hoje ? ' vg-cal-hoje' : ''}`}
              onClick={() => aoClicar(d)}
              aria-label={`${Number(d.slice(8))}: ${x?.total ?? 0} vistorias${pct != null ? `, ${Math.round(pct)}% das vagas ocupadas` : ''}. Abrir o quadro do dia`}
              {...balao(() => (
                <BalaoLinhas
                  titulo={dataLocal(d).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}
                  linhas={[
                    { valor: x?.total ?? 0, rotulo: 'vistorias' },
                    ...(x?.regioes ?? []).filter((r) => r.vagas > 0 || r.ocupadas > 0).map((r) => ({
                      valor: `${r.ocupadas}/${r.vagas}`, rotulo: `vagas · ${r.regiao}${r.vagas && r.ocupadas / r.vagas >= 0.9 ? ' (quase lotado)' : ''}`,
                    })),
                  ]}
                  rodape="Clique para ver o quadro do dia"
                />
              ))}>
              <span className="vg-cal-num">{Number(d.slice(8))}</span>
              <b className="vg-cal-total">{x?.total ? x.total : ''}</b>
              {pct != null && (
                <span className="vg-cal-cap" aria-hidden="true">
                  <i style={{ width: `${pct}%` }} className={cheio ? 'vg-cap-cheio' : undefined} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="vg-cal-leg" aria-hidden="true">
        <span>Menos</span>
        {[0, ...faixa].map((v, i) => <i key={i} className={`vg-n${i}`} title={i ? `até ${v}` : 'nenhuma'} />)}
        <span>Mais vistorias</span>
        <span className="vg-cal-leg-cap"><i><b /></i> vagas ocupadas (todas as regiões filtradas)</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chip de etapa (texto + ponto da cor: identidade nunca só pela cor)
// ---------------------------------------------------------------------------
export function ChipEtapa({ e }: { e: Etapa }) {
  return (
    <span className="vg-chip" title={DICA_ETAPA[e]}>
      <i style={{ background: corEtapa(e) }} aria-hidden="true" />
      {ROTULO_ETAPA[e]}
    </span>
  );
}

/** "Ver como tabela": o mesmo dado do gráfico, sem depender de cor nem de passar o mouse. */
export function VerTabela({ children, rotulo = 'Ver como tabela' }: { children: ReactNode; rotulo?: string }) {
  return (
    <details className="vg-tabela-ver">
      <summary>{rotulo}</summary>
      <div className="card-tabela vg-tabela-caixa">{children}</div>
    </details>
  );
}
