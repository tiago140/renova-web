// Botão "Voltar" único do painel: volta para a tela de onde a pessoa veio, passo a passo, até a tela do menu.
//  - Pilha das telas visitadas nesta aba (memória + sessionStorage, que é por aba). A pilha é sempre um caminho
//    simples: abrir de novo uma tela que já está nela corta a pilha até lá (sem voltas em círculo entre duas telas).
//  - Sem tela anterior (link direto, aba nova, depois de recarregar) o Voltar sobe para a tela "mãe" (paiDe).
//  - Dentro do portal (iframe) quem guarda o histórico do navegador é o portal: aqui nenhuma troca de tela cria
//    entrada no histórico (pushState vira replaceState) e cada passo é avisado ao portal (mensagem "painel-pilha"),
//    que cria a entrada dele. Assim o voltar do navegador/Android e o botão Voltar fazem o mesmo caminho, inclusive
//    de volta para a tela do portal de onde o painel foi aberto (marcador "@portal" no fundo da pilha).
import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate, useNavigationType, type NavigateFunction } from 'react-router-dom';
import { EMBUTIDO } from '../config';
import { useConta } from '../conta';
import { Icone } from './Icone';

const CHAVE = 'rv_nav_pilha';
/** Fundo da pilha quando o painel foi aberto por uma tela do portal: "@portal|<nome da tela do portal>". */
const DO_PORTAL = '@portal';
const ehPortal = (c: string | undefined) => !!c && c.startsWith(DO_PORTAL);

// dentro do portal o painel não cria entradas no histórico do navegador (o portal cria as dele, ver acima)
if (EMBUTIDO && typeof window !== 'undefined') {
  try {
    const trocar = History.prototype.replaceState;
    window.history.pushState = function (estado: unknown, t: string, url?: string | URL | null) {
      trocar.call(this, estado, t, url);
    };
  } catch {
    /* navegador sem History */
  }
}

let pilha: string[] = [];
// fora do portal: posição no histórico do navegador de cada tela da pilha (o Voltar volta até ela, mesmo que no meio
// tenham ficado entradas repetidas, ex.: linha clicável com link dentro empilha a mesma tela duas vezes)
let idxs: (number | null)[] = [];
const idxAtual = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;
let iniciada = false;
let esperado: string | null = null; // destino de uma troca de tela feita por aqui (volta / pedido do portal): não empilha
let ultimaChave = '';
let doMenu = false; // a próxima troca de rota veio do menu: a pilha recomeça nela
/** Clique num item do menu (fora do portal; dentro dele o menu é do portal, que manda "painel-ir" com modo menu). */
export function aoClicarMenu() {
  doMenu = true;
}
const rolagem = new Map<string, number>();
const ouvintes = new Set<() => void>();
let versao = 0;

function ler(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(CHAVE) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-50) : [];
  } catch {
    return [];
  }
}

type Tipo = 'PUSH' | 'REPLACE' | 'ATUALIZA' | 'RECUA';

function mudou(c: string, tipo: Tipo, passos = 0) {
  versao++;
  idxs.length = pilha.length;
  if (!EMBUTIDO) idxs[pilha.length - 1] = idxAtual();
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(pilha));
    sessionStorage.setItem(CHAVE + '_idx', JSON.stringify(idxs));
  } catch {
    /* sem armazenamento */
  }
  ouvintes.forEach((f) => f());
  if (EMBUTIDO) {
    try {
      window.parent.postMessage({ rv: 'painel-pilha', caminho: c, pilha, tipo, passos, nome: nomeDe(c) }, window.location.origin);
    } catch {
      /* sem portal */
    }
  }
}

/** Fora do portal: o navegador já criou a entrada; corta as que sobraram para o voltar do navegador seguir a pilha. */
function recuarNavegador(passos: number) {
  if (passos > 0 && !EMBUTIDO && idxAtual() >= passos) window.history.go(-passos);
}

/** Registra a troca de rota (chamado a cada mudança de endereço). */
function registrar(c: string, tipo: 'PUSH' | 'REPLACE' | 'POP') {
  const topo = pilha[pilha.length - 1];
  if (topo && topo !== c && !ehPortal(topo)) rolagem.set(topo, window.scrollY);
  if (!iniciada) {
    iniciada = true;
    const salva = ler();
    pilha = salva.length && salva[salva.length - 1] === c ? salva : [c];
    try {
      const i = JSON.parse(sessionStorage.getItem(CHAVE + '_idx') ?? '[]');
      idxs = pilha.length > 1 && Array.isArray(i) && i.length === pilha.length ? i : [];
    } catch {
      idxs = [];
    }
    esperado = null;
    return mudou(c, 'ATUALIZA');
  }
  if (doMenu) {
    doMenu = false;
    pilha = [c];
    return mudou(c, 'REPLACE');
  }
  if (esperado !== null) {
    const e = esperado;
    esperado = null;
    if (e === c) return mudou(c, tipo === 'PUSH' ? 'REPLACE' : tipo === 'POP' ? 'ATUALIZA' : tipo);
  }
  // a mesma tela já na pilha; tela do menu vale pelo endereço sem filtros (ex.: "Ver na agenda" depois de agendar),
  // menos a tela atual (abrir um detalhe dentro dela, ex.: Visão geral › uma imobiliária, empilha)
  let i = pilha.lastIndexOf(c);
  const exata = i >= 0;
  if (!exata && ehTopo(c)) for (let k = pilha.length - 2; k >= 0 && i < 0; k--) if (!ehPortal(pilha[k]) && rotaDe(pilha[k]!) === rotaDe(c)) i = k;
  if (tipo === 'REPLACE') {
    // substituir pela tela anterior (ex.: "Todas as imobiliárias" num detalhe) = voltar um passo
    if (pilha.length >= 2 && pilha[pilha.length - 2] === c) {
      pilha.pop();
      recuarNavegador(1);
      return mudou(c, 'RECUA', 1);
    }
    pilha[Math.max(0, pilha.length - 1)] = c;
    return mudou(c, 'REPLACE');
  }
  if (c === topo) return mudou(c, 'ATUALIZA');
  if (i >= 0) {
    // tela que já está na pilha: corta até ela (sem voltas em círculo)
    const passos = pilha.length - 1 - i;
    pilha = pilha.slice(0, i + 1);
    pilha[i] = c;
    if (tipo === 'PUSH' && exata) recuarNavegador(passos + 1);
    if (passos === 0) return mudou(c, tipo === 'POP' ? 'ATUALIZA' : 'REPLACE');
    return mudou(c, tipo === 'POP' ? 'ATUALIZA' : 'RECUA', passos);
  }
  pilha.push(c);
  if (pilha.length > 50) pilha = pilha.slice(-50);
  mudou(c, tipo === 'POP' ? 'ATUALIZA' : 'PUSH');
}

/** Telas do menu (topo da navegação): sem Voltar quando abertas pelo menu. */
const TOPO = ['/operacao', '/agenda', '/vistorias', '/correcao', '/imoveis', '/imobiliarias', '/ajustes', '/personalizacao', '/rescisoes', '/orcamentos'];
const rotaDe = (c: string) => c.split('?')[0]!.replace(/(.)\/$/, '$1');
export const ehTopo = (c: string) => TOPO.includes(rotaDe(c));

/** Tela "mãe" de uma rota, para quem chegou direto (sem tela anterior). null = tela do menu. */
export function paiDe(c: string, gestor: boolean): string | null {
  const p = rotaDe(c);
  let m: RegExpExecArray | null;
  if ((m = /^\/vistorias\/([^/]+)\/laudo$/.exec(p))) return `/vistorias/${m[1]}`;
  if (/^\/vistorias\/[^/]+$/.test(p)) return '/vistorias';
  if (/^\/contestacoes\/[^/]+$/.test(p)) return '/vistorias?etapa=contestacao';
  if (/^\/imoveis\/[^/]+$/.test(p)) return '/imoveis';
  if (/^\/agenda\/[^/]+$/.test(p)) return '/agenda';
  if (/^\/rescisoes\/[^/]+\/agendar$/.test(p)) return '/rescisoes';
  if (/^\/imobiliarias\/[^/]+$/.test(p)) return '/imobiliarias';
  if (p === '/operacao/relatorio') return '/operacao?aba=tempos';
  if (p === '/busca' || p === '/pessoas') return gestor ? '/operacao?aba=aovivo' : '/agenda';
  return null;
}

/** Nome curto da tela, para o rótulo "Voltar para …". */
export function nomeDe(c: string): string {
  if (ehPortal(c)) return c.slice(DO_PORTAL.length + 1);
  const p = rotaDe(c);
  if (/^\/vistorias\/[^/]+\/laudo$/.test(p)) return 'o laudo';
  if (/^\/vistorias\/[^/]+$/.test(p)) return 'a vistoria';
  if (/^\/contestacoes\/[^/]+$/.test(p)) return 'a contestação';
  if (/^\/imoveis\/[^/]+$/.test(p)) return 'o imóvel';
  if (p === '/agenda/novo') return 'o agendamento';
  if (/^\/agenda\/[^/]+$/.test(p)) return 'o agendamento';
  if (/^\/rescisoes\/[^/]+\/agendar$/.test(p)) return 'o agendamento da saída';
  if (/^\/imobiliarias\/[^/]+$/.test(p)) return 'a imobiliária';
  if (p === '/operacao/relatorio') return 'o relatório';
  return ({ '/vistorias': 'Vistorias', '/correcao': 'Correção', '/agenda': 'Agenda', '/imoveis': 'Imóveis', '/imobiliarias': 'Imobiliárias', '/rescisoes': 'Rescisões', '/orcamentos': 'Pré-orçamentos',
    '/operacao': 'Operação', '/ajustes': 'Ajustes', '/personalizacao': 'Personalização do laudo', '/busca': 'a busca' } as Record<string, string>)[p] ?? '';
}

function restaurarRolagem(c: string) {
  const y = rolagem.get(c);
  if (!y) return;
  // a tela pode ainda estar carregando: tenta por alguns instantes até a página ter altura
  let n = 0;
  const t = setInterval(() => {
    if (document.documentElement.scrollHeight >= y + window.innerHeight - 4 || ++n > 25) {
      clearInterval(t);
      window.scrollTo(0, y);
    }
  }, 80);
}

function irPara(navegar: NavigateFunction, atual: string, destino: string) {
  if (destino === atual) return;
  esperado = destino;
  navegar(destino, { replace: true });
  restaurarRolagem(destino);
}

/** Pedido do portal (mensagem "painel-ir"): menu (pilha recomeça), tela do portal (marca de onde veio) ou volta. */
export function irDoPortal(navegar: NavigateFunction, atual: string, d: { caminho: string; modo?: unknown; pilha?: unknown; origem?: unknown }) {
  const c = d.caminho;
  if (d.modo === 'volta' && Array.isArray(d.pilha) && d.pilha.length && d.pilha.every((x) => typeof x === 'string') && d.pilha[d.pilha.length - 1] === c) pilha = d.pilha.slice(-50) as string[];
  else if (d.modo === 'portal') pilha = [`${DO_PORTAL}|${typeof d.origem === 'string' ? d.origem.slice(0, 60) : ''}`, c];
  else if (d.modo === 'volta' || d.modo === 'menu') pilha = [c];
  else {
    // pedido antigo, sem modo: navegação comum
    navegar(c);
    return;
  }
  iniciada = true;
  if (c === atual) mudou(c, 'ATUALIZA');
  else irPara(navegar, atual, c);
}

/** Volta um passo (botão Voltar, "Cancelar", ou o portal pedindo com "painel-voltar"). */
export function voltarPasso(navegar: NavigateFunction, atual: string, gestor: boolean, para?: string | null, local = false) {
  const ant = pilha.length >= 2 ? pilha[pilha.length - 2]! : null;
  if (ant && EMBUTIDO && !local) {
    // dentro do portal: o portal volta a entrada do histórico dele (e devolve a tela anterior, do painel ou dele)
    window.parent.postMessage({ rv: 'portal-voltar', local: !ehPortal(ant) }, window.location.origin);
    return;
  }
  if (ant && !ehPortal(ant)) {
    rolagem.set(atual, window.scrollY);
    const ia = idxs[pilha.length - 2], ic = idxAtual();
    if (!EMBUTIDO && typeof ia === 'number' && ia < ic) {
      // fora do portal a pilha acompanha o histórico do navegador: volta nele (sem entrada repetida)
      esperado = ant;
      pilha.pop();
      navegar(ia - ic);
      restaurarRolagem(ant);
      return;
    }
    pilha.pop();
    irPara(navegar, atual, ant);
    return;
  }
  const pai = para ?? paiDe(atual, gestor);
  if (pai && pai !== atual) {
    pilha = [pai];
    irPara(navegar, atual, pai);
    return;
  }
  if (EMBUTIDO) window.parent.postMessage({ rv: 'portal-voltar', local: false }, window.location.origin);
}

const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};

/** Acompanha as trocas de rota (fica em Interno, vale para todas as telas, inclusive o laudo para imprimir). */
export function Navegacao() {
  const local = useLocation();
  const tipo = useNavigationType();
  useEffect(() => {
    if (local.key === ultimaChave) return;
    ultimaChave = local.key;
    registrar(local.pathname + local.search, tipo);
  }, [local.key, local.pathname, local.search, tipo]);
  return null;
}

/** Estado do Voltar desta tela: se aparece, para onde vai e a ação. */
export function useVoltar(para?: string | null) {
  useSyncExternalStore(assinar, () => versao);
  const local = useLocation();
  const navegar = useNavigate();
  const conta = useConta();
  const atual = local.pathname + local.search;
  const ant = pilha.length >= 2 && pilha[pilha.length - 1] === atual ? pilha[pilha.length - 2]! : null;
  const pai = ant ? null : para ?? paiDe(atual, conta.gestor);
  const destino = ant ?? (pai && pai !== atual ? pai : null);
  return {
    pode: !!destino,
    nome: destino ? nomeDe(destino) : '',
    voltar: () => voltarPasso(navegar, atual, conta.gestor, para),
  };
}

/** Botão "← Voltar" (mesmo estilo em todas as telas; some nas telas do menu abertas pelo menu). */
export function BotaoVoltar({ para, className = 'btn btn-voltar nao-imprimir' }: { para?: string | null; className?: string }) {
  const v = useVoltar(para);
  if (!v.pode) return null;
  return (
    <button type="button" className={className} onClick={v.voltar} title={v.nome ? `Voltar para ${v.nome}` : 'Voltar para a tela anterior'}>
      <Icone nome="voltar" tam={16} />Voltar{v.nome ? <span className="so-desk">para {v.nome}</span> : null}
    </button>
  );
}
