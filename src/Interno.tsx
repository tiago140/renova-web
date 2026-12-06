// Painel interno: entrada (login), perfil (gestor / imobiliária / sem acesso) e rotas.
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ContaCtx, useConta, type Conta } from './conta';
import { DEMO, EMBUTIDO, MODO_SIMPLES, PORTAL, TESTE_SIMPLES, telaSimplesLigada } from './config';
import { dados, iniciarDados } from './dados';
import type { Perfil } from './dados/tipos';
import { Layout } from './ui/Layout';
import { Carregando, Erro } from './ui/comum';
import { Navegacao, irDoPortal, voltarPasso } from './ui/navegacao';
import { Login, NovaSenha, SemAcesso } from './telas/Login';
import { CodigoMfa, precisaCodigo } from './telas/Seguranca';

const Agenda = lazy(() => import('./telas/Agenda'));
const Operacao = lazy(() => import('./telas/operacao/Operacao'));
const RelatorioOperacao = lazy(() => import('./telas/operacao/Relatorio'));
const Agendamento = lazy(() => import('./telas/Agendamento'));
const PedidoImob = lazy(() => import('./telas/PedidoImob'));
const Imoveis = lazy(() => import('./telas/Imoveis'));
const ImovelFicha = lazy(() => import('./telas/ImovelFicha'));
const Vistorias = lazy(() => import('./telas/Vistorias'));
const CorrecaoTela = lazy(() => import('./telas/CorrecaoTela'));
const ImportarGuess = lazy(() => import('./telas/ImportarGuess'));
const TestarLaudo = lazy(() => import('./telas/TestarLaudo'));
const Revisao = lazy(() => import('./telas/Revisao'));
const LaudoImpressao = lazy(() => import('./telas/LaudoImpressao'));
const FrustradaLaudo = lazy(() => import('./telas/FrustradaLaudo'));
const ContestacaoTela = lazy(() => import('./telas/Contestacao'));
const ContestacoesQuadro = lazy(() => import('./telas/ContestacoesQuadro'));
const Imobiliarias = lazy(() => import('./telas/Imobiliarias'));
const ImobiliariaFicha = lazy(() => import('./telas/ImobiliariaFicha'));
const Ajustes = lazy(() => import('./telas/Ajustes'));
const Inteligencia = lazy(() => import('./telas/Inteligencia'));
const Indicadores = lazy(() => import('./telas/Indicadores'));
const Rescisoes = lazy(() => import('./telas/rescisoes/VisaoGeral'));
const RescisaoFicha = lazy(() => import('./telas/rescisoes/Ficha'));
const NovaRescisao = lazy(() => import('./telas/rescisoes/NovaRescisao'));
const CalculoTimbrado = lazy(() => import('./telas/rescisoes/CalculoTimbrado'));
const AgendarRescisao = lazy(() => import('./telas/Rescisoes').then((m) => ({ default: m.AgendarRescisao })));
const Orcamentos = lazy(() => import('./telas/Orcamentos'));
const Avulsas = lazy(() => import('./telas/Avulsas'));
const Busca = lazy(() => import('./telas/Busca'));
const Crm = lazy(() => import('./telas/Crm'));
const PersonalizacaoLaudo = lazy(() => import('./telas/PersonalizacaoLaudo'));

type Estado =
  | { fase: 'iniciando' }
  | { fase: 'erro'; erro: unknown }
  | { fase: 'fora' }
  | { fase: 'codigo' }
  | { fase: 'dentro'; perfil: Perfil };

const CHAVE_IMOB = 'rv_imob_escolhida';

/** Dentro do portal: o menu do portal escolhe a tela do painel. Fica fora do Layout para valer também nas telas sem
 *  ele (laudo para imprimir, relatório) — senão, aberto o laudo, os itens do menu do portal não saíam dele.
 *  "painel-ir" traz o modo (menu, tela do portal ou volta do histórico) para a pilha do Voltar (ui/navegacao);
 *  "painel-voltar" = o portal não tinha entrada no histórico para voltar: o painel volta um passo sozinho. */
function OuvirPortal() {
  const navegar = useNavigate();
  const local = useLocation();
  const conta = useConta();
  const atual = local.pathname + local.search;
  useEffect(() => {
    if (!EMBUTIDO) return;
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const d = e.data as { rv?: string; caminho?: unknown; modo?: unknown; pilha?: unknown; origem?: unknown } | null;
      if (d?.rv === 'painel-ir' && typeof d.caminho === 'string' && d.caminho.startsWith('/') && !d.caminho.startsWith('//')) irDoPortal(navegar, atual, { ...d, caminho: d.caminho });
      if (d?.rv === 'painel-voltar') voltarPasso(navegar, atual, conta.gestor, null, true);
    };
    window.addEventListener('message', ouvir);
    return () => window.removeEventListener('message', ouvir);
  }, [navegar, atual, conta.gestor]);
  return null;
}

export default function Interno() {
  const [estado, setEstado] = useState<Estado>({ fase: 'iniciando' });
  const [imobId, setImobId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(CHAVE_IMOB);
    } catch {
      return null;
    }
  });
  const local = useLocation();

  const avaliar = useCallback(async () => {
    try {
      const d = await iniciarDados();
      const s = await d.sessao();
      if (!s) return setEstado({ fase: 'fora' });
      // senha certa e conta com código do celular: pede os 6 números antes de entrar (Tiago, 27/11/2026)
      if (await precisaCodigo()) return setEstado({ fase: 'codigo' });
      setEstado({ fase: 'dentro', perfil: await d.perfil() });
    } catch (erro) {
      setEstado({ fase: 'erro', erro });
    }
  }, []);

  useEffect(() => {
    avaliar();
    let desligar = () => {};
    iniciarDados().then((d) => {
      desligar = d.aoMudarSessao((s) => {
        if (!s) setEstado({ fase: 'fora' });
      });
    });
    return () => desligar();
  }, [avaliar]);

  const sair = useCallback(async () => {
    await dados.sair();
    setEstado({ fase: 'fora' });
  }, []);

  const conta = useMemo<Conta | null>(() => {
    if (estado.fase !== 'dentro') return null;
    const p = estado.perfil;
    const imob = p.tipo === 'imob' ? p.imobs.find((i) => i.id === imobId) ?? p.imobs[0] : null;
    return {
      perfil: p,
      gestor: p.tipo === 'gestor',
      master: p.tipo === 'gestor' && p.master === true,
      simples: p.tipo === 'gestor' && (MODO_SIMPLES.includes(p.email.toLowerCase()) || (TESTE_SIMPLES.includes(p.email.toLowerCase()) && telaSimplesLigada()) || (DEMO && new URLSearchParams(location.search).get('simples') === '1')),
      imob,
      trocarImob: (id) => {
        setImobId(id);
        try {
          localStorage.setItem(CHAVE_IMOB, id);
        } catch {
          /* sem armazenamento */
        }
      },
      escopo: imob ? { imobId: imob.id } : {},
      sair,
    };
  }, [estado, imobId, sair]);

  // Uma experiência só: fora do portal (endereço /painel/ aberto direto), o painel abre dentro do portal
  // (tela "Operação vistorias"), e quem não entrou vê o login do portal. Impressões e relatório ficam soltos.
  const solta = /^\/(vistorias\/[^/]+\/laudo|operacao\/relatorio|rescisoes\/[^/]+\/calculo)/.test(local.pathname);
  const levarAoPortal = !EMBUTIDO && !DEMO && !solta && local.pathname !== '/nova-senha' &&
    (estado.fase === 'fora' || (estado.fase === 'dentro' && estado.perfil.tipo !== 'nenhum'));
  useEffect(() => {
    if (levarAoPortal) window.location.replace(PORTAL.painel(local.pathname + local.search));
  }, [levarAoPortal, local.pathname, local.search]);

  if (local.pathname === '/nova-senha') return <NovaSenha />;
  if (levarAoPortal) return <Carregando texto="Abrindo no portal Gestão Renova…" />;
  if (estado.fase === 'iniciando') return <Carregando texto="Abrindo o painel…" />;
  if (estado.fase === 'erro') return <div style={{ padding: 16 }}><Erro erro={estado.erro} tentar={avaliar} /></div>;
  if (estado.fase === 'fora') return <Login aoEntrar={avaliar} />;
  if (estado.fase === 'codigo') return <CodigoMfa aoOk={avaliar} aoSair={sair} />;
  if (!conta || conta.perfil.tipo === 'nenhum') return <SemAcesso email={estado.perfil.email} aoSair={sair} />;

  const gestor = conta.gestor;
  return (
    <ContaCtx.Provider value={conta}>
      {DEMO && <div className="barra-demo nao-imprimir">Modo demonstração · dados fictícios · <a style={{ color: '#fff', textDecoration: 'underline' }} href={gestor ? '?perfil=imob' : '?perfil=gestor'}>ver como {gestor ? 'imobiliária' : 'Renova'}</a></div>}
      <Navegacao />
      <OuvirPortal />
      <Suspense fallback={<Carregando />}>
        <Routes>
          <Route path="/vistorias/frustrada/:agendaId" element={<FrustradaLaudo />} />
          <Route path="/vistorias/:id/laudo" element={<LaudoImpressao />} />
          <Route path="/rescisoes/:id/calculo" element={<CalculoTimbrado />} />
          {gestor && <Route path="/vistorias/:id/texto" element={<div className="solo-pagina"><Revisao solo /></div>} />}
          {gestor && <Route path="/operacao/relatorio" element={<RelatorioOperacao />} />}
          <Route element={<Layout />}>
            <Route index element={<Navigate to={gestor ? "/operacao" : "/agenda"} replace />} />
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/agenda/novo" element={gestor ? <Agendamento /> : <PedidoImob />} />
            <Route path="/agenda/:id" element={gestor ? <Agendamento /> : <PedidoImob />} />
            <Route path="/imoveis" element={<Imoveis />} />
            <Route path="/imoveis/:id" element={<ImovelFicha />} />
            <Route path="/vistorias" element={<Vistorias />} />
            {gestor && <Route path="/vistorias/importar-guess" element={<ImportarGuess />} />}
            {gestor && <Route path="/vistorias/testar-laudo" element={<TestarLaudo />} />}
            <Route path="/vistorias/:id" element={<Revisao />} />
            <Route path="/rescisoes" element={<Rescisoes />} />
            <Route path="/rescisoes/:id/agendar" element={<AgendarRescisao />} />
            <Route path="/rescisoes/nova" element={<NovaRescisao />} />
            <Route path="/rescisoes/:id" element={<RescisaoFicha />} />
            <Route path="/orcamentos" element={<Orcamentos />} />
            <Route path="/busca" element={<Busca />} />
            {/* todas as contestações num quadro (equipe Renova: todas; imobiliária: as dela) */}
            <Route path="/contestacoes" element={<ContestacoesQuadro />} />
            {/* "Inquilinos e locadores" saiu (por segurança as partes não ficam em cadastro): o link antigo cai em Vistorias */}
            <Route path="/pessoas" element={<Navigate to="/vistorias" replace />} />
            {!gestor && conta.imob && (
              <Route
                path="/personalizacao"
                element={<PersonalizacaoLaudo imobId={conta.imob.id} nomeImob={conta.imob.nome} somenteLeitura />}
              />
            )}
            {gestor && (
              <>
                <Route path="/operacao" element={<Operacao />} />
                <Route path="/correcao" element={<CorrecaoTela />} />
                <Route path="/avulsas" element={<Avulsas />} />
                <Route path="/pedidos-externos" element={<Navigate to="/avulsas" replace />} />
                <Route path="/contestacoes/:id" element={<ContestacaoTela />} />
                <Route path="/imobiliarias" element={<Imobiliarias />} />
                <Route path="/imobiliarias/:id" element={<ImobiliariaFicha />} />
                <Route path="/ajustes" element={<Ajustes />} />
                <Route path="/inteligencia" element={<Inteligencia />} />
                <Route path="/indicadores" element={<Indicadores />} />
                <Route path="/crm" element={<Crm />} />
              </>
            )}
            <Route path="*" element={<Navigate to="/agenda" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </ContaCtx.Provider>
  );
}
