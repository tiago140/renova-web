import { createContext, useCallback, useContext, useEffect, useRef, useState, type PointerEvent as EventoPonteiro, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icone } from './Icone';
import { mensagemErro } from '../util';

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="carregando" role="status">
      <div className="giro" />
      <span>{texto}</span>
    </div>
  );
}

export function Erro({ erro, tentar }: { erro: unknown; tentar?: () => void }) {
  return (
    <div className="aviso aviso-erro" role="alert">
      <Icone nome="alerta" />
      <div className="cresce">{mensagemErro(erro)}</div>
      {tentar && <button className="btn btn-p" onClick={tentar}>Tentar de novo</button>}
    </div>
  );
}

export function Vazio({ texto, icone = 'info', children }: { texto: string; icone?: Parameters<typeof Icone>[0]['nome']; children?: ReactNode }) {
  return (
    <div className="vazio">
      <Icone nome={icone} tam={36} />
      <div>{texto}</div>
      {children && <div style={{ marginTop: 12 }}>{children}</div>}
    </div>
  );
}

/**
 * Carrega dados assíncronos com estado de carregando/erro e função para recarregar.
 * Uma recarga que falha (atualização automática, "Atualizar", depois de salvar) mantém os dados que já estavam
 * na tela junto com o erro: use <FalhaAtualizar> para a faixa e <Erro> só quando ainda não há dados.
 * `identidade` = as dependências que dizem QUAIS dados são (sem o relógio da atualização automática); se ela
 * mudou (outra vistoria, outra busca), um erro não mantém os dados antigos. Padrão: todas as dependências.
 */
export function useCarregar<T>(fn: () => Promise<T>, deps: unknown[], identidade: unknown[] = deps, opcoes?: { aoVivo?: number }) {
  const [estado, setEstado] = useState<{ dados?: T; erro?: unknown; carregando: boolean }>({ carregando: true });
  const [versao, setVersao] = useState(0);
  const idDados = useRef<unknown[] | null>(null);
  const silencioso = useRef(false);
  // "Ao vivo" (Tiago, 27/11/2026: "tudo precisa ficar on-line"): relê sozinho, sem piscar a tela, a cada N ms com a aba
  // aberta e logo que a pessoa volta para a aba/janela.
  const aoVivo = opcoes?.aoVivo ?? 0;
  useEffect(() => {
    if (!aoVivo) return;
    let ultima = Date.now();
    const reler = () => {
      if (document.visibilityState !== 'visible' || Date.now() - ultima < 3000) return;
      ultima = Date.now();
      silencioso.current = true;
      setVersao((v) => v + 1);
    };
    const t = window.setInterval(reler, aoVivo);
    document.addEventListener('visibilitychange', reler);
    window.addEventListener('focus', reler);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', reler); window.removeEventListener('focus', reler); };
  }, [aoVivo]);
  useEffect(() => {
    let vivo = true;
    const id = identidade;
    const quieto = silencioso.current;
    silencioso.current = false;
    if (!quieto) setEstado((e) => ({ dados: e.dados, carregando: true }));
    fn().then(
      (dados) => {
        if (!vivo) return;
        idDados.current = id;
        setEstado({ dados, carregando: false });
      },
      (erro) => {
        if (!vivo) return;
        const mesmos = !!idDados.current && idDados.current.length === id.length && idDados.current.every((x, i) => Object.is(x, id[i]));
        if (!mesmos) idDados.current = null;
        setEstado((e) => ({ dados: mesmos ? e.dados : undefined, erro, carregando: false }));
      },
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, versao]);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  return { ...estado, recarregar };
}

/** Faixa discreta quando uma recarga falhou mas os dados anteriores continuam na tela. */
export function FalhaAtualizar({ erro, dados, tentar }: { erro: unknown; dados: unknown; tentar?: () => void }) {
  if (!erro || dados === undefined || dados === null) return null;
  return (
    <div className="aviso falha-atualizar" role="status" title={mensagemErro(erro)}>
      <Icone nome="alerta" tam={16} />
      <span className="cresce">Não foi possível atualizar · os dados abaixo podem estar desatualizados.</span>
      {tentar && <button className="btn btn-p" onClick={tentar}>Tentar de novo</button>}
    </div>
  );
}

export function useMidia(consulta: string) {
  const [bate, setBate] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const f = () => setBate(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta]);
  return bate;
}
export const useCelular = () => useMidia('(max-width: 860px)');

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Janela por cima da tela. Fecha no ×, nos botões do rodapé, com Esc e clicando fora — exceto:
 *  - `sujo` (tem texto digitado e não salvo): clicar fora não fecha e Esc pergunta antes de descartar;
 *  - `fixo` (ex.: senha que aparece uma vez só): só fecha pelos botões, nem Esc nem clique fora.
 * O foco entra na janela, o Tab circula dentro dela e, ao fechar, volta para quem a abriu.
 */
export function Modal({ titulo, aoFechar, children, rodape, largura, sujo, fixo }: { titulo: string; aoFechar: () => void; children: ReactNode; rodape?: ReactNode; largura?: number; sujo?: boolean; fixo?: boolean }) {
  const caixa = useRef<HTMLDivElement>(null);
  // quem abriu: lido no primeiro desenho, antes de um autoFocus de dentro da janela tomar o foco
  const [quemAbriu] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const atual = useRef({ aoFechar, sujo, fixo });
  atual.current = { aoFechar, sujo, fixo };
  const tentarFechar = useCallback((origem: 'fora' | 'esc') => {
    const { aoFechar: fechar, sujo: s, fixo: f } = atual.current;
    if (f) return;
    if (s && (origem === 'fora' || !confirm('Fechar e descartar o que foi digitado?'))) return;
    fechar();
  }, []);
  useEffect(() => {
    const el = caixa.current;
    if (el && !el.contains(document.activeElement)) el.focus();
    const tecla = (e: KeyboardEvent) => {
      if (!el || !el.isConnected) return;
      // só a janela de cima responde (uma janela aberta de dentro de outra)
      const todas = document.querySelectorAll('.modal[role="dialog"]');
      if (todas[todas.length - 1] !== el) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        tentarFechar('esc');
      } else if (e.key === 'Tab') {
        const fs = Array.from(el.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((x) => x.offsetParent !== null);
        if (!fs.length) return e.preventDefault();
        const [prim, ult] = [fs[0]!, fs[fs.length - 1]!];
        if (e.shiftKey && (document.activeElement === prim || document.activeElement === el)) {
          e.preventDefault();
          ult.focus();
        } else if (!e.shiftKey && document.activeElement === ult) {
          e.preventDefault();
          prim.focus();
        } else if (!el.contains(document.activeElement)) {
          e.preventDefault();
          prim.focus();
        }
      }
    };
    window.addEventListener('keydown', tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
      // devolve o foco só se a janela fechou de fato (e não se o efeito apenas rodou de novo)
      setTimeout(() => {
        if (!el?.isConnected && quemAbriu?.isConnected) quemAbriu.focus();
      }, 0);
    };
  }, [tentarFechar, quemAbriu]);
  // No <body>, fora da pilha de camadas de quem abriu: nada da tela (bolinhas das etapas, barras fixas) fica por cima.
  return createPortal(
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && tentarFechar('fora')}>
      <div ref={caixa} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-label={titulo} style={largura ? { width: `min(${largura}px, 100%)` } : undefined}>
        <div className="modal-cab">
          <h2>{titulo}</h2>
          <button className="btn btn-fantasma btn-icone" onClick={() => (atual.current.fixo ? aoFechar() : tentarFechar('esc'))} aria-label="Fechar"><Icone nome="fechar" /></button>
        </div>
        <div className="modal-corpo">{children}</div>
        {rodape && <div className="modal-rodape">{rodape}</div>}
      </div>
    </div>,
    document.body,
  );
}

export interface FotoVer {
  url: string;
  legenda?: string;
  video?: boolean;
  /** Vídeo: URL pedida só quando ele é aberto (assinada na hora, 1 h). Sem isso, vale `url`. Egress (30/10/2026):
   *  nenhum vídeo baixa ao abrir a página, só quando alguém dá o play. */
  carregar?: () => Promise<string>;
}

/** URL do item do visualizador: a que veio, ou a pedida agora (vídeo sob demanda), lembrada enquanto ele está aberto. */
function useUrlSobDemanda(f: FotoVer | undefined) {
  const [urls, setUrls] = useState<Map<FotoVer, string>>(new Map());
  const [erro, setErro] = useState<string | null>(null);
  const pronta = f ? (f.url || urls.get(f) || '') : '';
  useEffect(() => {
    if (!f || f.url || urls.has(f) || !f.carregar) return;
    let vivo = true;
    setErro(null);
    f.carregar().then(
      (u) => vivo && setUrls((m) => new Map(m).set(f, u)),
      (e) => vivo && setErro(e instanceof Error ? e.message : 'Não foi possível abrir o vídeo.'),
    );
    return () => { vivo = false; };
  }, [f, urls]);
  const obter = useCallback(async () => (f ? f.url || urls.get(f) || (f.carregar ? await f.carregar() : '') : ''), [f, urls]);
  return { url: pronta, erro, obter };
}

/** Visualizador de fotos em tela cheia (29/10/2026).
 * Zoom (roda do mouse, pinça, duplo clique/toque, botões + e −), arrastar a foto ampliada, girar, miniaturas,
 * baixar, tela cheia e teclado (← → navegam, + − zoom, 0 volta ao tamanho, R gira, F tela cheia, Esc fecha).
 * Sem zoom, deslizar para o lado troca de foto. A foto sempre aparece inteira (sem recorte). */
export function Visualizador({ fotos, inicio, aoFechar }: { fotos: FotoVer[]; inicio: number; aoFechar: () => void }) {
  const [i, setI] = useState(inicio);
  const [esc, setEsc] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [rot, setRot] = useState(0);
  const [miniaturas, setMiniaturas] = useState(fotos.length > 1);
  const palco = useRef<HTMLDivElement | null>(null);
  const raiz = useRef<HTMLDivElement | null>(null);
  const toques = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<{ dist?: number; esc0?: number; ini?: { x: number; y: number }; pos0?: { x: number; y: number }; arrastou?: boolean; t?: number } | null>(null);
  const ultimoToque = useRef(0);
  const MAX = 6;
  const zerar = useCallback(() => { setEsc(1); setPos({ x: 0, y: 0 }); }, []);
  const ir = useCallback((d: number) => { setI((x) => (x + d + fotos.length) % fotos.length); setEsc(1); setPos({ x: 0, y: 0 }); setRot(0); }, [fotos.length]);
  const zoom = useCallback((fator: number, cx?: number, cy?: number) => {
    setEsc((e0) => {
      const e1 = Math.min(MAX, Math.max(1, e0 * fator));
      if (e1 === 1) { setPos({ x: 0, y: 0 }); return 1; }
      const r = palco.current?.getBoundingClientRect();
      if (r && cx != null && cy != null) {
        const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);
        setPos((p) => ({ x: ox - ((ox - p.x) * e1) / e0, y: oy - ((oy - p.y) * e1) / e0 }));
      }
      return e1;
    });
  }, []);
  const telaCheia = useCallback(() => {
    const el = raiz.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else el.requestFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (!document.fullscreenElement) aoFechar(); return; }
      if (e.key === 'ArrowLeft') ir(-1);
      else if (e.key === 'ArrowRight') ir(1);
      else if (e.key === '+' || e.key === '=') zoom(1.4);
      else if (e.key === '-') zoom(1 / 1.4);
      else if (e.key === '0') zerar();
      else if (e.key === 'r' || e.key === 'R') setRot((r) => (r + 90) % 360);
      else if (e.key === 'f' || e.key === 'F') telaCheia();
    };
    window.addEventListener('keydown', f);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', f);
      document.body.style.overflow = '';
    };
  }, [aoFechar, ir, zoom, zerar, telaCheia]);
  // pré-carrega a anterior e a próxima
  useEffect(() => {
    [i - 1, i + 1].forEach((k) => { const g = fotos[(k + fotos.length) % fotos.length]; if (g && !g.video) { const im = new Image(); im.src = g.url; } });
  }, [i, fotos]);
  // a miniatura atual fica à vista
  useEffect(() => { document.getElementById(`vis-m-${i}`)?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [i]);

  const f = fotos[i];
  const sob = useUrlSobDemanda(f);
  if (!f) return null;
  const urlAtual = sob.url;

  const baixar = async () => {
    let alvo = urlAtual;
    try {
      alvo = alvo || (await sob.obter());
      if (!alvo) return;
      const r = await fetch(alvo);
      const b = await r.blob();
      const u = URL.createObjectURL(b);
      const a = document.createElement('a');
      a.href = u;
      a.download = `${(f.legenda || 'foto').replace(/[^\p{L}\p{N} #._-]+/gu, '').trim().slice(0, 80) || 'foto'}${b.type.includes('png') ? '.png' : f.video ? '.mp4' : '.jpg'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 30_000);
    } catch {
      if (alvo) window.open(alvo, '_blank', 'noopener');
    }
  };

  const onDown = (e: EventoPonteiro) => {
    if (f.video) return;
    // seta (anterior/próxima) é botão dentro do palco: sem isso o palco capturava o ponteiro e o clique não chegava nela
    if ((e.target as HTMLElement).closest?.('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...toques.current.values()];
    if (pts.length === 2) {
      gesto.current = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), esc0: esc };
    } else if (pts.length === 1) {
      gesto.current = { ini: { x: e.clientX, y: e.clientY }, pos0: pos, arrastou: false, t: Date.now() };
    }
  };
  const onMove = (e: EventoPonteiro) => {
    if (!toques.current.has(e.pointerId)) return;
    toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...toques.current.values()];
    const g = gesto.current;
    if (!g) return;
    if (pts.length === 2 && g.dist && g.esc0) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const e1 = Math.min(MAX, Math.max(1, (g.esc0 * d) / g.dist));
      setEsc(e1);
      if (e1 === 1) setPos({ x: 0, y: 0 });
    } else if (pts.length === 1 && g.ini && g.pos0) {
      const dx = e.clientX - g.ini.x, dy = e.clientY - g.ini.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.arrastou = true;
      if (esc > 1) setPos({ x: g.pos0.x + dx, y: g.pos0.y + dy });
    }
  };
  const onUp = (e: EventoPonteiro) => {
    const g = gesto.current;
    const tinha = toques.current.size;
    toques.current.delete(e.pointerId);
    if (tinha === 1 && g?.ini) {
      const dx = e.clientX - g.ini.x;
      if (esc === 1 && Math.abs(dx) > 60 && fotos.length > 1) ir(dx < 0 ? 1 : -1);
      else if (!g.arrastou && e.pointerType !== 'mouse') {
        const agora = Date.now();
        if (agora - ultimoToque.current < 300) { if (esc > 1) zerar(); else zoom(2.5, e.clientX, e.clientY); ultimoToque.current = 0; }
        else ultimoToque.current = agora;
      }
    }
    if (toques.current.size === 0) gesto.current = null;
  };

  return (
    <div ref={raiz} className="lightbox" role="dialog" aria-modal="true" aria-label="Visualizador de fotos">
      <div className="lightbox-topo">
        <span className="cresce vis-leg">{f.legenda ? <b>{f.legenda}</b> : null}<small>{i + 1} de {fotos.length}</small></span>
        {!f.video && (
          <span className="vis-ferr" role="group" aria-label="Zoom">
            <button onClick={() => zoom(1 / 1.4)} disabled={esc <= 1} aria-label="Diminuir" title="Diminuir (−)">−</button>
            <button className="vis-pct" onClick={zerar} title="Tamanho da tela (0)">{Math.round(esc * 100)}%</button>
            <button onClick={() => zoom(1.4)} disabled={esc >= MAX} aria-label="Aumentar" title="Aumentar (+)">+</button>
            <button onClick={() => setRot((r) => (r + 90) % 360)} aria-label="Girar" title="Girar (R)">⟳</button>
          </span>
        )}
        <button onClick={baixar} aria-label="Baixar a foto" title="Baixar"><Icone nome="baixo" /></button>
        <button onClick={telaCheia} aria-label="Tela cheia" title="Tela cheia (F)" className="vis-so-desk">⛶</button>
        {fotos.length > 1 && <button onClick={() => setMiniaturas((m) => !m)} aria-pressed={miniaturas} aria-label="Miniaturas" title="Miniaturas" className="vis-so-desk"><Icone nome="foto" /></button>}
        <button onClick={aoFechar} aria-label="Fechar" title="Fechar (Esc)"><Icone nome="fechar" /></button>
      </div>
      <div
        ref={palco}
        className={`lightbox-img${esc > 1 ? ' ampliada' : ''}`}
        onWheel={(e) => { if (f.video) return; zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={(e) => { if (f.video) return; if (esc > 1) zerar(); else zoom(2.5, e.clientX, e.clientY); }}
        // clique fora da foto NÃO fecha (fechava sem querer ao clicar do lado); fecha pelo X ou Esc
      >
        {f.video ? (
          urlAtual
            // só aqui o vídeo baixa: o clique abriu o visualizador; playsInline para o celular não abrir o player do sistema
            ? <video key={urlAtual} src={urlAtual} controls autoPlay playsInline preload="none" />
            : <div className="vis-carregando" role="status">{sob.erro ?? 'Abrindo o vídeo…'}</div>
        ) : (
          <img
            key={f.url}
            src={f.url}
            alt={f.legenda ?? 'Foto'}
            draggable={false}
            style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${esc}) rotate(${rot}deg)` }}
          />
        )}
        {fotos.length > 1 && (
          <>
            <button className="lightbox-nav ant" onClick={(e) => { e.stopPropagation(); ir(-1); }} aria-label="Foto anterior"><Icone nome="voltar" /></button>
            <button className="lightbox-nav prox" onClick={(e) => { e.stopPropagation(); ir(1); }} aria-label="Próxima foto"><Icone nome="avancar" /></button>
          </>
        )}
      </div>
      {miniaturas && fotos.length > 1 && (
        <div className="vis-minis" role="listbox" aria-label="Fotos">
          {fotos.map((g, k) => (
            <button key={k} id={`vis-m-${k}`} role="option" aria-selected={k === i} className={k === i ? 'on' : ''} onClick={() => { setI(k); zerar(); setRot(0); }} title={g.legenda}>
              {g.video ? <span>▶</span> : <img src={g.url} alt="" loading="lazy" />}
            </button>
          ))}
        </div>
      )}
      <div className="vis-dica">Roda do mouse ou pinça para ampliar · arraste para mover · duplo clique volta</div>
    </div>
  );
}

// ---------- avisos rápidos ----------
type Aviso = { texto: string; erro?: boolean; id: number };
const AvisoCtx = createContext<(texto: string, erro?: boolean) => void>(() => {});
export const useAviso = () => useContext(AvisoCtx);
export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const mostrar = useCallback((texto: string, erro = false) => {
    const id = Date.now();
    setAviso({ texto, erro, id });
    setTimeout(() => setAviso((a) => (a?.id === id ? null : a)), erro ? 6000 : 3000);
  }, []);
  return (
    <AvisoCtx.Provider value={mostrar}>
      {children}
      {aviso && <div className={`toast${aviso.erro ? ' erro' : ''}`} role="status">{aviso.texto}</div>}
    </AvisoCtx.Provider>
  );
}

export async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = texto;
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
}
