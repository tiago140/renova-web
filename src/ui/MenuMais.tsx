// Menu "⋯" (uma ação principal à vista, o resto aqui): tabela de Vistorias e, no celular, ambientes da Revisão.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone, type NomeIcone } from './Icone';

/** Item do menu: link (`para`), ação (`ao`) ou só um título de grupo (`titulo`). */
export interface ItemMenu { rotulo: string; ic?: NomeIcone; para?: string; ao?: () => void; titulo?: boolean }

/** Menu "⋯": ao abrir, o foco vai ao primeiro item; setas sobem/descem, Esc fecha e devolve o foco ao ⋯, Tab fecha. */
export function MenuMais({ itens, rotulo = 'Mais ações', className }: { itens: ItemMenu[]; rotulo?: string; className?: string }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  const teclas = (e: React.KeyboardEvent) => {
    if (!aberto) return;
    const its = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []);
    const i = its.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setAberto(false);
      botao.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      its[(i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      its[e.key === 'Home' ? 0 : its.length - 1]?.focus();
    } else if (e.key === 'Tab') setAberto(false);
  };
  if (!itens.length) return null;
  return (
    <div className={`vtt-menu${className ? ` ${className}` : ''}`} ref={ref} onKeyDown={teclas}>
      <button ref={botao} type="button" className="vtt-mais" aria-haspopup="menu" aria-expanded={aberto} aria-label={rotulo} title={rotulo}
        onClick={() => setAberto((v) => !v)}>⋯</button>
      {aberto && (
        <div className="vtt-menu-lista" role="menu">
          {itens.map((i) => i.titulo
            ? <div key={i.rotulo} className="vtt-menu-titulo" role="presentation">{i.rotulo}</div>
            : i.para
            ? <Link key={i.rotulo} role="menuitem" to={i.para} onClick={() => setAberto(false)}>{i.ic && <Icone nome={i.ic} tam={15} />}{i.rotulo}</Link>
            : <button key={i.rotulo} type="button" role="menuitem" onClick={() => { setAberto(false); botao.current?.focus({ preventScroll: true }); i.ao?.(); }}>{i.ic && <Icone nome={i.ic} tam={15} />}{i.rotulo}</button>)}
        </div>
      )}
    </div>
  );
}
