// Peças pequenas de gráfico da tela Vistorias (HTML/CSS, sem biblioteca), no mesmo desenho da Visão geral:
// balão no ponteiro e no foco, legenda com texto, barra empilhada com 2 px de vão e "Ver como tabela".
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { zoomApp } from '../../util';

type Balao = { x: number; y: number; conteudo: ReactNode } | null;
const Ctx = createContext<{ mostrar: (x: number, y: number, c: ReactNode) => void; esconder: () => void }>({ mostrar: () => {}, esconder: () => {} });

export function ProvedorBalao({ children }: { children: ReactNode }) {
  const [b, setB] = useState<Balao>(null);
  const mostrar = useCallback((x: number, y: number, conteudo: ReactNode) => { const z = zoomApp(); setB({ x: x / z, y: y / z, conteudo }); }, []);
  const esconder = useCallback(() => setB(null), []);
  const api = useMemo(() => ({ mostrar, esconder }), [mostrar, esconder]);
  const larg = 260;
  const cima = b ? b.y + 150 > window.innerHeight / zoomApp() : false;
  return (
    <Ctx.Provider value={api}>
      {children}
      {b && (
        <div className="vt-balao" role="tooltip"
          style={{ left: Math.max(8, Math.min(b.x + 14, window.innerWidth / zoomApp() - larg - 8)), top: cima ? b.y - 14 : b.y + 16, transform: cima ? 'translateY(-100%)' : undefined }}>
          {b.conteudo}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useBalao() {
  const { mostrar, esconder } = useContext(Ctx);
  return useCallback((conteudo: () => ReactNode) => ({
    onPointerMove: (e: React.PointerEvent) => mostrar(e.clientX, e.clientY, conteudo()),
    onPointerLeave: esconder,
    onFocus: (e: React.FocusEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); mostrar(r.left + r.width / 2, r.bottom, conteudo()); },
    onBlur: esconder,
  }), [mostrar, esconder]);
}

export function BalaoLinhas({ titulo, linhas, rodape }: { titulo: ReactNode; linhas: { cor?: string; valor: ReactNode; rotulo: ReactNode }[]; rodape?: ReactNode }) {
  return (
    <>
      <div className="vt-balao-tit">{titulo}</div>
      {linhas.map((l, i) => (
        <div key={i} className="vt-balao-linha"><i style={{ background: l.cor ?? 'transparent' }} /><b>{l.valor}</b><span>{l.rotulo}</span></div>
      ))}
      {rodape && <div className="vt-balao-rod">{rodape}</div>}
    </>
  );
}

export interface Parte { chave: string; valor: number; cor: string; rotulo: string }

export function Legenda({ itens }: { itens: { cor: string; rotulo: string; valor?: number; dica?: string }[] }) {
  return (
    <ul className="vt-legenda" aria-label="Legenda">
      {itens.map((i) => <li key={i.rotulo} title={i.dica}><i style={{ background: i.cor }} aria-hidden="true" />{i.rotulo}{i.valor != null && <b>{i.valor}</b>}</li>)}
    </ul>
  );
}

/** Barra horizontal empilhada; largura relativa ao maior grupo (max). */
export function BarraPartes({ partes, max, titulo, classe = 'vt-hbar' }: { partes: Parte[]; max: number; titulo: string; classe?: string }) {
  const balao = useBalao();
  const total = partes.reduce((s, p) => s + p.valor, 0);
  return (
    <div className={classe} style={{ width: max ? `${Math.max(2, (100 * total) / max)}%` : 0 }} aria-hidden="true">
      {partes.filter((p) => p.valor > 0).map((p) => (
        <span key={p.chave} style={{ flexGrow: p.valor, background: p.cor }}
          {...balao(() => <BalaoLinhas titulo={titulo} linhas={[{ cor: p.cor, valor: p.valor, rotulo: p.rotulo }]} rodape={`${Math.round((100 * p.valor) / (total || 1))}% de ${total}`} />)} />
      ))}
    </div>
  );
}

export function VerTabela({ children, rotulo = 'Ver como tabela' }: { children: ReactNode; rotulo?: string }) {
  return (
    <details className="vt-tabela-ver">
      <summary>{rotulo}</summary>
      <div className="card-tabela vt-tabela-caixa">{children}</div>
    </details>
  );
}
