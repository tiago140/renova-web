import { AlertaAlteracoesExternas } from './AlertaAlteracoesExternas';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useConta } from '../conta';
import { EMBUTIDO, PORTAL } from '../config';
import { Icone } from './Icone';
import { IconePortal, type NomeIconePortal } from './IconePortal';
import { BotaoVoltar, aoClicarMenu } from './navegacao';
import { irNoPortal, usePodeNoPortal } from './portal';

/*
 * Estrutura do portal Gestão Renova (barra superior marinho + menu lateral), para o painel ser
 * "Operação vistorias" dentro do portal, e não um sistema à parte.
 *  - Dentro do portal (iframe da tela #painelv): o portal desenha barra e menu; aqui só o conteúdo
 *    (no celular, uma faixa de abas das seções). O menu do portal recebe as seções por postMessage.
 *  - Aberto direto (modo demonstração): a mesma barra e o mesmo menu do portal, com as quatro entradas
 *    Portal · Operação vistorias · Comparativo · Universidade.
 */

export interface ItemMenu {
  para: string;
  nome: string;
  icone: NomeIconePortal;
}

// Rescisões voltou ao menu (05/12/2026): o módulo novo (visão geral, ficha, cálculo) fica no painel.
// Dentro do portal quem desenha o menu é o portal (menu único, ver MENU_UNICO.md); estes menus valem para o modo demonstração.
// Mesmos nomes, ícones e ordem do menu único do portal (gestao/app.js › NAV), só com as telas do painel.
export const MENU_GESTOR: ItemMenu[] = [
  // Hoje
  { para: '/operacao?aba=aovivo', nome: 'Operação', icone: 'map' },
  { para: '/agenda', nome: 'Agenda', icone: 'calendar' },
  { para: '/avulsas', nome: 'Vistorias avulsas', icone: 'calendar' },
  // Vistorias: uma entrada só (Lista, Revisão/correções, Laudos e Contestações são etapas da mesma tela)
  { para: '/vistorias', nome: 'Vistorias', icone: 'list-check' },
  { para: '/correcao', nome: 'Correção', icone: 'file-check' },
  { para: '/contestacoes', nome: 'Contestações', icone: 'message-report' },
  { para: '/rescisoes', nome: 'Rescisões', icone: 'key' },
  // Clientes
  { para: '/imobiliarias', nome: 'Imobiliárias', icone: 'building-community' },
  { para: '/imoveis', nome: 'Imóveis', icone: 'home' },
  { para: '/crm', nome: 'CRM', icone: 'target' },
  // Equipe ("Mapa ao vivo" saiu: era a mesma tela da Operação; "Ranking" e "Visão geral" saíram: o portal tem um
  // ranking só e Relatórios › Indicadores › Operação, que abrem /operacao?aba=ranking e ?aba=visao — as rotas continuam)
  { para: '/operacao?aba=metas', nome: 'Metas', icone: 'flag' },
  // Relatórios
  { para: '/indicadores', nome: 'Indicadores', icone: 'trophy' },
  { para: '/inteligencia', nome: 'Inteligência de dados', icone: 'chart-pie' },
  // Configurações
  { para: '/ajustes', nome: 'Ajustes das vistorias', icone: 'adjustments' },
];
// Tela simplificada (MODO_SIMPLES em config.ts): o dia a dia sem gráficos nem financeiro — mesmo menu do portal (NAV.gSimples)
export const MENU_SIMPLES: ItemMenu[] = [
  { para: '/agenda', nome: 'Agenda', icone: 'calendar' },
  { para: '/vistorias', nome: 'Vistorias', icone: 'list-check' },
  { para: '/correcao', nome: 'Correção', icone: 'file-check' },
  { para: '/contestacoes', nome: 'Contestações', icone: 'message-report' },
  { para: '/imobiliarias', nome: 'Imobiliárias', icone: 'building-community' },
];
export const MENU_IMOB: ItemMenu[] = [
  // uma entrada só: a lista e a agenda são abas da mesma tela (AbasMinhasVistorias)
  { para: '/vistorias', nome: 'Minhas vistorias', icone: 'list-check' },
  { para: '/contestacoes', nome: 'Contestações', icone: 'message-report' },
  { para: '/rescisoes', nome: 'Rescisões', icone: 'key' },
  { para: '/imoveis', nome: 'Imóveis', icone: 'home' },
  { para: '/personalizacao', nome: 'Personalização do laudo', icone: 'adjustments' },
];

/** Quanto um item do menu casa com a rota (0 = não casa): o mais específico ganha (mesma regra do portal, pvCasa). */
function casa(para: string, caminho: string, busca: string): number {
  const [pp, pq = ''] = para.split('?');
  if (!(caminho === pp || caminho.startsWith(pp + '/'))) return 0;
  const b = new URLSearchParams(busca);
  let n = 1;
  for (const [k, v] of new URLSearchParams(pq)) {
    if (b.get(k) !== v) return 0;
    n++;
  }
  return n + (caminho === pp ? 0.5 : 0);
}

/** Item do menu que corresponde à rota atual (ex.: /vistorias?situacao=em_revisao → Revisão). */
export function itemAtivo(menu: ItemMenu[], caminho: string, busca: string): string | null {
  let melhor: string | null = null, nota = 0;
  for (const m of menu) {
    const n = casa(m.para, caminho, busca);
    if (n > nota) [melhor, nota] = [m.para, n];
  }
  return melhor;
}

/** Grupo do menu único em que a tela está (a trilha "Grupo › Tela" do cabeçalho, igual à do portal). */
export function grupoDaRota(gestor: boolean, caminho: string, busca: string): string {
  const raiz = caminho.split('/')[1] ?? '';
  const q = new URLSearchParams(busca);
  if (!gestor) return raiz === 'vistorias' ? 'Minhas vistorias' : raiz === 'rescisoes' ? 'Rescisões' : raiz === 'agenda' ? (caminho !== '/agenda' ? 'Agendar vistoria' : 'Minhas vistorias') : '';
  if (raiz === 'operacao') return ['ranking', 'metas'].includes(q.get('aba') ?? '') ? 'Equipe' : q.get('aba') === 'visao' ? 'Relatórios' : 'Hoje';
  if (raiz === 'agenda') return 'Hoje';
  return ({ vistorias: 'Vistorias', correcao: 'Vistorias', contestacoes: 'Vistorias', rescisoes: 'Vistorias', imoveis: 'Clientes', pessoas: 'Clientes', imobiliarias: 'Clientes', crm: 'Clientes', ajustes: 'Configurações' } as Record<string, string>)[raiz] ?? '';
}

const iniciais = (s: string) => s.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || 'R';

export function Layout() {
  const conta = useConta();
  const local = useLocation();
  const navegar = useNavigate();
  const [aberto, setAberto] = useState(false);
  const menu = conta.simples ? MENU_SIMPLES : conta.gestor ? MENU_GESTOR : MENU_IMOB;
  const imobs = conta.perfil.tipo === 'imob' ? conta.perfil.imobs : [];
  // a ficha da contestação pertence a Vistorias (a lista de contestações virou a etapa "Contestação")
  const atual = itemAtivo(menu, !conta.gestor && local.pathname.startsWith('/agenda') ? '/vistorias' : local.pathname, !conta.gestor && local.pathname.startsWith('/agenda') ? '' : local.search);

  // dentro do portal: avisa a rota atual (o portal marca a seção no menu dele e guarda no endereço)
  useEffect(() => {
    if (!EMBUTIDO) return;
    try {
      window.parent.postMessage({ rv: 'painel-rota', caminho: local.pathname + local.search, ativo: atual, menu: menu.map(({ para, nome, icone }) => ({ para, nome, icone })) }, window.location.origin);
    } catch {
      /* sem portal */
    }
  }, [local.pathname, local.search, menu, atual]);

  // (o pedido do portal para trocar de seção é ouvido em Interno › OuvirPortal, em qualquer tela — inclusive o laudo)

  useEffect(() => setAberto(false), [local.pathname, local.search]);

  // ?secao=<id> leva até a seção da tela (ex.: o menu do portal abre Ajustes › Custo da IA com /ajustes?secao=custo-ia)
  useEffect(() => {
    const id = new URLSearchParams(local.search).get('secao');
    if (!id) return;
    let n = 0;
    const t = setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++n > 20) clearInterval(t);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => clearInterval(t);
  }, [local.pathname, local.search]);

  const seletorImob = imobs.length > 1 && (
    <select className="entrada sel-imob" value={conta.imob?.id} onChange={(e) => conta.trocarImob(e.target.value)} aria-label="Imobiliária">
      {imobs.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
    </select>
  );

  if (EMBUTIDO) {
    return (
      <div className="app embutido">
        {/* sem faixa de seções: no celular o ☰ do portal mostra o mesmo menu único */}
        <main className="conteudo">
          {seletorImob && <div style={{ marginBottom: 12 }}>{seletorImob}</div>}
          {local.pathname !== '/vistorias' && <BuscaGlobal />}
          <Outlet />
        </main>
      </div>
    );
  }

  const nome = conta.gestor ? conta.perfil.email : conta.imob?.nome ?? conta.perfil.email;
  // Igual ao portal (menu único): Portal, Comparativo e Universidade ficam só no menu lateral, sem repetir na barra de cima.
  const ferramentas: [string, string, NomeIconePortal, boolean][] = [];

  return (
    <div className={`app portal${aberto ? ' aberto' : ''}`}>
      <header className="top nao-imprimir">
        <button className="burger" aria-label="Abrir menu" onClick={() => setAberto((a) => !a)}><IconePortal nome="menu" tam={20} /></button>
        <a className="brand" href={PORTAL.inicio} aria-label="Gestão Renova">
          <img className="logo" src={PORTAL.logo} alt="" />
          <span className="nm"><b>Renova</b><span>Gestão de vistorias</span></span>
        </a>
        <div className="me">
          {ferramentas.length > 0 && (
            <div className="tools">
              {ferramentas.map(([href, rot, ic, on]) => on
                ? <button key={rot} className="on" title="Operação vistorias" aria-current="page" onClick={() => { aoClicarMenu(); navegar(menu[0]!.para); }}><IconePortal nome={ic} tam={17} /><span>{rot}</span></button>
                : <a key={rot} href={href} title={rot}><IconePortal nome={ic} tam={17} /><span>{rot}</span></a>)}
            </div>
          )}
          <span className="who">{nome}<small><span className={`role ${conta.gestor ? 'g' : 'i'}`}>{conta.gestor ? 'Equipe Renova' : 'Imobiliária'}</span></small></span>
          <span className="av">{iniciais(nome)}</span>
          <button onClick={() => sairDaGestao(conta.sair)} title={AVISO_SAIR}><IconePortal nome="logout" tam={16} /><span className="so-desk">Sair</span></button>
        </div>
      </header>

      <nav className="side nao-imprimir" aria-label="Seções">
        <div className="sg">
          <a className="it" href={PORTAL.inicio}><IconePortal nome="layout-dashboard" /><span>Portal</span></a>
        </div>
        <div className="sg">
          <div className="grp">Operação vistorias</div>
          {seletorImob}
          {menu.map((m) => (
            <Link key={m.para} to={m.para} className="it" onClick={aoClicarMenu} aria-current={atual === m.para ? 'page' : undefined}>
              <IconePortal nome={m.icone} /><span>{m.nome}</span>
            </Link>
          ))}
        </div>
        <div className="sg">
          <div className="grp">Ferramentas</div>
          <a className="it" href={PORTAL.comparativo}><IconePortal nome="arrows-diff" /><span>Comparativo</span></a>
          {conta.gestor && <a className="it" href={PORTAL.universidade}><IconePortal nome="school" /><span>Universidade Renova</span></a>}
        </div>
      </nav>
      <div className="scrim" onClick={() => setAberto(false)} />

      <main className="conteudo">
        {conta.simples && <BarraSimples />}
        {local.pathname !== '/vistorias' && <BuscaGlobal />}
        {conta.gestor && <AlertaAlteracoesExternas />}
        <Outlet />
      </main>
    </div>
  );
}

/** Tela simplificada: as telas simples sempre à mão, em qualquer tela (ficha, agendamento, laudo):
 *  um toque volta para Agenda, Vistorias, Correção, Contestações ou os Cadastros. */
function BarraSimples() {
  const local = useLocation();
  const atual = itemAtivo(MENU_SIMPLES, local.pathname, local.search);
  const naLista = MENU_SIMPLES.some((m) => m.para === local.pathname);
  const imobsNoPortal = usePodeNoPortal('imobiliarias');
  const equipeNoPortal = usePodeNoPortal('equipe');
  const agendaNoPortal = usePodeNoPortal('agenda');
  return (
    <nav className="barra-simples nao-imprimir" aria-label="Telas simples">
      {!naLista && <Link className="btn btn-fantasma bs-voltar" to={atual ?? '/vistorias'}><IconePortal nome="chevron-left" tam={16} />Voltar às telas simples</Link>}
      {MENU_SIMPLES.filter((m) => m.para !== '/imobiliarias').map((m) => (
        <Link key={m.para} to={m.para} className="bs-it" aria-current={atual === m.para ? 'page' : undefined}><IconePortal nome={m.icone} tam={16} />{m.nome}</Link>
      ))}
      {agendaNoPortal && <button type="button" className="bs-it" onClick={() => irNoPortal('agenda')} title="Lista do dia, planilha AGENDA SEMANAL e Excel por região"><IconePortal nome="calendar" tam={16} />Agenda do dia</button>}
      <span className="bs-sep" aria-hidden />
      {imobsNoPortal
        ? <button type="button" className="bs-it" onClick={() => irNoPortal('imobiliarias')}><IconePortal nome="building-community" tam={16} />Imobiliárias</button>
        : <Link to="/imobiliarias" className="bs-it" aria-current={atual === '/imobiliarias' ? 'page' : undefined}><IconePortal nome="building-community" tam={16} />Imobiliárias</Link>}
      {equipeNoPortal && <button type="button" className="bs-it" onClick={() => irNoPortal('equipe')}><IconePortal nome="users" tam={16} />Vistoriadores</button>}
    </nav>
  );
}

/** Busca por código RV ou endereço (fica no topo de todas as telas). */
function BuscaGlobal() {
  const navegar = useNavigate();
  const [qs] = useSearchParams();
  const [q, setQ] = useState(qs.get('q') ?? '');
  function ir(e: FormEvent) {
    e.preventDefault();
    if (q.trim()) navegar(`/busca?q=${encodeURIComponent(q.trim())}`);
  }
  return (
    <form className="busca busca-global nao-imprimir" role="search" onSubmit={ir}>
      <Icone nome="busca" />
      <input className="entrada" type="search" placeholder="Buscar por código ou endereço" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar por código ou endereço" />
    </form>
  );
}

const ICONE_ROTA: Record<string, NomeIconePortal> = {
  operacao: 'map', agenda: 'calendar', vistorias: 'checklist', correcao: 'file-check', rescisoes: 'key', imoveis: 'home', contestacoes: 'message-report',
  pessoas: 'users', imobiliarias: 'building-community', ajustes: 'settings', personalizacao: 'settings', busca: 'search', inteligencia: 'chart-pie', indicadores: 'trophy', crm: 'target',
};

/** Cabeçalho de página no padrão do portal (cartão branco, ícone marinho, faixa em degradê).
 *  Acima dele, o "← Voltar" único (ui/navegacao): volta para a tela de onde a pessoa veio; `voltar.para` é a tela
 *  mãe para quem chegou direto (sem ele, vale a regra geral paiDe). Nas telas do menu abertas pelo menu não aparece. */
export function Topo({ titulo, sub, voltar, children }: { titulo: React.ReactNode; sub?: React.ReactNode; voltar?: { para: string; texto?: string }; children?: React.ReactNode }) {
  const local = useLocation();
  const conta = useConta();
  const ic = ICONE_ROTA[local.pathname.split('/')[1] ?? ''] ?? 'list-check';
  const grupo = grupoDaRota(conta.gestor, local.pathname, local.search);
  const trilha = grupo && grupo !== titulo ? grupo : '';
  return (
    <>
      <BotaoVoltar para={voltar?.para} />
      <header className="topo">
        <div className="topo-ic" aria-hidden="true"><IconePortal nome={ic} tam={26} /></div>
        <div className="cresce">
          {trilha && <div className="trilha">{trilha}</div>}
          <h1>{titulo}</h1>
          {sub && <div className="suave topo-sub">{sub}</div>}
        </div>
        {children && <div className="linha topo-acoes">{children}</div>}
      </header>
    </>
  );
}

/** Login único: sair do painel encerra a sessão em todo o portal Gestão Renova (mesma origem, mesma sessão). */
const AVISO_SAIR = 'Sair encerra a sua sessão na Gestão Renova inteira (portal, Universidade, Comparativo e Operação vistorias).';
function sairDaGestao(sair: () => void) {
  if (confirm(`${AVISO_SAIR}\n\nDeseja sair?`)) sair();
}
