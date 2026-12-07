// Vistorias › Correção (Tiago, 21/11/2026): a mesa de quem corrige laudos.
//  - Fluxo no topo (Chegando → Pendente → Em correção → Ajustes → Aguardando liberação → Liberada), clicável.
//  - Prazo de correção em cada cartão (contado de quando as fotos terminam de chegar), quem está em cada vistoria agora
//    e a última coisa feita. Quadro, Lista, Prazo (linha do tempo) e Por pessoa.
//  - Clicar sempre abre a vistoria numa aba nova (uma aba por vistoria: clicar de novo volta para a mesma aba).
//  - Tudo o que acontece em qualquer aba, de qualquer pessoa, chega aqui sozinho (rv_correcao_sinal, tempo real).
//  - Histórico de cada vistoria com o antes e o depois das correções.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CURTO_ETAPA_C, DICA_ETAPA_C, ETAPAS_C, ROTULO_ETAPA_C, abrirEmAbas, carregarCorrecao, concluirCorrecao, corrigirComNova, duracao, ha, historicoCorrecao,
  linkVistoria, ouvirCorrecao, prazoDe, type EstadoAoVivo, type EtapaC, type ItemPassoC, type LinhaC, type PainelC, type PassoC,
  type PresencaC, type PrazoC, type ResultadoNova,
} from '../../dados/correcao';
import { DEMO } from '../../config';
import { dados } from '../../dados';
import { podeLiberar } from '../../dados/liberacao';
import { avisarAbas } from '../../dados/correcao';
import { Icone } from '../../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, useAviso, useCarregar } from '../../ui/comum';
import { hojeIso, mensagemErro, rotuloTipo, semAcento, somarDias } from '../../util';
import { iniciais, LETRA_TIPO, nomeImob, nomeLugar } from './rotulos';
import { ModalApagarLote, useSouDono } from '../../ui/ApagarVistoria';
import { ModalDescreverLote } from './DescreverLote';
import { useConta } from '../../conta';
import './correcao.css';

type Visao = 'quadro' | 'lista' | 'prazo' | 'pessoas';
type FiltroPrazo = '' | 'atrasadas' | 'vencendo' | 'no_prazo';
type Ordem = 'urgencia' | 'antigas' | 'recentes' | 'imob';
type Liberadas = 'hoje' | '7d' | '30d';
const ROTULO_VISAO: Record<Visao, string> = { quadro: 'Quadro', lista: 'Lista', prazo: 'Prazo', pessoas: 'Por pessoa' };
const ROTULO_ORDEM: Record<Ordem, string> = { urgencia: 'Mais urgentes primeiro', antigas: 'Chegaram antes', recentes: 'Chegaram por último', imob: 'Imobiliária' };
const ROTULO_LIB: Record<Liberadas, string> = { hoje: 'Liberadas hoje', '7d': 'Liberadas em 7 dias', '30d': 'Liberadas em 30 dias' };
const ABERTAS: EtapaC[] = ['pendente', 'correcao', 'ajustes', 'liberar'];
const MAX_ABAS = 6;

/** Estado da tela no endereço (os filtros vão junto quando o link é copiado). */
function useEstado() {
  const [qs, setQs] = useSearchParams();
  const ler = (k: string) => qs.get(k) ?? '';
  const visao = (['quadro', 'lista', 'prazo', 'pessoas'].includes(ler('cv')) ? ler('cv') : 'quadro') as Visao;
  const ordem = (['urgencia', 'antigas', 'recentes', 'imob'].includes(ler('cord')) ? ler('cord') : 'urgencia') as Ordem;
  const lib = (['hoje', '7d', '30d'].includes(ler('clib')) ? ler('clib') : '7d') as Liberadas; // padrão: 7 dias (hoje cedo a coluna ficava vazia)
  const etapa = (ETAPAS_C as string[]).includes(ler('cetapa')) ? (ler('cetapa') as EtapaC) : null;
  const prazo = (['atrasadas', 'vencendo', 'no_prazo'].includes(ler('cprazo')) ? ler('cprazo') : '') as FiltroPrazo;
  const mudar = useCallback((m: Record<string, string | null | undefined>) => {
    setQs((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(m)) { if (v == null || v === '') n.delete(k); else n.set(k, v); }
      return n;
    }, { replace: true });
  }, [setQs]);
  return {
    visao, ordem, lib, etapa, prazo, mudar,
    busca: ler('cq'), imob: ler('cimob'), tipo: ler('ctipo'), vist: ler('cvist'), cidade: ler('ccid'), quem: ler('cquem'),
    minhas: ler('cminhas') === '1', hist: ler('hist') || null,
  };
}

const desdeDe = (l: Liberadas) => (l === 'hoje' ? hojeIso() : somarDias(hojeIso(), l === '7d' ? -6 : -29));

export default function Correcao() {
  const est = useEstado();
  const aviso = useAviso();
  const desde = desdeDe(est.lib);
  const r = useCarregar(() => carregarCorrecao(desde), [desde]);
  const p = r.dados;
  const [vivo, setVivo] = useState<EstadoAoVivo>('conectando');
  const [agora, setAgora] = useState(() => Date.now());
  const [mudou, setMudou] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pedirNova, setPedirNova] = useState(false);
  const [liberarL, setLiberarL] = useState<LinhaC | null>(null);
  // Arrastar no Quadro: para "Aguardando liberação" = correção concluída; para "Liberada" = liberar; de volta para
  // "Em correção" = reabrir a correção. O resto o quadro só mostra.
  async function mover(l: LinhaC, para: EtapaC) {
    if (para === l.etapa) return;
    try {
      if (para === 'liberada') { if (l.etapa === 'liberar' || l.etapa === 'correcao' || l.etapa === 'pendente') setLiberarL(l); else aviso('Esta vistoria ainda não pode ser liberada.', true); return; }
      if (para === 'liberar' && (l.etapa === 'correcao' || l.etapa === 'pendente')) { await concluirCorrecao(l.abrir_id && DEMO ? l.abrir_id : l.vistoria_id, true); aviso('Correção concluída: foi para “Aguardando liberação”.'); recarregar(); return; }
      if (para === 'correcao' && l.etapa === 'liberar' && l.correcao_ok_em) { await concluirCorrecao(l.abrir_id && DEMO ? l.abrir_id : l.vistoria_id, false); aviso('Correção reaberta.'); recarregar(); return; }
      aviso(para === 'ajustes' ? 'Para pedir ajuste ao vistoriador, abra a vistoria e use “Pedir para refazer”.' : 'O quadro só move para “Aguardando liberação”, “Liberada” ou de volta para “Em correção”.', true);
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }

  // tempo real: qualquer mudança (de qualquer aba, de qualquer pessoa) recarrega a fila, com folga de 700 ms
  const recarregar = r.recarregar;
  const pendentes = useRef<Set<string>>(new Set());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const parar = ouvirCorrecao((vid) => {
      if (vid) pendentes.current.add(vid);
      if (t) clearTimeout(t);
      t = setTimeout(() => { t = null; recarregar(); }, 700);
    }, { aoEstado: setVivo });
    // garantia: a cada 45 s (presença que expirou, prazo que venceu)
    const iv = setInterval(recarregar, 45000);
    const relogio = setInterval(() => setAgora(Date.now()), 20000);
    return () => { parar(); clearInterval(iv); clearInterval(relogio); if (t) clearTimeout(t); };
  }, [recarregar]);
  // enquanto a NOVA trabalha em alguma, o progresso anda sozinho (o tempo real já avisa; isto é a garantia)
  const novaTrabalhando = !!p?.linhas.some((l) => l.ia_progresso);
  useEffect(() => {
    if (!novaTrabalhando) return;
    const iv = setInterval(recarregar, DEMO ? 2500 : 15000);
    return () => clearInterval(iv);
  }, [novaTrabalhando, recarregar]);
  // destaca por alguns segundos os cartões que acabaram de mudar
  const ultimoP = useRef<PainelC | null>(null);
  useEffect(() => {
    if (!p) return;
    setAgora(Date.now());
    const antes = ultimoP.current;
    ultimoP.current = p;
    if (!antes) { pendentes.current.clear(); return; }
    const mapa = new Map(antes.linhas.map((l) => [l.vistoria_id, l]));
    const novos: Record<string, number> = {};
    for (const l of p.linhas) {
      const a = mapa.get(l.vistoria_id);
      if (!a || a.etapa !== l.etapa || a.ultima?.em !== l.ultima?.em || a.correcoes.a_decidir !== l.correcoes.a_decidir
        || a.achados_abertos !== l.achados_abertos || pendentes.current.has(l.vistoria_id)) novos[l.vistoria_id] = Date.now();
    }
    pendentes.current.clear();
    if (Object.keys(novos).length) {
      setMudou((m) => ({ ...m, ...novos }));
      setTimeout(() => setMudou((m) => Object.fromEntries(Object.entries(m).filter(([, t]) => Date.now() - t < 3500))), 4000);
    }
  }, [p]);

  const presenca = useMemo(() => {
    const m = new Map<string, PresencaC[]>();
    for (const x of p?.presenca ?? []) m.set(x.vistoria_id, [...(m.get(x.vistoria_id) ?? []), x]);
    return m;
  }, [p]);

  // filtros (tudo aqui, na hora)
  const base = useMemo(() => {
    if (!p) return [];
    const q = semAcento(est.busca.trim());
    return p.linhas.filter((l) => {
      if (est.imob && (l.imob_id ?? '-') !== est.imob) return false;
      if (est.tipo && l.tipo !== est.tipo) return false;
      if (est.vist && (l.vistoriador_email ?? '') !== est.vist) return false;
      if (est.cidade && (l.cidade ?? '-') !== est.cidade) return false;
      if (est.quem) {
        const ps = presenca.get(l.vistoria_id) ?? [];
        if (est.quem === '-') { if (ps.length) return false; }
        else if (!ps.some((x) => x.email === est.quem) && l.ultima?.quem !== nomePessoa(p, est.quem)) return false;
      }
      if (est.minhas && p.eu) {
        const ps = presenca.get(l.vistoria_id) ?? [];
        if (!ps.some((x) => x.email === p.eu) && l.ultima?.quem !== nomePessoa(p, p.eu)) return false;
      }
      if (est.prazo) {
        const s = prazoDe(l, p, agora).sit;
        if (est.prazo === 'atrasadas' && s !== 'atrasada' && s !== 'estourado') return false;
        if (est.prazo === 'vencendo' && s !== 'perto') return false;
        if (est.prazo === 'no_prazo' && s !== 'ok' && s !== 'cumprido') return false;
      }
      if (q && !semAcento([l.codigo_rv, l.endereco, l.imobiliaria, l.vistoriador, l.cidade].filter(Boolean).join(' ')).includes(q)) return false;
      return true;
    });
  }, [p, est.busca, est.imob, est.tipo, est.vist, est.cidade, est.quem, est.minhas, est.prazo, presenca, agora]);
  const linhas = useMemo(() => ordenar(est.etapa ? base.filter((l) => l.etapa === est.etapa) : base, est.ordem, p, agora), [base, est.etapa, est.ordem, p, agora]);

  const selLinhas = linhas.filter((l) => sel.has(l.vistoria_id));
  const urgentes = useMemo(() => ordenar(base.filter((l) => ABERTAS.includes(l.etapa) && !(presenca.get(l.vistoria_id)?.length)), 'urgencia', p, agora).slice(0, MAX_ABAS), [base, presenca, p, agora]);
  function abrirVarias(ls: LinhaC[]) {
    const n = abrirEmAbas(ls);
    if (n < ls.length) aviso(`O navegador abriu ${n} de ${ls.length} abas. Permita janelas pop-up para este site (ícone na barra de endereço) e tente de novo.`, true);
    else aviso(`${n} ${n === 1 ? 'vistoria aberta' : 'vistorias abertas'} em abas novas.`);
    setSel(new Set());
  }
  const trocarSel = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Marcar/desmarcar várias de uma vez (cabeçalho da coluna do Quadro, "Selecionar todas" da barra).
  const marcarVarias = (ids: string[], marcar: boolean) => setSel((s) => { const n = new Set(s); ids.forEach((id) => (marcar ? n.add(id) : n.delete(id))); return n; });
  const [liberarLote, setLiberarLote] = useState(false);
  const souDono = useSouDono(); const [excluirLote, setExcluirLote] = useState(false);
  const conta = useConta(); const [descreverLote, setDescreverLote] = useState(false);
  const selPendentes = selLinhas.filter((l) => l.etapa === 'pendente');
  // "Selecionar para a NOVA": as que estão na tela, abertas, que a NOVA ainda não revisou nem está revisando
  const paraNova = linhas.filter((l) => (l.etapa === 'pendente' || l.etapa === 'correcao') && !l.ia_em && !l.ia_progresso);

  if (r.erro && !p) return <Erro erro={r.erro} tentar={r.recarregar} />;
  if (!p) return <Carregando texto="Carregando a fila de correção…" />;

  const opcoes = opcoesFiltro(p);
  const ativos = filtrosAtivos(est, p, opcoes);
  const props: PropsVisao = { p, linhas, presenca, agora, mudou, sel, trocarSel, marcarVarias, aoHist: (id) => est.mudar({ hist: id }), aoLiberar: setLiberarL, aoMover: mover };

  return (
    <div className="cr">
      <Cabecalho p={p} vivo={vivo} carregando={r.carregando} urgentes={urgentes} aoAbrir={abrirVarias}
        nParaNova={paraNova.length} aoSelecionarNova={() => setSel(new Set(paraNova.map((l) => l.vistoria_id)))} />
      <FalhaAtualizar erro={r.erro} dados={p} tentar={r.recarregar} />
      <Indicadores p={p} linhas={base} presenca={presenca} agora={agora} est={est} />
      <Fluxo p={p} linhas={base} agora={agora} sel={est.etapa} aoEscolher={(e) => est.mudar({ cetapa: est.etapa === e ? null : e })} />

      <div className="vt-barra" role="search" aria-label="Filtros da correção">
        <div className="busca">
          <Icone nome="busca" />
          <CampoBusca valor={est.busca} aoMudar={(v) => est.mudar({ cq: v || null })} />
        </div>
        <select className="entrada" value={est.prazo} onChange={(e) => est.mudar({ cprazo: e.target.value || null })} aria-label="Prazo">
          <option value="">Qualquer prazo</option>
          <option value="atrasadas">Atrasadas</option>
          <option value="vencendo">Vencendo (perto do prazo)</option>
          <option value="no_prazo">No prazo</option>
        </select>
        <select className="entrada" value={est.imob} onChange={(e) => est.mudar({ cimob: e.target.value || null })} aria-label="Imobiliária">
          <option value="">Todas as imobiliárias</option>
          {opcoes.imobs.map(([k, n, c]) => <option key={k} value={k}>{n} ({c})</option>)}
        </select>
        <select className="entrada" value={est.tipo} onChange={(e) => est.mudar({ ctipo: e.target.value || null })} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {opcoes.tipos.map(([k, c]) => <option key={k} value={k}>{rotuloTipo(k)} ({c})</option>)}
        </select>
        <select className="entrada" value={est.vist} onChange={(e) => est.mudar({ cvist: e.target.value || null })} aria-label="Vistoriador">
          <option value="">Todos os vistoriadores</option>
          {opcoes.vists.map(([k, n, c]) => <option key={k} value={k}>{n} ({c})</option>)}
        </select>
        <select className="entrada" value={est.cidade} onChange={(e) => est.mudar({ ccid: e.target.value || null })} aria-label="Cidade">
          <option value="">Todas as cidades</option>
          {opcoes.cidades.map(([k, c]) => <option key={k} value={k}>{k === '-' ? 'Sem cidade' : nomeLugar(k)} ({c})</option>)}
        </select>
        <select className="entrada" value={est.quem} onChange={(e) => est.mudar({ cquem: e.target.value || null })} aria-label="Quem corrige">
          <option value="">Qualquer pessoa</option>
          <option value="-">Ninguém corrigindo agora</option>
          {opcoes.pessoas.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <label className="cr-check">
          <input type="checkbox" checked={est.minhas} onChange={(e) => est.mudar({ cminhas: e.target.checked ? '1' : null })} />Só as minhas
        </label>
      </div>
      {ativos.length > 0 && (
        <div className="vt-filtros-ativos" aria-label="Filtros ativos">
          {ativos.map((f) => <button key={f.k} className="vt-filtro" onClick={() => est.mudar(f.limpar)} title="Tirar este filtro">{f.t}<Icone nome="fechar" tam={14} /></button>)}
          {ativos.length > 1 && <button className="btn btn-fantasma" onClick={() => est.mudar({ cetapa: null, cprazo: null, cimob: null, ctipo: null, cvist: null, ccid: null, cquem: null, cminhas: null, cq: null })}>Limpar tudo</button>}
        </div>
      )}

      <div className="cr-visoes">
        <div className="vt-seg" role="tablist" aria-label="Visualização">
          {(Object.keys(ROTULO_VISAO) as Visao[]).map((v) => (
            <button key={v} role="tab" aria-pressed={est.visao === v} aria-selected={est.visao === v} onClick={() => est.mudar({ cv: v === 'quadro' ? null : v })}>{ROTULO_VISAO[v]}</button>
          ))}
        </div>
        <select className="entrada" value={est.ordem} onChange={(e) => est.mudar({ cord: e.target.value === 'urgencia' ? null : e.target.value })} aria-label="Ordem">
          {(Object.keys(ROTULO_ORDEM) as Ordem[]).map((o) => <option key={o} value={o}>{ROTULO_ORDEM[o]}</option>)}
        </select>
        <select className="entrada" value={est.lib} onChange={(e) => est.mudar({ clib: e.target.value === '7d' ? null : e.target.value })} aria-label="Liberadas">
          {(Object.keys(ROTULO_LIB) as Liberadas[]).map((o) => <option key={o} value={o}>{ROTULO_LIB[o]}</option>)}
        </select>
        <span className="suave mini cr-conta">{linhas.length} {linhas.length === 1 ? 'vistoria' : 'vistorias'}{est.etapa ? ` em “${ROTULO_ETAPA_C[est.etapa]}”` : ''}</span>
      </div>

      <div className={r.carregando ? 'cr-corpo cr-recarregando' : 'cr-corpo'}>
        {linhas.length === 0 ? (
          <div className="card cr-vazio">
            <Icone nome="ok" tam={28} />
            <b>{base.length ? 'Nada com estes filtros.' : 'Fila vazia: nenhuma vistoria esperando correção.'}</b>
            {ativos.length > 0 && <button className="btn" onClick={() => est.mudar({ cetapa: null, cprazo: null, cimob: null, ctipo: null, cvist: null, ccid: null, cquem: null, cminhas: null, cq: null })}>Limpar os filtros</button>}
          </div>
        ) : est.visao === 'lista' ? <Lista {...props} />
          : est.visao === 'prazo' ? <Prazos {...props} />
            : est.visao === 'pessoas' ? <Pessoas {...props} />
              : <Quadro {...props} etapa={est.etapa} lib={est.lib} />}
      </div>
      <p className="suave mini cr-rodape">
        Prazo de correção: {p.prazo_h} h contadas de quando as fotos terminam de chegar do app (amarelo a partir de {p.aviso_pct}% do prazo).
        Clique numa vistoria para abrir numa aba nova; tudo o que for feito lá aparece aqui sozinho.
      </p>
      {selLinhas.length > 0 && (
        <div className="cr-selbar" role="region" aria-label="Vistorias selecionadas">
          <b>{selLinhas.length} {selLinhas.length === 1 ? 'selecionada' : 'selecionadas'}</b>
          <span className="cresce" />
          {selLinhas.length < linhas.length && <button className="btn btn-fantasma" onClick={() => marcarVarias(linhas.map((l) => l.vistoria_id), true)}>Selecionar todas ({linhas.length})</button>}
          <button className="btn btn-fantasma" onClick={() => setSel(new Set())}>Desmarcar</button>
          {selLinhas.some((l) => l.etapa !== 'liberada') && <button className="btn btn-ok-claro" onClick={() => setLiberarLote(true)}><Icone nome="ok" tam={16} />Liberar selecionadas</button>}
          <button className="btn" onClick={() => abrirVarias(selLinhas.slice(0, 12))}><Icone nome="link" tam={16} />Abrir em abas</button>
          <button className="btn btn-primario" onClick={() => setPedirNova(true)}><Icone nome="ia" tam={16} />Corrigir com a NOVA</button>
          {conta.master && selLinhas.some((l) => l.etapa !== 'liberada') && <button className="btn" onClick={() => setDescreverLote(true)}><Icone nome="ia" tam={16} />Descrever sem texto (fotos)</button>}
          {souDono && selPendentes.length > 0 && <button className="btn btn-perigo" onClick={() => setExcluirLote(true)}><Icone nome="lixo" tam={16} />Excluir pendentes ({selPendentes.length})</button>}
        </div>
      )}
      {pedirNova && (
        <ModalNova ls={selLinhas} aoFechar={() => setPedirNova(false)}
          aoPedir={(res) => { setPedirNova(false); setSel(new Set()); r.recarregar();
            aviso(res.modo === 'agora' ? `A NOVA começou a corrigir ${res.vistorias} ${res.vistorias === 1 ? 'vistoria' : 'vistorias'} agora.`
              : `${res.vistorias} ${res.vistorias === 1 ? 'vistoria foi' : 'vistorias foram'} para a fila da NOVA (até 1 h).`); }} />
      )}
      {descreverLote && <ModalDescreverLote vistorias={selLinhas.filter((l) => l.etapa !== 'liberada').map((l) => ({ id: l.vistoria_id, codigo: l.codigo_rv ?? l.vistoria_id.slice(0, 8) }))} aoFechar={(mudou) => { setDescreverLote(false); if (mudou) { setSel(new Set()); recarregar(); } }} />}
      {excluirLote && <ModalApagarLote ids={selPendentes.map((l) => l.vistoria_id)} aoFechar={(mudou) => { setExcluirLote(false); if (mudou) { setSel(new Set()); recarregar(); } }} />}
      {liberarLote && <ModalLiberarLote ls={selLinhas.filter((l) => l.etapa !== 'liberada')} aoFechar={(mudou) => { setLiberarLote(false); if (mudou) { setSel(new Set()); recarregar(); } }} />}
      {liberarL && <ModalLiberarCartao l={liberarL} aoFechar={() => setLiberarL(null)} aoLiberar={() => { setLiberarL(null); recarregar(); }} />}
      {est.hist && <Historico id={est.hist} p={p} presenca={presenca} agora={agora} aoFechar={() => est.mudar({ hist: null })} aoMudou={r.recarregar} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cabeçalho: ao vivo + abrir várias
// ---------------------------------------------------------------------------
function Cabecalho({ p, vivo, carregando, urgentes, aoAbrir, nParaNova, aoSelecionarNova }: {
  p: PainelC; vivo: EstadoAoVivo; carregando: boolean; urgentes: LinhaC[]; aoAbrir: (ls: LinhaC[]) => void; nParaNova: number; aoSelecionarNova: () => void;
}) {
  const hora = new Date(p.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <div className="cr-cab">
      <span className={`cr-vivo ${vivo}`} title={vivo === 'ao_vivo' ? 'Recebendo as mudanças na hora' : vivo === 'conectando' ? 'Conectando ao tempo real…' : 'Sem tempo real: atualiza a cada 45 s'}>
        <i aria-hidden="true" />{vivo === 'ao_vivo' ? 'Ao vivo' : vivo === 'conectando' ? 'Conectando…' : 'Atualiza a cada 45 s'}
        <span className="suave">· {carregando ? 'atualizando…' : `atualizado ${hora}`}</span>
      </span>
      <span className="cresce" />
      <button className="btn" disabled={!nParaNova} onClick={aoSelecionarNova}
        title="Marca as vistorias da tela que a NOVA ainda não corrigiu, para corrigir todas de uma vez">
        <Icone nome="ia" tam={16} />Selecionar para a NOVA{nParaNova ? ` (${nParaNova})` : ''}
      </button>
      <button className="btn btn-primario" disabled={!urgentes.length} onClick={() => aoAbrir(urgentes)}
        title="Abre em abas as mais urgentes que ninguém está corrigindo agora">
        <Icone nome="link" tam={16} />Abrir as {urgentes.length || MAX_ABAS} mais urgentes
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------------------
function Indicadores({ p, linhas, presenca, agora, est }: { p: PainelC; linhas: LinhaC[]; presenca: Map<string, PresencaC[]>; agora: number; est: ReturnType<typeof useEstado> }) {
  const abertas = linhas.filter((l) => ABERTAS.includes(l.etapa));
  const pz = abertas.map((l) => prazoDe(l, p, agora));
  const atrasadas = pz.filter((x) => x.sit === 'atrasada').length;
  const vencendo = pz.filter((x) => x.sit === 'perto').length;
  const lib = linhas.filter((l) => l.etapa === 'liberada');
  const noPrazo = lib.filter((l) => prazoDe(l, p, agora).sit === 'cumprido').length;
  const media = lib.length ? lib.reduce((s, l) => s + prazoDe(l, p, agora).horas, 0) / lib.length : null;
  const pessoas = new Set([...presenca.values()].flat().map((x) => x.email));
  const maisAntiga = abertas.reduce<LinhaC | null>((m, l) => (!m || l.chegada < m.chegada ? l : m), null);
  const tiles: { k: string; t: string; v: ReactNode; s: string; cls?: string; acao?: () => void; on?: boolean }[] = [
    { k: 'fila', t: 'Na fila', v: abertas.length, s: maisAntiga ? `mais antiga ${ha(maisAntiga.chegada, agora)}` : 'nada esperando' },
    { k: 'atr', t: 'Atrasadas', v: atrasadas, s: `passaram de ${p.prazo_h} h`, cls: atrasadas ? 'bad' : '', acao: () => est.mudar({ cprazo: est.prazo === 'atrasadas' ? null : 'atrasadas' }), on: est.prazo === 'atrasadas' },
    { k: 'venc', t: 'Vencendo', v: vencendo, s: `acima de ${p.aviso_pct}% do prazo`, cls: vencendo ? 'warn' : '', acao: () => est.mudar({ cprazo: est.prazo === 'vencendo' ? null : 'vencendo' }), on: est.prazo === 'vencendo' },
    { k: 'pes', t: 'Corrigindo agora', v: pessoas.size, s: pessoas.size ? `${[...presenca.values()].flat().length} abas abertas` : 'ninguém com vistoria aberta', cls: pessoas.size ? 'ok' : '' },
    { k: 'lib', t: ROTULO_LIB[est.lib], v: lib.length, s: lib.length ? `${Math.round((noPrazo / lib.length) * 100)}% dentro do prazo` : 'nenhuma ainda' },
    { k: 'med', t: 'Tempo até liberar', v: media == null ? '—' : duracao(media), s: 'média das liberadas no período' },
  ];
  return (
    <div className="cr-kpis">
      {tiles.map((x) => {
        const conteudo = <><span>{x.t}</span><b>{x.v}</b><small>{x.s}</small></>;
        return x.acao
          ? <button key={x.k} className={`cr-kpi clicavel ${x.cls ?? ''}`} aria-pressed={!!x.on} onClick={x.acao} title="Filtrar">{conteudo}</button>
          : <div key={x.k} className={`cr-kpi ${x.cls ?? ''}`}>{conteudo}</div>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fluxo
// ---------------------------------------------------------------------------
function Fluxo({ p, linhas, agora, sel, aoEscolher }: { p: PainelC; linhas: LinhaC[]; agora: number; sel: EtapaC | null; aoEscolher: (e: EtapaC) => void }) {
  return (
    <div className="cr-fluxo" role="group" aria-label="Fluxo da correção — toque para filtrar">
      {ETAPAS_C.map((e, i) => {
        const ls = linhas.filter((l) => l.etapa === e);
        const pz = ls.map((l) => prazoDe(l, p, agora));
        const cont = { ok: pz.filter((x) => x.sit === 'ok' || x.sit === 'cumprido').length, perto: pz.filter((x) => x.sit === 'perto').length, atr: pz.filter((x) => x.sit === 'atrasada' || x.sit === 'estourado').length };
        const velha = ls.reduce<LinhaC | null>((m, l) => (!m || (l.etapa_desde ?? l.chegada) < (m.etapa_desde ?? m.chegada) ? l : m), null);
        return (
          <button key={e} className={`cr-no e-${e}${ls.length ? '' : ' vazio'}`} aria-pressed={sel === e} onClick={() => aoEscolher(e)} title={DICA_ETAPA_C[e]}>
            <span className="cr-no-passo">{i + 1}</span>
            <span className="cr-no-nome">{ROTULO_ETAPA_C[e]}</span>
            <span className="cr-no-num">{ls.length}</span>
            <span className="cr-no-barra" aria-hidden="true">
              {ls.length > 0 && <>
                {cont.ok > 0 && <i className="ok" style={{ flex: cont.ok }} />}
                {cont.perto > 0 && <i className="perto" style={{ flex: cont.perto }} />}
                {cont.atr > 0 && <i className="atr" style={{ flex: cont.atr }} />}
              </>}
            </span>
            <span className="cr-no-info">
              {cont.atr > 0 && e !== 'liberada' ? <b className="atr">{cont.atr} atrasada{cont.atr > 1 ? 's' : ''}</b>
                : e === 'liberada' && ls.length ? `${cont.ok} no prazo` : ls.length ? 'tudo no prazo' : '—'}
              {velha && e !== 'liberada' && <span className="suave"> · desde {ha(velha.etapa_desde ?? velha.chegada, agora).replace('há ', '')}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Visões
// ---------------------------------------------------------------------------
interface PropsVisao {
  p: PainelC; linhas: LinhaC[]; presenca: Map<string, PresencaC[]>; agora: number; mudou: Record<string, number>;
  sel: Set<string>; trocarSel: (id: string) => void; marcarVarias: (ids: string[], marcar: boolean) => void; aoHist: (id: string) => void;
  aoLiberar: (l: LinhaC) => void; aoMover: (l: LinhaC, para: EtapaC) => void;
}

const PERIODO_LIB: Record<Liberadas, string> = { hoje: 'hoje', '7d': 'últimos 7 dias', '30d': 'últimos 30 dias' };
function Quadro(props: PropsVisao & { etapa: EtapaC | null; lib: Liberadas }) {
  const { linhas, etapa, aoMover, lib } = props;
  const [sobre, setSobre] = useState<EtapaC | null>(null);
  const colunas = etapa ? [etapa] : ETAPAS_C.filter((e) => e !== 'chegando' || linhas.some((l) => l.etapa === 'chegando'));
  return (
    <div className="cr-quadro" style={{ ['--cols' as string]: colunas.length }}>
      {colunas.map((e) => {
        const ls = linhas.filter((l) => l.etapa === e);
        const todasCol = ls.length > 0 && ls.every((l) => props.sel.has(l.vistoria_id));
        const algumaCol = ls.some((l) => props.sel.has(l.vistoria_id));
        return (
          <section key={e} className={`cr-col e-${e}${sobre === e ? ' alvo' : ''}`} aria-label={ROTULO_ETAPA_C[e]}
            onDragOver={(ev) => { if (ev.dataTransfer.types.includes('text/rv-vistoria')) { ev.preventDefault(); setSobre(e); } }}
            onDragLeave={() => setSobre((x) => (x === e ? null : x))}
            onDrop={(ev) => { ev.preventDefault(); setSobre(null); const id = ev.dataTransfer.getData('text/rv-vistoria'); const l = linhas.find((x) => x.vistoria_id === id); if (l) aoMover(l, e); }}>
            <header>{e !== 'liberada' && e !== 'chegando' && ls.length > 0 ? (
              <input type="checkbox" className="cr-col-sel" checked={todasCol} ref={(el) => { if (el) el.indeterminate = algumaCol && !todasCol; }}
                onChange={() => props.marcarVarias(ls.map((l) => l.vistoria_id), !todasCol)}
                aria-label={`Selecionar todas de ${ROTULO_ETAPA_C[e]}`} title={`Selecionar todas de ${ROTULO_ETAPA_C[e]}`} />
            ) : null}<i aria-hidden="true" /><span className="cr-col-tit">{ROTULO_ETAPA_C[e]}{e === 'liberada' && <span className="suave" style={{ fontWeight: 500 }}> · {PERIODO_LIB[lib]}</span>}</span><b>{ls.length}</b></header>
            <div className="cr-col-cartoes">
              {ls.map((l) => <Cartao key={l.vistoria_id} l={l} {...props} />)}
              {!ls.length && <p className="suave mini cr-col-vazia">Nenhuma</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function abrir(l: LinhaC) {
  window.open(linkVistoria(l), `rv-vistoria-${l.abrir_id ?? l.vistoria_id}`);
}
/** Clique no cartão (fora dos botões) abre a vistoria numa aba nova; botão do meio também. */
function aoClicarCartao(l: LinhaC) {
  return {
    onClick: (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a,button,input,label')) return; abrir(l); },
    onAuxClick: (e: React.MouseEvent) => { if (e.button === 1 && !(e.target as HTMLElement).closest('a,button,input,label')) { e.preventDefault(); abrir(l); } },
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) abrir(l); },
  };
}

function Cartao({ l, p, presenca, agora, mudou, sel, trocarSel, aoHist, aoLiberar }: PropsVisao & { l: LinhaC }) {
  const pz = prazoDe(l, p, agora);
  const ps = presenca.get(l.vistoria_id) ?? [];
  const c = l.correcoes;
  return (
    <article className={`cr-cartao pz-${pz.sit}${mudou[l.vistoria_id] ? ' mudou' : ''}${sel.has(l.vistoria_id) ? ' sel' : ''}`} tabIndex={0}
      aria-label={`${l.codigo_rv ?? ''} ${l.endereco ?? ''} — abrir numa aba nova`} {...aoClicarCartao(l)}
      draggable={l.etapa !== 'liberada' && l.etapa !== 'chegando'}
      onDragStart={(ev) => { ev.dataTransfer.setData('text/rv-vistoria', l.vistoria_id); ev.dataTransfer.effectAllowed = 'move'; }}>
      <div className="cr-c-topo">
        <input type="checkbox" checked={sel.has(l.vistoria_id)} onChange={() => trocarSel(l.vistoria_id)} aria-label="Selecionar para abrir em abas" />
        <span className={`cr-tipo t-${l.tipo}`} title={rotuloTipo(l.tipo)}>{LETRA_TIPO[l.tipo] ?? '·'}</span>
        <a className="cr-c-cod" href={linkVistoria(l)} target={`rv-vistoria-${l.abrir_id ?? l.vistoria_id}`} rel="opener">{l.codigo_rv ?? 'Sem código'}<Icone nome="link" tam={13} /></a>
        <span className="cresce" />
        {ps.length > 0 && <Avatares ps={ps} agora={agora} />}
      </div>
      <div className="cr-c-end" title={l.endereco ?? ''}>{l.endereco ?? 'Sem endereço'}</div>
      <div className="cr-c-sub">{nomeImob(l.imobiliaria)} · {l.vistoriador ?? '—'}</div>
      <BarraPrazo pz={pz} />
      <div className="cr-chips">
        {l.etapa === 'chegando' && <span className="cr-chip">Fotos {l.fotos_confirmadas}/{l.total_fotos}</span>}
        {l.ia_progresso ? <ProgressoNova l={l} />
          : <>
            {l.ia_rodando > 0 && <span className="cr-chip ia vivo">NOVA revisando</span>}
            {l.ia_na_fila > 0 && !l.ia_rodando && <span className="cr-chip ia">NOVA na fila</span>}
          </>}
        {c.a_decidir > 0 && <span className="cr-chip ia" title="Correções da NOVA esperando aceitar ou desfazer">{c.a_decidir} a decidir</span>}
        {c.a_decidir === 0 && c.ia > 0 && <span className="cr-chip mudo" title="Correções da NOVA">NOVA {c.ia}</span>}
        {l.achados_abertos > 0 && <ChipApontamentos l={l} />}
        {l.refazer_pendentes > 0 && <span className="cr-chip bad">{l.refazer_pendentes} refazer</span>}
        {l.reenvio_pendente > 0 && <span className="cr-chip bad">Reenvio pedido</span>}
        {l.correcao_ok_em && l.etapa === 'liberar' && <span className="cr-chip ok" title={`Por ${l.correcao_ok_por ?? '—'}`}>Correção concluída</span>}
      </div>
      <div className="cr-c-rodape">
        {ps.length > 0 ? (
          <span className="cr-agora"><i aria-hidden="true" />{nomesCurtos(ps)} corrigindo agora</span>
        ) : l.ultima ? (
          <span className="suave" title={new Date(l.ultima.em).toLocaleString('pt-BR')}>{l.ultima.quem ?? '—'} {l.ultima.o_que} · {ha(l.ultima.em, agora)}</span>
        ) : (
          <span className="suave">Chegou {ha(l.chegada, agora)}</span>
        )}
        {l.etapa === 'liberar' && <button className="btn btn-ok btn-p" onClick={() => aoLiberar(l)} title="Liberar o laudo para a imobiliária"><Icone nome="ok" tam={14} />Liberar</button>}
        <button className="btn btn-fantasma btn-p" onClick={() => aoHist(l.vistoria_id)} title="O que foi feito, antes e depois"><Icone nome="relogio" tam={14} />Histórico</button>
      </div>
    </article>
  );
}

/** Liberar várias de uma vez (Tiago, 26/11/2026): as mesmas regras do Liberar de cada vistoria. Confere o que falta
 *  em cada uma; libera só as que podem e mostra as que ficaram de fora e por quê. Uma por vez, na ordem da tela. */
function ModalLiberarLote({ ls, aoFechar }: { ls: LinhaC[]; aoFechar: (mudou: boolean) => void }) {
  const idDe = (l: LinhaC) => (DEMO && l.abrir_id ? l.abrir_id : l.vistoria_id);
  const chave = ls.map((l) => l.vistoria_id).join(',');
  const b = useCarregar(async () => {
    const r = await Promise.all(ls.map(async (l) => {
      try { const d = await dados.bloqueiosLiberacao(idDe(l)); return { l, pode: podeLiberar(d), bloqueios: d.bloqueios ?? [], master: !!d.master, erro: '' }; }
      catch (e) { return { l, pode: false, bloqueios: [], master: false, erro: mensagemErro(e) }; }
    }));
    return r;
  }, [chave]);
  const aviso = useAviso();
  const [feitas, setFeitas] = useState<Record<string, 'ok' | string>>({});
  const [rodando, setRodando] = useState(false);
  const prontas = (b.dados ?? []).filter((x) => x.pode);
  const fora = (b.dados ?? []).filter((x) => !x.pode);
  const nOk = Object.values(feitas).filter((v) => v === 'ok').length;
  const acabou = !rodando && Object.keys(feitas).length > 0;
  async function liberarTodas() {
    setRodando(true);
    let ok = 0;
    for (const x of prontas) {
      try {
        await dados.liberar(idDe(x.l));
        avisarAbas(x.l.vistoria_id);
        ok++;
        setFeitas((f) => ({ ...f, [x.l.vistoria_id]: 'ok' }));
      } catch (e) {
        setFeitas((f) => ({ ...f, [x.l.vistoria_id]: mensagemErro(e) }));
      }
    }
    setRodando(false);
    if (ok) aviso(`${ok} ${ok === 1 ? 'vistoria liberada' : 'vistorias liberadas'}. Laudos e links já podem ser usados.`);
  }
  return (
    <Modal titulo={`Liberar ${ls.length} ${ls.length === 1 ? 'vistoria' : 'vistorias'}`} aoFechar={() => !rodando && aoFechar(nOk > 0)} largura={620}
      rodape={acabou ? <button className="btn btn-primario" onClick={() => aoFechar(nOk > 0)}>Fechar</button> : <>
        <button className="btn" disabled={rodando} onClick={() => aoFechar(false)}>Voltar</button>
        <button className="btn btn-ok" disabled={!prontas.length || rodando || !b.dados} onClick={liberarTodas}>
          <Icone nome="ok" />{rodando ? `Liberando… ${Object.keys(feitas).length}/${prontas.length}` : `Liberar ${prontas.length} ${prontas.length === 1 ? 'vistoria' : 'vistorias'}`}
        </button>
      </>}>
      <p className="suave pequeno" style={{ margin: 0 }}>Depois de liberadas, as vistorias aparecem para as imobiliárias, os laudos podem ser impressos e os links podem ser gerados. Valem as mesmas regras do Liberar de cada vistoria.</p>
      {b.erro ? <Erro erro={b.erro} tentar={b.recarregar} /> : !b.dados ? <Carregando texto={`Conferindo o que falta em ${ls.length} ${ls.length === 1 ? 'vistoria' : 'vistorias'}…`} /> : (
        <>
          {prontas.length > 0 && (
            <div>
              <div className="forte" style={{ marginBottom: 6 }}>Prontas para liberar ({prontas.length})</div>
              <ul className="checklist">
                {prontas.map((x) => {
                  const f = feitas[x.l.vistoria_id];
                  return (
                    <li key={x.l.vistoria_id} className={f && f !== 'ok' ? 'bloqueia' : 'ok'}>
                      <span className="marca-check"><Icone nome={f && f !== 'ok' ? 'fechar' : 'ok'} tam={16} /></span>
                      <div>
                        <div className="forte">{x.l.codigo_rv ?? 'Vistoria'} · {x.l.endereco}</div>
                        <div className="suave pequeno">{nomeImob(x.l.imobiliaria)}{x.bloqueios.length > 0 ? ` · liberada com ${x.bloqueios.length} ${x.bloqueios.length === 1 ? 'pendência' : 'pendências'} (fica registrado)` : ''}{f === 'ok' ? ' · liberada' : f ? ` · ${f}` : ''}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {fora.length > 0 && (
            <div>
              <div className="forte" style={{ marginBottom: 6 }}>Ficam de fora ({fora.length})</div>
              <ul className="checklist">
                {fora.map((x) => (
                  <li key={x.l.vistoria_id} className="bloqueia">
                    <span className="marca-check"><Icone nome="fechar" tam={16} /></span>
                    <div>
                      <div className="forte">{x.l.codigo_rv ?? 'Vistoria'} · {x.l.endereco}</div>
                      <div className="suave pequeno">{x.erro || (x.bloqueios.length ? x.bloqueios.map((k) => k.mensagem).join(' · ') : 'Ainda não foi concluída e enviada pelo app.')}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

 /** Liberar direto do cartão: as mesmas regras do Liberar da vistoria (rv_bloqueios_liberacao / rv_liberar). */
function ModalLiberarCartao({ l, aoFechar, aoLiberar }: { l: LinhaC; aoFechar: () => void; aoLiberar: () => void }) {
  const id = DEMO && l.abrir_id ? l.abrir_id : l.vistoria_id;
  const b = useCarregar(() => dados.bloqueiosLiberacao(id), [id]);
  const aviso = useAviso();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const pode = !!b.dados && podeLiberar(b.dados);
  const bloqueios = b.dados?.bloqueios ?? [];
  async function liberar() {
    setSalvando(true); setErro('');
    try {
      await dados.liberar(id);
      avisarAbas(l.vistoria_id);
      aviso(`${l.codigo_rv ?? 'Vistoria'} liberada. Laudo e links já podem ser usados.`);
      aoLiberar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={`Liberar ${l.codigo_rv ?? 'vistoria'}`} aoFechar={aoFechar} largura={560}
      rodape={<>
        <button className="btn" onClick={aoFechar}>Voltar</button>
        <a className="btn" href={linkVistoria(l)} target={`rv-vistoria-${l.abrir_id ?? l.vistoria_id}`} rel="opener"><Icone nome="link" tam={16} />Abrir a vistoria</a>
        <button className="btn btn-ok" disabled={!pode || salvando} onClick={liberar}><Icone nome="ok" />{salvando ? 'Liberando…' : 'Liberar vistoria'}</button>
      </>}>
      <p style={{ margin: 0 }}><b>{l.endereco}</b><br /><span className="suave">{nomeImob(l.imobiliaria)} · {rotuloTipo(l.tipo)}</span></p>
      <p className="suave pequeno" style={{ margin: 0 }}>Depois de liberada, a vistoria aparece para a imobiliária, o laudo pode ser impresso e os links podem ser gerados.</p>
      {b.erro ? <Erro erro={b.erro} tentar={b.recarregar} /> : !b.dados ? <Carregando texto="Conferindo o que falta…" /> : bloqueios.length === 0 ? (
        <div className="aviso aviso-ok" style={{ margin: 0 }}><Icone nome="ok" /><span>Nada pendente.</span></div>
      ) : (
        <ul className="checklist">
          {bloqueios.map((x) => (
            <li key={x.codigo} className="bloqueia">
              <span className="marca-check"><Icone nome="fechar" tam={16} /></span>
              <div><div className="forte">{x.mensagem}</div></div>
            </li>
          ))}
        </ul>
      )}
      {b.dados && pode && b.dados.master && bloqueios.length > 0 && (
        <div className="aviso aviso-info" style={{ margin: 0 }}><Icone nome="info" /><span><b>Liberação com pendências.</b> Os pontos acima não impedem: a vistoria é liberada assim mesmo e fica registrado quais pendências havia.</span></div>
      )}
      {b.dados && pode && b.dados.bloqueios.some((x) => x.codigo === 'nao_concluida') && (
        <div className="aviso aviso-erro" style={{ margin: 0 }}><Icone nome="alerta" /><span><b>A vistoria não foi concluída no app.</b> Você pode liberar assim mesmo: o laudo sai com o que já chegou ao servidor, e o que ainda estiver só no celular do vistoriador fica de fora. Fica registrado.</span></div>
      )}
      {b.dados && !pode && <div className="aviso aviso-erro" style={{ margin: 0 }}><Icone nome="alerta" /><span>{b.dados.master ? 'Vistoria que ainda não foi concluída e enviada pelo app não pode ser liberada.' : 'Resolva os pontos acima para liberar.'}</span></div>}
      {erro && <div className="aviso aviso-erro" style={{ margin: 0 }}><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

/** "12 itens a conferir": quantos itens têm apontamento (alta ou média); o total de apontamentos vai na dica. */
function ChipApontamentos({ l }: { l: LinhaC }) {
  const itens = l.itens_apontados ?? 0;
  const n = l.achados_abertos;
  return (
    <span className="cr-chip warn" title={`${n} apontamento${n > 1 ? 's' : ''} da NOVA em aberto (os leves não contam)`}>
      {itens ? `${itens} ${itens === 1 ? 'item' : 'itens'} a conferir` : `${n} apontamento${n > 1 ? 's' : ''}`}
    </span>
  );
}

/** NOVA trabalhando: na fila / corrigindo agora, com quantos itens já foram. */
function ProgressoNova({ l }: { l: LinhaC }) {
  const pg = l.ia_progresso!;
  const feitos = Math.max(0, pg.total - pg.faltam);
  const pct = pg.total ? Math.round((feitos / pg.total) * 100) : 0;
  const rotulo = feitos === 0 && !l.ia_rodando ? (l.ia_urgente ? 'NOVA começando agora' : 'NOVA na fila (até 1 h)') : `NOVA corrigindo ${feitos}/${pg.total}`;
  return (
    <span className={`cr-nova${feitos > 0 || l.ia_rodando ? ' vivo' : ''}`} title={l.ia_urgente ? 'Pedido como “agora”' : 'Pela fila do lote (metade do preço)'}>
      <span className="cr-nova-txt"><Icone nome="ia" tam={13} />{rotulo}</span>
      <span className="cr-nova-trilho"><i style={{ width: `${Math.max(3, pct)}%` }} /></span>
    </span>
  );
}

/** Confirmação do "Corrigir com a NOVA": o que acontece em cada uma, quanto custa e em que modo. */
function ModalNova({ ls, aoFechar, aoPedir }: { ls: LinhaC[]; aoFechar: () => void; aoPedir: (r: ResultadoNova) => void }) {
  const ids = useMemo(() => ls.map((l) => l.vistoria_id), [ls]);
  const previa = useCarregar(() => corrigirComNova(ids, 'previa'), [ids.join(',')]);
  const [modo, setModo] = useState<'lote' | 'agora'>('lote');
  const [enviando, setEnviando] = useState(false);
  const aviso = useAviso();
  const pv = previa.dados;
  const nome = new Map(ls.map((l) => [l.vistoria_id, l]));
  const vao = pv?.linhas.filter((x) => !x.motivo) ?? [];
  const fora = pv?.linhas.filter((x) => x.motivo) ?? [];
  const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  async function pedir() {
    setEnviando(true);
    try {
      aoPedir(await corrigirComNova(vao.map((x) => x.vistoria_id), modo));
    } catch (e) {
      aviso(mensagemErro(e), true);
      setEnviando(false);
    }
  }
  return (
    <Modal titulo="Corrigir com a NOVA" aoFechar={aoFechar} largura={620}
      rodape={<>
        <button className="btn" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-primario" disabled={!vao.length || enviando} onClick={pedir}>
          <Icone nome="ia" tam={16} />{enviando ? 'Enviando…' : vao.length ? `Corrigir ${vao.length} ${vao.length === 1 ? 'vistoria' : 'vistorias'} ${modo === 'agora' ? 'agora' : 'pela fila'}` : 'Nada para corrigir'}
        </button>
      </>}>
      {previa.erro && !pv ? <Erro erro={previa.erro} tentar={previa.recarregar} /> : !pv ? <Carregando texto="Conferindo o que falta corrigir…" /> : (
        <>
          <p style={{ margin: 0 }}>
            A NOVA corrige o texto e aponta o que conferir nas fotos de <b>{vao.length} {vao.length === 1 ? 'vistoria' : 'vistorias'}</b> ({pv.itens} itens).
            Ninguém precisa abrir as vistorias: depois é só entrar em cada uma para aceitar ou ajustar.
          </p>
          <div className="cr-modos" role="radiogroup" aria-label="Como corrigir">
            <label className={`cr-modo${modo === 'lote' ? ' sel' : ''}`}>
              <input type="radio" name="modoNova" checked={modo === 'lote'} onChange={() => setModo('lote')} />
              <span><b>Pela fila</b><small>Fica pronta em até 1 hora</small></span>
              <em>{reais(pv.custo_lote)}</em>
            </label>
            <label className={`cr-modo${modo === 'agora' ? ' sel' : ''}`}>
              <input type="radio" name="modoNova" checked={modo === 'agora'} onChange={() => setModo('agora')} />
              <span><b>Agora</b><small>Começa em segundos, preço cheio</small></span>
              <em>{reais(pv.custo_agora)}</em>
            </label>
          </div>
          <div className="cr-nova-lista">
            {vao.map((x) => { const l = nome.get(x.vistoria_id); return (
              <div key={x.vistoria_id} className="cr-nova-linha">
                <Icone nome="ok" tam={15} /><b>{l?.codigo_rv ?? '—'}</b><span className="cresce suave">{l?.endereco}</span>
                <span className="mini">{x.itens} itens{x.na_fila ? ` · ${x.na_fila} já na fila` : ''}</span>
              </div>
            ); })}
            {fora.map((x) => { const l = nome.get(x.vistoria_id); return (
              <div key={x.vistoria_id} className="cr-nova-linha fora">
                <Icone nome="info" tam={15} /><b>{l?.codigo_rv ?? '—'}</b><span className="cresce suave">{l?.endereco}</span>
                <span className="mini">{x.motivo} Fica de fora.</span>
              </div>
            ); })}
          </div>
          <p className="suave mini" style={{ margin: 0 }}>
            Valores estimados pela média dos últimos 30 dias. Vale o limite de {reais(1.5)} por vistoria e o orçamento do mês: passou disso, o resto
            é corrigido no modo mais simples.{pv.politica === 'minimo' ? ' Atenção: o orçamento do mês acabou, a NOVA está no modo mais simples (sem olhar as fotos).' : ''}
          </p>
        </>
      )}
    </Modal>
  );
}

function BarraPrazo({ pz, curta }: { pz: PrazoC; curta?: boolean }) {
  const w = Math.min(100, (pz.pct / 1) * 100);
  return (
    <div className={`cr-prazo pz-${pz.sit}${curta ? ' curta' : ''}`} title={`${duracao(pz.horas)} desde que chegou`}>
      <span className="cr-prazo-trilho" aria-hidden="true"><i style={{ width: `${w}%` }} />{pz.pct > 1 && <em style={{ width: `${Math.min(100, (pz.pct - 1) * 200)}%` }} />}</span>
      <span className="cr-prazo-txt">{pz.texto}</span>
    </div>
  );
}

function Avatares({ ps, agora }: { ps: PresencaC[]; agora: number }) {
  return (
    <span className="cr-avs" title={ps.map((x) => `${x.nome ?? x.email} — aberta ${ha(x.desde, agora)}`).join('\n')}>
      {ps.slice(0, 3).map((x) => <span key={x.email} className="cr-av" style={{ ['--h' as string]: matiz(x.email) }}>{iniciais(x.nome ?? x.email)}</span>)}
      {ps.length > 3 && <span className="cr-av mais">+{ps.length - 3}</span>}
    </span>
  );
}

function Lista({ p, linhas, presenca, agora, mudou, sel, trocarSel, aoHist }: PropsVisao) {
  const todas = linhas.length > 0 && linhas.every((l) => sel.has(l.vistoria_id));
  return (
    <div className="card cr-tabela-caixa">
      <table className="cr-tabela">
        <thead>
          <tr>
            <th><input type="checkbox" checked={todas} aria-label="Selecionar todas" onChange={() => linhas.forEach((l) => { if (todas || !sel.has(l.vistoria_id)) trocarSel(l.vistoria_id); })} /></th>
            <th>Vistoria</th><th>Etapa</th><th>Prazo</th><th>NOVA e pendências</th><th>Agora / última ação</th><th />
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const pz = prazoDe(l, p, agora);
            const ps = presenca.get(l.vistoria_id) ?? [];
            return (
              <tr key={l.vistoria_id} className={`pz-${pz.sit}${mudou[l.vistoria_id] ? ' mudou' : ''}`} tabIndex={0} {...aoClicarCartao(l)}>
                <td><input type="checkbox" checked={sel.has(l.vistoria_id)} onChange={() => trocarSel(l.vistoria_id)} aria-label="Selecionar" /></td>
                <td className="cr-t-vist">
                  <span className="linha" style={{ gap: 6 }}>
                    <span className={`cr-tipo t-${l.tipo}`} title={rotuloTipo(l.tipo)}>{LETRA_TIPO[l.tipo] ?? '·'}</span>
                    <a className="cr-c-cod" href={linkVistoria(l)} target={`rv-vistoria-${l.abrir_id ?? l.vistoria_id}`} rel="opener">{l.codigo_rv ?? 'Sem código'}<Icone nome="link" tam={13} /></a>
                  </span>
                  <span className="cr-t-end">{l.endereco}</span>
                  <span className="suave mini">{nomeImob(l.imobiliaria)} · {l.vistoriador ?? '—'} · {l.cidade ? nomeLugar(l.cidade) : 'sem cidade'}</span>
                </td>
                <td><span className={`cr-etapa e-${l.etapa}`}><i />{CURTO_ETAPA_C[l.etapa]}</span><span className="suave mini" style={{ display: 'block' }}>{ha(l.etapa_desde, agora)}</span></td>
                <td style={{ minWidth: 150 }}><BarraPrazo pz={pz} curta /></td>
                <td>
                  <div className="cr-chips">
                    {l.ia_progresso ? <ProgressoNova l={l} /> : l.ia_rodando > 0 ? <span className="cr-chip ia vivo">NOVA revisando</span> : null}
                    {l.correcoes.a_decidir > 0 && <span className="cr-chip ia">{l.correcoes.a_decidir} a decidir</span>}
                    {l.achados_abertos > 0 && <ChipApontamentos l={l} />}
                    {l.refazer_pendentes > 0 && <span className="cr-chip bad">{l.refazer_pendentes} refazer</span>}
                    {l.etapa === 'chegando' && <span className="cr-chip">Fotos {l.fotos_confirmadas}/{l.total_fotos}</span>}
                    {!l.ia_progresso && !l.ia_rodando && !l.correcoes.a_decidir && !l.achados_abertos && !l.refazer_pendentes && l.etapa !== 'chegando' && <span className="suave mini">—</span>}
                  </div>
                </td>
                <td>
                  {ps.length > 0 ? <span className="cr-agora"><i aria-hidden="true" />{nomesCurtos(ps)}</span>
                    : l.ultima ? <span className="mini">{l.ultima.quem} {l.ultima.o_que} <span className="suave">· {ha(l.ultima.em, agora)}</span></span>
                      : <span className="suave mini">Ninguém mexeu</span>}
                </td>
                <td><button className="btn btn-fantasma btn-p" onClick={() => aoHist(l.vistoria_id)}><Icone nome="relogio" tam={14} />Histórico</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Linha do tempo de prazos: cada vistoria é uma barra da chegada até agora, com o prazo marcado. */
function Prazos({ p, linhas, presenca, agora, mudou, aoHist }: PropsVisao) {
  const abertas = linhas.filter((l) => l.etapa !== 'liberada');
  const ls = abertas.length ? abertas : linhas;
  const ini = Math.min(...ls.map((l) => +new Date(l.chegada)), agora - p.prazo_h * 3600000);
  const fim0 = Math.max(agora + 6 * 3600000, ...ls.map((l) => +new Date(l.prazo_em)));
  const fim = fim0 + (fim0 - ini) * 0.16; // folga à direita para o texto do prazo
  const x = (t: number) => `${((t - ini) / (fim - ini)) * 100}%`;
  const marcas: number[] = [];
  const passoH = (fim - ini) / 3600000 > 72 ? 24 : (fim - ini) / 3600000 > 30 ? 12 : 6;
  for (let t = Math.ceil(ini / (passoH * 3600000)) * passoH * 3600000; t <= fim; t += passoH * 3600000) marcas.push(t);
  const fmt = (t: number) => new Date(t).toLocaleString('pt-BR', passoH >= 24 ? { day: '2-digit', month: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="card cr-gantt">
      <div className="cr-g-eixo" aria-hidden="true">
        <span />
        <div className="cr-g-trilha">
          {marcas.map((t) => <span key={t} style={{ left: x(t) }}>{fmt(t)}</span>)}
          <b style={{ left: x(agora) }}>agora</b>
        </div>
      </div>
      {ordenar(ls, 'urgencia', p, agora).map((l) => {
        const pz = prazoDe(l, p, agora);
        const c = +new Date(l.chegada);
        const ate = l.etapa === 'liberada' && l.liberada_em ? +new Date(l.liberada_em) : agora;
        const pr = +new Date(l.prazo_em);
        const ps = presenca.get(l.vistoria_id) ?? [];
        return (
          <div key={l.vistoria_id} className={`cr-g-linha${mudou[l.vistoria_id] ? ' mudou' : ''}`} tabIndex={0} {...aoClicarCartao(l)}>
            <div className="cr-g-rot">
              <span className={`cr-etapa e-${l.etapa}`}><i />{CURTO_ETAPA_C[l.etapa]}</span>
              <a className="cr-c-cod" href={linkVistoria(l)} target={`rv-vistoria-${l.abrir_id ?? l.vistoria_id}`} rel="opener">{l.codigo_rv ?? '—'}</a>
              <span className="suave mini cr-g-end">{l.endereco}</span>
            </div>
            <div className="cr-g-trilha">
              <span className="cr-g-prazo" style={{ left: x(pr) }} title={`Prazo: ${new Date(pr).toLocaleString('pt-BR')}`} />
              <span className={`cr-g-barra pz-${pz.sit}`} style={{ left: x(c), width: `calc(${x(ate)} - ${x(c)})` }} title={pz.texto}>
                {ps.length > 0 && <Avatares ps={ps} agora={agora} />}
              </span>
              <span className={`cr-g-txt pz-${pz.sit}`} style={{ left: `calc(${x(Math.max(ate, pr))} + 6px)` }}>{pz.texto}</span>
              <span className="cr-g-agora" style={{ left: x(agora) }} />
            </div>
            <button className="btn btn-fantasma btn-p" onClick={() => aoHist(l.vistoria_id)} aria-label="Histórico"><Icone nome="relogio" tam={14} /></button>
          </div>
        );
      })}
      <ul className="vt-legenda cr-g-leg">
        <li><i className="cr-leg ok" />No prazo</li><li><i className="cr-leg perto" />Vencendo</li><li><i className="cr-leg atr" />Atrasada</li>
        <li><i className="cr-leg prazo" />Fim do prazo ({p.prazo_h} h)</li><li><i className="cr-leg agora" />Agora</li>
      </ul>
    </div>
  );
}

function Pessoas(props: PropsVisao) {
  const { p, linhas, presenca } = props;
  const grupos = new Map<string, { nome: string; ls: LinhaC[]; agora: boolean }>();
  for (const l of linhas) {
    const ps = presenca.get(l.vistoria_id) ?? [];
    if (ps.length) {
      for (const x of ps) {
        const g = grupos.get(x.email) ?? { nome: x.nome ?? x.email, ls: [], agora: true };
        g.ls.push(l); grupos.set(x.email, g);
      }
    } else if (l.etapa === 'liberada') {
      const k = `lib:${l.revisor ?? '—'}`;
      const g = grupos.get(k) ?? { nome: l.revisor ?? '—', ls: [], agora: false };
      g.ls.push(l); grupos.set(k, g);
    } else {
      const g = grupos.get('-') ?? { nome: 'Ninguém corrigindo agora', ls: [], agora: false };
      g.ls.push(l); grupos.set('-', g);
    }
  }
  const ordem = [...grupos.entries()].sort(([ka, a], [kb, b]) => (Number(b.agora) - Number(a.agora)) || (ka === '-' ? -1 : kb === '-' ? 1 : 0) || a.nome.localeCompare(b.nome));
  return (
    <div className="cr-pessoas">
      {ordem.map(([k, g]) => (
        <section key={k} className="card cr-pessoa">
          <header>
            {k === '-' ? <span className="cr-av vazio">?</span> : <span className="cr-av" style={{ ['--h' as string]: matiz(k.replace(/^lib:/, '')) }}>{iniciais(g.nome)}</span>}
            <div className="cresce">
              <b>{g.nome}</b>
              <span className="suave mini">
                {k === '-' ? `${g.ls.length} esperando alguém abrir` : g.agora ? `com ${g.ls.length} ${g.ls.length === 1 ? 'vistoria aberta' : 'vistorias abertas'} agora` : `liberou ${g.ls.length} no período`}
              </span>
            </div>
            {g.agora && <span className="cr-agora"><i aria-hidden="true" />corrigindo</span>}
          </header>
          <div className="cr-pessoa-cartoes">{g.ls.map((l) => <Cartao key={`${k}-${l.vistoria_id}`} l={l} {...props} />)}</div>
        </section>
      ))}
      {!ordem.length && <p className="suave">Ninguém.</p>}
      {p.presenca.length === 0 && <p className="suave mini">Ninguém está com vistoria aberta agora.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Histórico (painel lateral)
// ---------------------------------------------------------------------------
const ICONE_PASSO: Record<string, Parameters<typeof Icone>[0]['nome']> = {
  app: 'camera', fotos: 'foto', nova: 'ia', nova_erro: 'alerta', nova_corrigiu: 'ia', corrigiu: 'lapis', aceitou: 'ok', desfez: 'desfazer',
  achado: 'ok', refazer: 'refazer', reenvio: 'refazer', reenvio_feito: 'camera', midia: 'foto', abriu: 'olho', liberou: 'cadeado', situacao: 'info',
  dados: 'lapis', pdf: 'imprimir', link: 'link',
};

function Historico({ id, p, presenca, agora, aoFechar, aoMudou }: { id: string; p: PainelC; presenca: Map<string, PresencaC[]>; agora: number; aoFechar: () => void; aoMudou: () => void }) {
  const l = p.linhas.find((x) => x.vistoria_id === id) ?? null;
  const h = useCarregar(() => historicoCorrecao(id), [id]);
  const aviso = useAviso();
  const [abertos, setAbertos] = useState<Set<number>>(new Set());
  const [salvando, setSalvando] = useState(false);
  // recarrega a linha do tempo quando a vistoria muda em outra aba
  const recarregarH = h.recarregar;
  useEffect(() => ouvirCorrecao(() => recarregarH(), { vistoriaId: id }), [id, recarregarH]);
  useEffect(() => { if (l) recarregarH(); }, [l?.ultima?.em, l?.etapa, recarregarH]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);

  async function concluir(okC: boolean) {
    setSalvando(true);
    try {
      await concluirCorrecao(id, okC);
      aviso(okC ? 'Correção concluída: foi para “Aguardando liberação”.' : 'Correção reaberta.');
      aoMudou();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  const passos = h.dados ?? [];
  const fases = l ? fasesDe(l, passos, agora) : [];
  const pz = l ? prazoDe(l, p, agora) : null;
  const ps = presenca.get(id) ?? [];
  return (
    <div className="cr-gaveta-fundo" onClick={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <aside className="cr-gaveta" role="dialog" aria-modal="true" aria-label="Histórico da vistoria">
        <header className="cr-g-cab">
          <div className="cresce">
            <span className="suave mini">Histórico da vistoria</span>
            <h2>{l?.codigo_rv ?? 'Vistoria'}</h2>
            {l && <p className="cr-g-sub">{l.endereco} · {nomeImob(l.imobiliaria)} · {rotuloTipo(l.tipo)}</p>}
          </div>
          <button className="btn btn-icone" onClick={aoFechar} aria-label="Fechar"><Icone nome="fechar" /></button>
        </header>
        {l && pz && (
          <div className="cr-g-resumo">
            <span className={`cr-etapa e-${l.etapa}`}><i />{ROTULO_ETAPA_C[l.etapa]}</span>
            <BarraPrazo pz={pz} />
            {ps.length > 0 && <span className="cr-agora"><i aria-hidden="true" />{nomesCurtos(ps)} {ps.length > 1 ? 'estão' : 'está'} nesta vistoria agora</span>}
            <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
              <a className="btn btn-primario" href={linkVistoria(l)} target={`rv-vistoria-${l.abrir_id ?? l.vistoria_id}`} rel="opener"><Icone nome="link" tam={16} />Abrir em nova aba</a>
              {l.etapa !== 'liberada' && l.etapa !== 'chegando' && (l.correcao_ok_em
                ? <button className="btn" disabled={salvando} onClick={() => concluir(false)}><Icone nome="desfazer" tam={16} />Reabrir a correção</button>
                : <button className="btn btn-ok" disabled={salvando} onClick={() => concluir(true)} title="Vai para “Aguardando liberação”"><Icone nome="ok" tam={16} />Correção concluída</button>)}
            </div>
          </div>
        )}
        {fases.length > 0 && (
          <div className="cr-fases" aria-label="Tempo em cada fase">
            <div className="cr-fases-barra">
              {fases.map((f) => <span key={f.k} className={`f-${f.k}`} style={{ flex: Math.max(f.h, 0.02) }} title={`${f.t}: ${duracao(f.h)}`} />)}
            </div>
            <ul>
              {fases.map((f) => <li key={f.k}><i className={`f-${f.k}`} />{f.t}<b>{duracao(f.h)}</b></li>)}
            </ul>
          </div>
        )}
        <div className="cr-g-corpo">
          {h.erro && !h.dados ? <Erro erro={h.erro} tentar={h.recarregar} /> : !h.dados ? <Carregando texto="Montando a linha do tempo…" /> : passos.length === 0 ? (
            <p className="suave">Nada registrado ainda.</p>
          ) : (
            <ol className="cr-linha-tempo">
              {passos.map((s, i) => {
                const ant = i > 0 ? passos[i - 1]! : null;
                const gap = ant ? (+new Date(s.de) - +new Date(ant.ate)) / 3600000 : 0;
                const temItens = !!s.itens?.length;
                return (
                  <li key={i} className={`cr-passo p-${s.tipo}`}>
                    {gap >= 0.5 && <span className="cr-espera">{duracao(gap)} depois</span>}
                    <span className="cr-passo-ic"><Icone nome={ICONE_PASSO[s.tipo] ?? 'info'} tam={15} /></span>
                    <div className="cr-passo-txt">
                      <div className="cr-passo-cab">
                        <b>{s.titulo}{s.n > 1 && ['nova_corrigiu', 'corrigiu', 'aceitou', 'desfez', 'achado', 'nova', 'midia'].includes(s.tipo) ? ` (${s.n})` : ''}</b>
                        <span className="suave mini">{quando(s.de)}{s.ate !== s.de && +new Date(s.ate) - +new Date(s.de) > 120000 ? ` a ${hora(s.ate)}` : ''}</span>
                      </div>
                      <span className="suave mini">{s.quem ?? '—'}{s.detalhe ? ` · ${s.detalhe}` : ''}</span>
                      {temItens && (
                        <>
                          <button className="btn btn-fantasma btn-p cr-ver" aria-expanded={abertos.has(i)}
                            onClick={() => setAbertos((a) => { const n = new Set(a); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>
                            {abertos.has(i) ? 'Esconder o antes e depois' : `Ver o antes e depois (${s.itens!.length})`}
                          </button>
                          {abertos.has(i) && <div className="cr-difs">{s.itens!.map((it, k) => <Dif key={k} it={it} />)}</div>}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}

function Dif({ it }: { it: ItemPassoC }) {
  const partes = useMemo(() => difPalavras(it.antes ?? '', it.depois ?? ''), [it.antes, it.depois]);
  return (
    <div className={`cr-dif s-${it.situacao ?? ''}`}>
      <div className="cr-dif-cab">
        <b>{[it.ambiente, it.item].filter(Boolean).join(' › ') || 'Item'}</b>
        {it.situacao && <span className={`cr-chip ${it.situacao === 'desfeita' ? 'bad' : it.situacao === 'aceita' ? 'ok' : 'mudo'}`}>{ROTULO_SIT[it.situacao] ?? it.situacao}</span>}
      </div>
      {it.antes != null && it.depois != null ? (
        <div className="cr-dif-lados">
          <div><span className="suave mini">Antes</span><p>{partes.map((x, k) => (x.t === 'add' ? null : <span key={k} className={x.t === 'del' ? 'del' : ''}>{x.s}</span>))}</p></div>
          <div><span className="suave mini">Depois</span><p>{partes.map((x, k) => (x.t === 'del' ? null : <span key={k} className={x.t === 'add' ? 'add' : ''}>{x.s}</span>))}</p></div>
        </div>
      ) : <p className="mini">{it.depois ?? it.antes}</p>}
    </div>
  );
}
const ROTULO_SIT: Record<string, string> = { aceita: 'Aceita', desfeita: 'Desfeita', aplicada: 'Aplicada (a decidir)', sugerida: 'Sugestão', resolvido: 'Resolvido', ignorado: 'Ignorado' };

/** Diferença por palavras (LCS): o que saiu e o que entrou. */
function difPalavras(a: string, b: string): { t: 'eq' | 'del' | 'add'; s: string }[] {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  if (A.length * B.length > 250000) return [{ t: 'del', s: a }, { t: 'add', s: b }];
  const m = A.length, n = B.length;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) d[i]![j] = A[i] === B[j] ? d[i + 1]![j + 1]! + 1 : Math.max(d[i + 1]![j]!, d[i]![j + 1]!);
  const out: { t: 'eq' | 'del' | 'add'; s: string }[] = [];
  const push = (t: 'eq' | 'del' | 'add', s: string) => { const u = out[out.length - 1]; if (u && u.t === t) u.s += s; else out.push({ t, s }); };
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (A[i] === B[j]) { push('eq', A[i]!); i++; j++; } else if (d[i + 1]![j]! >= d[i]![j + 1]!) { push('del', A[i]!); i++; } else { push('add', B[j]!); j++; }
  }
  while (i < m) push('del', A[i++]!);
  while (j < n) push('add', B[j++]!);
  return out;
}

/** Tempo em cada fase: esperando alguém, corrigindo, com o vistoriador, esperando liberar. */
function fasesDe(l: LinhaC, passos: PassoC[], agora: number): { k: string; t: string; h: number }[] {
  const t = (iso: string | null | undefined) => (iso ? +new Date(iso) : null);
  const chegada = +new Date(l.chegada);
  const humanos = passos.filter((s) => ['abriu', 'aceitou', 'desfez', 'corrigiu', 'refazer', 'achado', 'midia', 'dados'].includes(s.tipo) && +new Date(s.de) >= chegada);
  const inicio = humanos.length ? Math.min(...humanos.map((s) => +new Date(s.de))) : null;
  const fimLib = t(l.liberada_em) ?? agora;
  const concl = t(l.correcao_ok_em);
  const ajustes = passos.filter((s) => s.tipo === 'refazer' || s.tipo === 'reenvio');
  const hAjustes = ajustes.reduce((soma, s) => {
    const volta = passos.find((x) => x.tipo === 'reenvio_feito' && x.de > s.de);
    return soma + ((volta ? +new Date(volta.de) : l.etapa === 'ajustes' ? agora : +new Date(s.de)) - +new Date(s.de)) / 3600000;
  }, 0);
  if (l.etapa === 'chegando') return [];
  const espera = ((inicio ?? (l.etapa === 'pendente' ? agora : fimLib)) - chegada) / 3600000;
  const fimCorr = concl ?? (l.etapa === 'liberada' ? fimLib : agora);
  const correcao = inicio ? Math.max(0, (Math.min(fimCorr, fimLib) - inicio) / 3600000 - hAjustes) : 0;
  const liberar = concl && (l.etapa === 'liberar' || l.etapa === 'liberada') ? Math.max(0, (fimLib - concl) / 3600000) : 0;
  return [
    { k: 'espera', t: 'Esperando alguém', h: Math.max(0, espera) },
    { k: 'correcao', t: 'Corrigindo', h: correcao },
    ...(hAjustes > 0 ? [{ k: 'ajustes', t: 'Com o vistoriador', h: hAjustes }] : []),
    ...(liberar > 0 || l.etapa === 'liberar' ? [{ k: 'liberar', t: 'Esperando liberar', h: liberar }] : []),
  ];
}

// ---------------------------------------------------------------------------
// Apoio
// ---------------------------------------------------------------------------
function CampoBusca({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  useEffect(() => {
    const t = setTimeout(() => { if (v.trim() !== valor) aoMudar(v.trim()); }, 300);
    return () => clearTimeout(t);
  }, [v, valor, aoMudar]);
  return <input className="entrada" style={{ width: '100%' }} placeholder="Código, endereço, imobiliária, vistoriador…" value={v} onChange={(e) => setV(e.target.value)} aria-label="Buscar" />;
}

function ordenar(ls: LinhaC[], o: Ordem, p: PainelC | undefined, agora: number): LinhaC[] {
  const a = [...ls];
  if (o === 'antigas') return a.sort((x, y) => x.chegada.localeCompare(y.chegada));
  if (o === 'recentes') return a.sort((x, y) => y.chegada.localeCompare(x.chegada));
  if (o === 'imob') return a.sort((x, y) => nomeImob(x.imobiliaria).localeCompare(nomeImob(y.imobiliaria)) || x.chegada.localeCompare(y.chegada));
  // urgência: abertas primeiro, pelo tempo que falta (atrasadas no topo); liberadas por último
  const peso = (l: LinhaC) => (l.etapa === 'liberada' ? 1e9 + (agora - +new Date(l.liberada_em ?? l.chegada)) / 1000 : p ? prazoDe(l, p, agora).restam : 0);
  return a.sort((x, y) => peso(x) - peso(y));
}

function nomePessoa(p: PainelC, email: string): string | null {
  return p.presenca.find((x) => x.email === email)?.nome ?? null;
}
function nomesCurtos(ps: PresencaC[]): string {
  const n = ps.map((x) => (x.nome ?? x.email).split(/\s+/)[0]!);
  return n.length <= 2 ? n.join(' e ') : `${n.slice(0, 2).join(', ')} e mais ${n.length - 2}`;
}
function matiz(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function quando(iso: string): string {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(Date.now() - 86400000);
  const mesmoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (mesmoDia(d, hoje)) return `hoje ${hora(iso)}`;
  if (mesmoDia(d, ontem)) return `ontem ${hora(iso)}`;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hora(iso)}`;
}

function opcoesFiltro(p: PainelC) {
  const conta = <K,>(ks: K[]) => { const m = new Map<K, number>(); for (const k of ks) m.set(k, (m.get(k) ?? 0) + 1); return m; };
  const im = conta(p.linhas.map((l) => l.imob_id ?? '-'));
  const nomesIm = new Map(p.linhas.map((l) => [l.imob_id ?? '-', l.imob_id ? nomeImob(l.imobiliaria) : 'Sem imobiliária']));
  const vs = conta(p.linhas.filter((l) => l.vistoriador_email).map((l) => l.vistoriador_email!));
  const nomesV = new Map(p.linhas.map((l) => [l.vistoriador_email ?? '', l.vistoriador ?? l.vistoriador_email ?? '']));
  const pessoas = new Map<string, string>();
  for (const x of p.presenca) pessoas.set(x.email, x.nome ?? x.email);
  return {
    imobs: [...im.entries()].map(([k, c]) => [k, nomesIm.get(k)!, c] as const).sort((a, b) => a[1].localeCompare(b[1])),
    tipos: [...conta(p.linhas.map((l) => l.tipo)).entries()].sort(),
    vists: [...vs.entries()].map(([k, c]) => [k, nomesV.get(k) ?? k, c] as const).sort((a, b) => a[1].localeCompare(b[1])),
    cidades: [...conta(p.linhas.map((l) => l.cidade ?? '-')).entries()].sort((a, b) => a[0].localeCompare(b[0])),
    pessoas: [...pessoas.entries()].sort((a, b) => a[1].localeCompare(b[1])),
  };
}

function filtrosAtivos(est: ReturnType<typeof useEstado>, p: PainelC, o: ReturnType<typeof opcoesFiltro>) {
  const a: { k: string; t: string; limpar: Record<string, null> }[] = [];
  if (est.etapa) a.push({ k: 'e', t: `Etapa: ${ROTULO_ETAPA_C[est.etapa]}`, limpar: { cetapa: null } });
  if (est.prazo) a.push({ k: 'p', t: est.prazo === 'atrasadas' ? 'Atrasadas' : est.prazo === 'vencendo' ? 'Vencendo' : 'No prazo', limpar: { cprazo: null } });
  if (est.imob) a.push({ k: 'i', t: `Imobiliária: ${o.imobs.find((x) => x[0] === est.imob)?.[1] ?? est.imob}`, limpar: { cimob: null } });
  if (est.tipo) a.push({ k: 't', t: `Tipo: ${rotuloTipo(est.tipo)}`, limpar: { ctipo: null } });
  if (est.vist) a.push({ k: 'v', t: `Vistoriador: ${o.vists.find((x) => x[0] === est.vist)?.[1] ?? est.vist}`, limpar: { cvist: null } });
  if (est.cidade) a.push({ k: 'c', t: `Cidade: ${est.cidade === '-' ? 'sem cidade' : nomeLugar(est.cidade)}`, limpar: { ccid: null } });
  if (est.quem) a.push({ k: 'q', t: est.quem === '-' ? 'Ninguém corrigindo' : `Pessoa: ${nomePessoa(p, est.quem) ?? est.quem}`, limpar: { cquem: null } });
  if (est.minhas) a.push({ k: 'm', t: 'Só as minhas', limpar: { cminhas: null } });
  if (est.busca) a.push({ k: 'b', t: `Busca: “${est.busca}”`, limpar: { cq: null } });
  return a;
}
