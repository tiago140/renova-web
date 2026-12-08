// Vistoriador direto na lista de Vistorias (Tiago, 08/12/2026): um clique escolhe e já atribui, igual na Agenda.
// A atribuição grava na agenda (rv_atribuir_vistoriador) e a vistoria aparece no app do vistoriador.
import { useEffect, useRef, useState } from 'react';
import { dados } from '../../dados';
import type { LinhaV } from '../../dados/painelVistorias';
import type { Membro } from '../../dados/tipos';
import { mensagemErro } from '../../util';
import { useAviso, useCarregar } from '../../ui/comum';
import { iniciais } from './rotulos';

export const EVENTO_ATRIBUIDO = 'rv-vistoria-atribuida';

/** Só agendamento ainda sem vistoria no app, não cancelado nem frustrado. */
export function podeAtribuir(l: LinhaV): boolean {
  return l.etapa === 'agendada' && !!l.agenda_id && !l.vistoria_id && !l.cancelada && !l.chave.startsWith('cancelada:');
}

export function SeletorVistoriador({ l, classe }: { l: LinhaV; classe?: string }) {
  const aviso = useAviso();
  const membros = useCarregar(() => dados.membros(), []);
  const [valor, setValor] = useState<string | null>(null); // escolha otimista até a lista reler
  const [salvando, setSalvando] = useState(false);
  const atual = valor ?? (l.vistoriador_email ?? '');
  const lista: Membro[] = membros.dados ?? [];
  const nomeAtual = lista.find((m) => m.email.toLowerCase() === atual)?.nome ?? l.vistoriador;

  async function escolher(email: string) {
    const antes = valor;
    setValor(email);
    setSalvando(true);
    try {
      await dados.atribuirVistoriador(l.agenda_id!, email || null);
      const nome = lista.find((m) => m.email.toLowerCase() === email)?.nome ?? email;
      aviso(email ? `Atribuída a ${nome}. Já aparece no app.` : 'Vistoriador retirado.');
      window.dispatchEvent(new Event(EVENTO_ATRIBUIDO));
    } catch (e) {
      setValor(antes);
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  // Menu próprio (Tiago, 08/12: "muito sensível, abre rápido demais"): abre com uma entrada suave e só aceita clique
  // depois de um instante, para um toque a mais no mesmo lugar não escolher outra pessoa por engano.
  const [aberto, setAberto] = useState(false);
  const [pronto, setPronto] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; sobe: boolean } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const ALTURA = 280;

  function abrir() {
    if (salvando || !membros.dados) return;
    if (aberto) { setAberto(false); return; }
    const r = botao.current!.getBoundingClientRect();
    const sobe = window.innerHeight - r.bottom < ALTURA && r.top > ALTURA;
    setPos({ top: sobe ? r.top - 6 : r.bottom + 6, left: Math.min(r.left, window.innerWidth - 230), sobe });
    setPronto(false);
    setAberto(true);
  }
  useEffect(() => {
    if (!aberto) return;
    const t = window.setTimeout(() => setPronto(true), 320);
    const fora = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    const rolou = () => setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    window.addEventListener('scroll', rolou, true);
    window.addEventListener('resize', rolou);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('scroll', rolou, true);
      window.removeEventListener('resize', rolou);
    };
  }, [aberto]);

  const opcoes: { email: string; nome: string }[] = [
    { email: '', nome: 'Sem vistoriador' },
    ...(atual && !lista.some((m) => m.email.toLowerCase() === atual) ? [{ email: atual, nome: l.vistoriador ?? atual }] : []),
    ...lista.map((m) => ({ email: m.email.toLowerCase(), nome: m.nome })),
  ];

  return (
    <span className={`vt-sel${atual ? '' : ' sem'}${classe ? ` ${classe}` : ''}`} title={atual || 'Escolha o vistoriador'}>
      <span className={`vt-av${atual ? '' : ' sem'}`} aria-hidden="true">{atual && nomeAtual ? iniciais(nomeAtual) : '?'}</span>
      <button ref={botao} type="button" className="vt-sel-bt" disabled={salvando || !membros.dados} aria-haspopup="listbox" aria-expanded={aberto} onClick={abrir}>
        <span>{salvando ? 'Salvando…' : atual ? nomeAtual ?? atual : 'Sem vistoriador'}</span><i aria-hidden="true">▾</i>
      </button>
      {aberto && pos && (
        <div ref={menu} role="listbox" className={`vt-sel-menu${pronto ? ' pronto' : ''}${pos.sobe ? ' sobe' : ''}`}
          style={{ left: pos.left, ...(pos.sobe ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}>
          {opcoes.map((o) => (
            <button key={o.email || 'nenhum'} type="button" role="option" aria-selected={o.email === atual}
              className={`vt-sel-op${o.email === atual ? ' atual' : ''}${o.email ? '' : ' nenhum'}`}
              onClick={() => { if (!pronto) return; setAberto(false); if (o.email !== atual) void escolher(o.email); }}>
              {o.nome}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
