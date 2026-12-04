import { Fragment, createContext, useContext, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { sb } from '../dados/supabase';
import { ROTULO_EXTRA, type Agendamento, type AtribuicaoInfo, type VisitaFrustrada, type CandidatoVistoriador, type Membro } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { AbasMinhasVistorias } from '../ui/AbasMinhasVistorias';
import { irNoPortal, usePodeNoPortal } from '../ui/portal';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useAviso, useCarregar, useCelular } from '../ui/comum';
import { Ciclo, CodigoRV, etapaDe } from '../ui/Ciclo';
import { ChipFrustrada, FrustradaCartao } from '../ui/FrustradaCartao';
import { AvisoCancelada, BotaoCancelarVistoria } from '../ui/CancelarVistoria';
import { DEMO } from '../config';
import { baixarXlsx, type CelulaXlsx } from '../dados/xlsx';
import { rotuloGarantia } from '../ui/Garantia';
import {
  HORARIOS, LIMITE_HORARIO, ROTULO_CHAVES, ROTULO_MOBILIA, corTipo, dataLocal, diaCurto, diaLongo, faixaDe, hojeIso, inicioSemana, mensagemErro,
  periodoDe, quandoTexto, rotuloFaixa, rotuloTipo, somarDias,
} from '../util';

const TIPOS = ['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'];
const SEM_VIST = '—';

const FAIXAS = [...HORARIOS, 'manha', 'tarde', 'outro'];

// Aberta dentro do portal: a "Lista do dia" é a agenda do portal.
const irListaDoPortal = (dia: string) => irNoPortal('agenda', { dia });

export default function Agenda() {
  const conta = useConta();
  const celular = useCelular();
  const listaPortal = usePodeNoPortal('agenda');
  const aviso = useAviso();
  const [qs, setQs] = useSearchParams();
  const dia = qs.get('d') ?? hojeIso();
  const modo = (qs.get('v') as 'semana' | 'dia') ?? 'semana';
  // Dia por vistoriador (Tiago, 03/11/2026): uma coluna por pessoa, para ver a rota e os buracos; arrastar atribui.
  const porVist = modo === 'dia' && qs.get('por') === 'vist' && conta.gestor;
  const [fVist, setFVist] = useState('');
  const [fImob, setFImob] = useState('');
  const [fTipo, setFTipo] = useState('');
  const [fRegiao, setFRegiao] = useState('');
  const [aberto, setAberto] = useState<Agendamento | null>(null);
  const [atribuir, setAtribuir] = useState(false);
  const [exportar, setExportar] = useState(false);

  const de = modo === 'semana' ? inicioSemana(dia) : dia;
  const ate = modo === 'semana' ? somarDias(de, 6) : dia;
  const { dados: lista, erro, carregando, recarregar } = useCarregar(() => dados.agenda(de, ate, conta.escopo), [de, ate, conta.escopo.imobId], [de, ate, conta.escopo.imobId], { aoVivo: 30000 });
  const frus = useCarregar(() => dados.frustradas(de, ate).catch(() => [] as VisitaFrustrada[]), [de, ate, conta.escopo.imobId]);
  // Canceladas do período (laranja; Tiago 26/11/2026). Não contam na lotação nem nas atribuições.
  const canc = useCarregar(async () => {
    if (DEMO) return [] as Agendamento[];
    const r = await sb().rpc('rv_canceladas_periodo', { p_de: de, p_ate: ate, p_imob_id: conta.escopo.imobId ?? null });
    if (r.error) return [] as Agendamento[];
    return ((r.data ?? []) as Record<string, unknown>[]).map((c) => ({
      ...(c as unknown as Agendamento), dia: String(c.dia), cancelada: { motivo: (c.motivo as string) ?? null, por: (c.por as string) ?? null, por_tipo: String(c.por_tipo), em: String(c.em) },
    }));
  }, [de, ate, conta.escopo.imobId]);
  const mapaFrustradas = useMemo(() => new Map((frus.dados ?? []).filter((f) => f.situacao !== 'anulada').map((f) => [f.agenda_id, f])), [frus.dados]);
  const membros = useCarregar(() => (conta.gestor ? dados.membros() : Promise.resolve([])), [conta.gestor]);
  const imobs = useCarregar(() => (conta.gestor ? dados.imobiliarias() : Promise.resolve([])), [conta.gestor]);
  // limite de acompanhadas por horário em cada região = vistoriadores da região − folga (rv_limites_horario)
  const limites = useCarregar(() => dados.limitesHorario().catch(() => []), []);
  const mapaLimites = useMemo(() => new Map((limites.dados ?? []).map((l) => [l.grupo, l.limite])), [limites.dados]);

  const regiaoDe = (a: Agendamento) => a.grupo ?? '';
  const regioes = useMemo(() => [...new Set([...(lista ?? []).map(regiaoDe), ...(imobs.dados ?? []).map((i) => i.regiao ?? '')].filter(Boolean))].sort(), [lista, imobs.dados]);
  const ir = (d: string, v = modo, por: 'hora' | 'vist' = porVist ? 'vist' : 'hora') =>
    setQs(v === 'dia' && por === 'vist' ? { d, v, por } : { d, v }, { replace: true });
  async function soltar(agendaId: string, email: string | null) {
    const a = (lista ?? []).find((x) => x.id === agendaId);
    if (!a || (a.vist_email ?? '').toLowerCase() === (email ?? '')) return;
    const nome = email ? (membros.dados ?? []).find((m) => m.email.toLowerCase() === email)?.nome ?? email : null;
    if (!confirm(email ? `Passar ${a.codigo_rv ?? 'a vistoria'} (${a.imovel ?? ''}) para ${nome}?` : `Tirar o vistoriador de ${a.codigo_rv ?? 'a vistoria'}?`)) return;
    try {
      await dados.atribuirVistoriador(agendaId, email);
      aviso(email ? `Atribuída a ${nome}. Já aparece no app.` : 'Vistoriador retirado.');
      recarregar();
      infos.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  const filtrados = useMemo(
    () => (lista ?? []).filter((a) =>
      (!fVist || (fVist === SEM_VIST ? !a.vist_email : (a.vist_email ?? '').toLowerCase() === fVist)) &&
      (!fImob || a.empresa === fImob) &&
      (!fRegiao || regiaoDe(a) === fRegiao) &&
      (!fTipo || (a.tipo ?? '').toUpperCase() === fTipo)),
    [lista, fVist, fImob, fTipo, fRegiao],
  );
  const comCanceladas = useMemo(() => [...filtrados, ...(canc.dados ?? []).filter((a) =>
    !fVist && (!fImob || a.empresa === fImob) && (!fTipo || (a.tipo ?? '').toUpperCase() === fTipo))], [filtrados, canc.dados, fVist, fImob, fTipo]);
  // Ocupação por dia + horário + região (só acompanhadas; todas as imobiliárias da lista).
  const ocupacao = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    for (const a of lista ?? []) {
      const f = faixaDe(a);
      if (!HORARIOS.includes(f)) continue;
      const k = `${a.dia}|${f}`;
      const r = regiaoDe(a) || 'Sem região';
      if (fRegiao && r !== fRegiao) continue;
      const x = m.get(k) ?? new Map<string, number>();
      x.set(r, (x.get(r) ?? 0) + 1);
      m.set(k, x);
    }
    return m;
  }, [lista, fRegiao]);
  const dias = useMemo(() => {
    if (modo === 'dia') return [dia];
    const ds = Array.from({ length: 7 }, (_, i) => somarDias(de, i));
    return ds.filter((d, i) => i < 6 || filtrados.some((a) => a.dia === d));
  }, [modo, dia, de, filtrados]);
  const faixas = FAIXAS.filter((f) => HORARIOS.includes(f) || filtrados.some((a) => faixaDe(a) === f));
  const semVist = (lista ?? []).filter((a) => !a.vist_email);
  // Andamento da atribuição automática (sugestões para aprovar, motivo da escolha).
  const idsSemVist = semVist.map((a) => a.id).join(',');
  const infos = useCarregar(
    () => (conta.gestor && idsSemVist ? dados.atribuicaoInfo(idsSemVist.split(',')).catch(() => [] as AtribuicaoInfo[]) : Promise.resolve([] as AtribuicaoInfo[])),
    [conta.gestor, idsSemVist],
  );
  const infoPorId = useMemo(() => new Map((infos.dados ?? []).map((i) => [i.agenda_id, i])), [infos.dados]);
  const sugeridas = semVist.filter((a) => infoPorId.get(a.id)?.situacao === 'sugerida').length;
  // "ATRIBUIR AOS VISTORIADORES": confirma de uma vez todas as sugestões do período (rv_atribuir_sugeridas_dia).
  const [atribuindoTodas, setAtribuindoTodas] = useState(false);
  async function atribuirTodas() {
    const ids = semVist.filter((a) => infoPorId.get(a.id)?.situacao === 'sugerida').map((a) => a.id);
    if (!ids.length) return;
    setAtribuindoTodas(true);
    try {
      const r = await sb().rpc('rv_atribuir_sugeridas_dia', { p_dia: null, p_ids: ids });
      if (r.error) throw r.error;
      const d = r.data as { atribuidas: number; sem_vistoriador: number };
      aviso(`${d.atribuidas} ${d.atribuidas === 1 ? 'vistoria atribuída' : 'vistorias atribuídas'} e enviadas para o app.${d.sem_vistoriador ? ` ${d.sem_vistoriador} sem sugestão: atribua à mão.` : ''}`);
      recarregar();
      infos.recarregar();
    } catch (e) {
      aviso('Não foi possível atribuir: ' + mensagemErro(e), true);
    } finally {
      setAtribuindoTodas(false);
    }
  }
  // "Recusada por X": agendamentos devolvidos pelo vistoriador no app (aceite_vistoria.sql).
  const recusadas = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of infos.dados ?? []) {
      const r = i.recusas?.[i.recusas.length - 1];
      if (i.situacao === 'recusada' && r) m.set(i.agenda_id, r.nome || r.email);
    }
    return m;
  }, [infos.dados]);

  const titulo = modo === 'semana'
    ? `${dataLocal(de).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – ${dataLocal(ate).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`
    : diaLongo(dia);
  const hoje = hojeIso();
  const abrir = conta.gestor ? undefined : setAberto;

  return (
    <LimitesCtx.Provider value={mapaLimites}>
    <FrustradasCtx.Provider value={mapaFrustradas}><AbrirCanceladaCtx.Provider value={setAberto}>
    <>
      <Topo titulo="Agenda" sub={conta.gestor ? 'Vistorias por horário, com a ocupação de cada região' : `Vistorias da ${conta.imob?.nome ?? 'imobiliária'}`}>
        <Link className="btn btn-primario" to="/agenda/novo"><Icone nome="mais_" />{conta.gestor ? 'Novo agendamento' : 'Pedir vistoria'}</Link>
      </Topo>
      {!conta.gestor && <AbasMinhasVistorias />}

      {conta.gestor && semVist.length > 0 && (
        <button className="aviso" style={{ width: '100%', border: 0, marginBottom: 12, cursor: 'pointer', textAlign: 'left' }} onClick={() => setAtribuir(true)}>
          <Icone nome="pessoas" />
          <span className="cresce">
            <b>{semVist.length} {semVist.length === 1 ? 'vistoria sem vistoriador' : 'vistorias sem vistoriador'}</b> neste período.
            {recusadas.size > 0 && <> <b className="sem-vist">{recusadas.size} {recusadas.size === 1 ? 'recusada' : 'recusadas'}</b> pelo vistoriador.</>}
            {sugeridas > 0 ? <> <b>{sugeridas} com sugestão</b> para aprovar com um toque.</> : ' Toque para atribuir.'}
          </span>
        </button>
      )}
      {conta.gestor && sugeridas > 0 && (
        <div className="linha" style={{ marginTop: -4, marginBottom: 12 }}>
          <button className="btn btn-primario" disabled={atribuindoTodas} onClick={() => void atribuirTodas()}
            title="Confirma o vistoriador sugerido em cada vistoria e envia de uma vez para o app de cada um">
            <Icone nome="pessoas" />{atribuindoTodas ? 'Atribuindo…' : `ATRIBUIR AOS VISTORIADORES (${sugeridas})`}
          </button>
          <span className="suave pequeno">Até atribuir, a imobiliária vê "A definir" e nada vai para os celulares.</span>
        </div>
      )}

      {exportar && <ExportarAgenda de={de} ate={ate} aoFechar={() => setExportar(false)} />}
      <div className="linha-entre" style={{ marginBottom: 12 }}>
        <div className="linha">
          <button className="btn btn-icone" aria-label="Anterior" onClick={() => ir(somarDias(dia, modo === 'semana' ? -7 : -1))}><Icone nome="voltar" /></button>
          <button className="btn" onClick={() => ir(hoje)}>Hoje</button>
          <button className="btn btn-icone" aria-label="Próximo" onClick={() => ir(somarDias(dia, modo === 'semana' ? 7 : 1))}><Icone nome="avancar" /></button>
          <h2 style={{ marginLeft: 6 }}>{titulo}</h2>
        </div>
        <button className="btn" onClick={() => setExportar(true)} title="Baixar a agenda em Excel, separada por dia, cidade e tipo"><Icone nome="baixo" tam={16} />Exportar Excel</button>
        <div className="segmento" role="group" aria-label="Ver por">
          {/* Dentro do portal a agenda é uma só: "Lista do dia" é a tela do portal (planilha, filtros e roteiros). */}
          {conta.gestor && listaPortal && <button aria-pressed={false} onClick={() => irListaDoPortal(dia)}>Lista do dia</button>}
          <button aria-pressed={modo === 'semana'} onClick={() => ir(dia, 'semana')}>Semana</button>
          <button aria-pressed={modo === 'dia' && !porVist} onClick={() => ir(dia, 'dia', 'hora')}>Dia</button>
          {conta.gestor && !celular && <button aria-pressed={porVist} onClick={() => ir(dia, 'dia', 'vist')} title="Uma coluna por vistoriador; arraste uma vistoria para atribuir">Dia por vistoriador</button>}
        </div>
      </div>

      <div className="filtros">
        {regioes.length > 0 && (
          <select className="entrada" style={{ width: 'auto', flex: '1 1 150px' }} value={fRegiao} onChange={(e) => setFRegiao(e.target.value)} aria-label="Região">
            <option value="">Todas as regiões</option>
            {regioes.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        )}
        {conta.gestor && (
          <>
            <select className="entrada" style={{ width: 'auto', flex: '1 1 160px' }} value={fVist} onChange={(e) => setFVist(e.target.value)} aria-label="Vistoriador">
              <option value="">Todos os vistoriadores</option>
              <option value={SEM_VIST}>Sem vistoriador</option>
              {(membros.dados ?? []).map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
            </select>
            <select className="entrada" style={{ width: 'auto', flex: '1 1 160px' }} value={fImob} onChange={(e) => setFImob(e.target.value)} aria-label="Imobiliária">
              <option value="">Todas as imobiliárias</option>
              {(imobs.dados ?? []).map((i) => <option key={i.id} value={i.nome}>{i.nome}</option>)}
            </select>
          </>
        )}
        <select className="entrada" style={{ width: 'auto', flex: '1 1 140px' }} value={fTipo} onChange={(e) => setFTipo(e.target.value)} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {TIPOS.map((t) => <option key={t} value={t}>{rotuloTipo(t)}</option>)}
        </select>
        <span className="suave pequeno">{filtrados.length} {filtrados.length === 1 ? 'vistoria' : 'vistorias'}</span>
      </div>

      <FalhaAtualizar erro={erro} dados={lista} tentar={recarregar} />
      {erro && !lista ? <Erro erro={erro} tentar={recarregar} /> : carregando && !lista ? <Carregando /> : filtrados.length === 0 && !conta.gestor ? (
        <div className="card"><Vazio texto={modo === 'semana' ? 'Nada marcado nesta semana.' : 'Nada marcado neste dia.'} icone="agenda" /></div>
      ) : porVist ? (
        <PorVistoriador dia={dia} itens={filtrados} membros={(membros.dados ?? []).filter((m) => !fRegiao || !m.regiao || m.regiao === fRegiao)}
          abrir={abrir} recusadas={recusadas} aoSoltar={soltar} />
      ) : celular ? (
        <ListaCelular dias={dias} itens={comCanceladas} ocupacao={ocupacao} abrir={abrir} recusadas={recusadas} />
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <div className="agenda-grade" style={{ gridTemplateColumns: `110px repeat(${dias.length}, minmax(${modo === 'dia' ? 320 : 135}px, 1fr))`, minWidth: 110 + dias.length * 135 }}>
            <div className="agenda-cab">Horário</div>
            {dias.map((d) => (
              <button key={d} type="button" className={`agenda-cab agenda-cab-dia${d === hoje ? ' hoje' : ''}`} onClick={() => ir(d, 'dia')} title="Ver o dia"
                aria-label={`Ver o dia ${diaLongo(d)} (${filtrados.filter((a) => a.dia === d).length} agendamentos)`}>
                {modo === 'dia' ? diaLongo(d) : diaCurto(d)} · {filtrados.filter((a) => a.dia === d).length}
              </button>
            ))}
            {faixas.map((f) => (
              <Faixa key={f} f={f} dias={dias} itens={comCanceladas} ocupacao={ocupacao} hoje={hoje} abrir={abrir} largo={modo === 'dia'} recusadas={recusadas} />
            ))}
          </div>
        </div>
      )}

      {aberto && <Detalhe a={aberto} aoFechar={() => setAberto(null)} recarregarAgenda={() => { recarregar(); canc.recarregar(); }} />}
      {atribuir && <Atribuir itens={semVist} membros={membros.dados ?? []} infos={infoPorId} aoFechar={() => setAtribuir(false)} aoMudar={(msg) => { aviso(msg ?? 'Vistoriador atribuído. Já aparece no app.'); recarregar(); infos.recarregar(); }} />}
    </>
    </AbrirCanceladaCtx.Provider></FrustradasCtx.Provider>
    </LimitesCtx.Provider>
  );
}

/** "3 de 1 vaga · excedido" em vez de "Lotado 3/1" (Tiago, 03/11/2026). */
export function textoLotacao(n: number, lim: number): string {
  if (lim === 0) return 'Sem vistoriador';
  const vagas = `${n} de ${lim} ${lim === 1 ? 'vaga' : 'vagas'}`;
  return n > lim ? `${vagas} · excedido` : n === lim ? `${vagas} · lotado` : vagas;
}

/** Limite por região da agenda (grupo → vistorias acompanhadas por horário); sem a região no mapa vale o limite fixo antigo. */
const LimitesCtx = createContext<Map<string, number>>(new Map());

function Ocupacao({ m }: { m?: Map<string, number> }) {
  const limites = useContext(LimitesCtx);
  if (!m?.size) return null;
  return (
    <div className="ocupacoes">
      {[...m.entries()].map(([r, n]) => {
        const lim = limites.get(r) ?? LIMITE_HORARIO;
        const cheio = n >= lim;
        return (
          <div key={r} className={`ocup${cheio ? ' cheio' : ''}`} title={lim === 0 ? `${r}: sem vistoriador na região — fale com o administrador da Renova` : `${r}: ${n} de ${lim} (vistoriadores da região menos 1 de folga)`}>
            <span className="cortar">{r}</span><b>{textoLotacao(n, lim)}</b>
            <i className="barra-ocup"><i style={{ width: `${lim ? Math.min(100, (n / lim) * 100) : 100}%` }} /></i>
          </div>
        );
      })}
    </div>
  );
}

function frustradasNoFim(l: Agendamento[], frs: Map<string, VisitaFrustrada>): Agendamento[] {
  return [...l.filter((a) => !frs.has(a.id)), ...l.filter((a) => frs.has(a.id))];
}

function Faixa({ f, dias, itens, ocupacao, hoje, abrir, largo, recusadas }: { f: string; dias: string[]; itens: Agendamento[]; ocupacao: Map<string, Map<string, number>>; hoje: string; abrir?: (a: Agendamento) => void; largo: boolean; recusadas?: Map<string, string> }) {
  const periodo = !HORARIOS.includes(f);
  const frs = useContext(FrustradasCtx);
  return (
    <>
      <div className={`agenda-vist${periodo ? ' faixa-periodo' : ''}`}>
        <span>{rotuloFaixa(f)}</span>
        {periodo && f !== 'outro' && <span className="suave mini" style={{ fontWeight: 400 }}>não acompanhada</span>}
      </div>
      {dias.map((d) => (
        <div key={d} className={`agenda-cel${d === hoje ? ' hoje' : ''}${largo ? ' largo' : ''}`}>
          <Ocupacao m={ocupacao.get(`${d}|${f}`)} />
          {frustradasNoFim(itens.filter((a) => a.dia === d && faixaDe(a) === f), frs).map((a) => <Cartao key={a.id} a={a} abrir={abrir} completo={largo} recusadaPor={recusadas?.get(a.id)} />)}
        </div>
      ))}
    </>
  );
}

const FrustradasCtx = createContext<Map<string, VisitaFrustrada>>(new Map());
const AbrirCanceladaCtx = createContext<(a: Agendamento) => void>(() => {});

/** Selos do cartão (Tiago, 25/11/2026): mobília, planejados e os extras do agendamento (telhado, drone). */
function SelosAgenda({ a }: { a: Agendamento }) {
  const gestor = useConta().gestor;
  const mob = a.mobilia ?? (a.mobiliado === true ? 'mobiliado' : a.mobiliado === false ? 'sem' : null);
  const selos: [string, string, string][] = [];
  if (mob) selos.push([mob === 'mobiliado' ? 'Mobiliado' : mob === 'semi' ? 'Semi' : 'Sem mob.', ROTULO_MOBILIA[mob] ?? mob, `mob-${mob}`]);
  if (a.planejados) selos.push(['Planejados', 'Tem móveis planejados', 'plan']);
  for (const e of a.extras ?? []) selos.push([e === 'telhado' ? 'Telhado' : 'Drone', `Tem ${ROTULO_EXTRA[e].toLowerCase()}`, 'extra']);
  // Base da saída/revistoria (Tiago, 26/11/2026): avisa o que falta para o app montar a vistoria.
  const tp = (a.tipo ?? '').toUpperCase();
  if (!a.cancelada && (tp.startsWith('SAI') || tp.startsWith('REV')) && !a.origem_id && !a.entrada_pdf_path) selos.push([tp.startsWith('REV') ? 'Sem saída base' : 'Sem laudo de entrada', 'Falta a vistoria base: abra o agendamento e anexe o PDF ou ligue a nossa vistoria', 'falta']);
  else if (!a.cancelada && gestor && tp.startsWith('SAI') && !a.origem_id && a.entrada_pdf_path && !a.entrada_zip_path) selos.push(['Sem fotos da entrada', 'Falta o ZIP com as fotos da entrada (só a Renova anexa)', 'falta-leve']);
  if (!selos.length) return null;
  return <div className="ag-selos">{selos.map(([t, dica, c]) => <span key={t} className={`ag-selo ${c}`} title={dica}>{t}</span>)}</div>;
}

function Cartao({ a, abrir, completo, recusadaPor }: { a: Agendamento; abrir?: (a: Agendamento) => void; completo?: boolean; recusadaPor?: string }) {
  const conta = useConta();
  const frustrada = useContext(FrustradasCtx).get(a.id);
  const abrirCancelada = useContext(AbrirCanceladaCtx);
  const corpo = (
    <>
      <div className="linha-entre" style={{ gap: 4 }}><b>{rotuloTipo(a.tipo)}</b>{a.codigo_rv && <span className="codigo-mini">{a.codigo_rv}</span>}</div>
      {recusadaPor && conta.gestor && <ChipRecusada nome={recusadaPor} />}
      {frustrada && <ChipFrustrada f={frustrada} />}
      {a.cancelada && <span className="ag-chip-cancelada" title={a.cancelada.motivo ?? undefined}><Icone nome="cancelar" tam={12} />Cancelada</span>}
      {/* Bairro primeiro (cabe na coluna estreita) e a rua em até duas linhas; o endereço inteiro no balão. */}
      {a.bairro && !completo && <div className="ag-bairro cortar" title={[a.imovel, a.bairro, a.cidade].filter(Boolean).join(' · ')}>{a.bairro}</div>}
      <div className="duas-linhas" title={[a.imovel, a.bairro, a.cidade].filter(Boolean).join(' · ')}>{a.imovel}</div>
      {conta.gestor
        ? <>
            <div className={`ag-vist${a.vist_nome ? '' : ' sem-vist'}`} title={a.vist_nome || 'Sem vistoriador'}>{a.vist_nome || (conta.gestor ? 'Sem vistoriador' : 'A definir')}</div>
            {a.empresa && <div className="suave cortar mini" title={a.empresa}>{a.empresa}</div>}
          </>
        : <div className="suave mini">{a.vist_nome || 'Vistoriador a definir'}</div>}
      {completo && a.bairro && <div className="suave cortar mini">{a.bairro}</div>}
      <SelosAgenda a={a} />
    </>
  );
  const cls = `ag-card t-${(a.tipo ?? '').toUpperCase()}${frustrada ? ' frustrada' : ''}${a.cancelada ? ' cancelada' : ''}`;
  const arrastar = conta.gestor && !frustrada && !a.cancelada
    ? { draggable: true, onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData('text/rv-agenda', a.id); e.dataTransfer.effectAllowed = 'move'; } }
    : {};
  if (abrir || a.cancelada) return <a href="#" className={cls} onClick={(e) => { e.preventDefault(); (a.cancelada ? abrirCancelada : abrir!)(a); }}>{corpo}</a>;
  return <Link className={cls} to={`/agenda/${encodeURIComponent(a.id)}`} {...arrastar}>{corpo}</Link>;
}

/** Dia por vistoriador: colunas = pessoas (e "Sem vistoriador"), linhas = horários. Arrastar um cartão para outra
 *  coluna atribui a vistoria a essa pessoa (pede confirmação). */
function PorVistoriador({ dia, itens, membros, abrir, recusadas, aoSoltar }: {
  dia: string; itens: Agendamento[]; membros: Membro[]; abrir?: (a: Agendamento) => void; recusadas?: Map<string, string>;
  aoSoltar: (agendaId: string, email: string | null) => void;
}) {
  const frs = useContext(FrustradasCtx);
  const [alvo, setAlvo] = useState<string | null>(null);
  const doDia = itens.filter((a) => a.dia === dia);
  const comAlguma = new Set(doDia.map((a) => (a.vist_email ?? '').toLowerCase()).filter(Boolean));
  const colunas: { email: string; nome: string }[] = [
    { email: '', nome: 'Sem vistoriador' },
    ...membros
      .map((m) => ({ email: m.email.toLowerCase(), nome: m.nome }))
      .sort((x, y) => Number(comAlguma.has(y.email)) - Number(comAlguma.has(x.email)) || x.nome.localeCompare(y.nome)),
  ];
  // quem está na agenda mas não na lista de membros (ex.: de outra região) também ganha coluna
  for (const e of comAlguma) if (!colunas.some((c) => c.email === e)) colunas.push({ email: e, nome: doDia.find((a) => (a.vist_email ?? '').toLowerCase() === e)?.vist_nome ?? e });
  const faixas = FAIXAS.filter((f) => HORARIOS.includes(f) || doDia.some((a) => faixaDe(a) === f));
  const soltarEm = (email: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/rv-agenda')) { e.preventDefault(); setAlvo(email); } },
    onDragLeave: () => setAlvo((x) => (x === email ? null : x)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setAlvo(null); const id = e.dataTransfer.getData('text/rv-agenda'); if (id) aoSoltar(id, email || null); },
  });
  return (
    <div style={{ overflowX: 'auto' }}>
      <p className="suave pequeno" style={{ margin: '0 0 8px' }}>Arraste uma vistoria para a coluna de outro vistoriador para atribuir. Quem está sem vistoria no dia aparece no fim.</p>
      <div className="agenda-grade" style={{ gridTemplateColumns: `110px repeat(${colunas.length}, minmax(190px, 1fr))`, minWidth: 110 + colunas.length * 190 }}>
        <div className="agenda-cab">Horário</div>
        {colunas.map((c) => {
          const n = doDia.filter((a) => (a.vist_email ?? '').toLowerCase() === c.email).length;
          return <div key={c.email || '-'} className={`agenda-cab${c.email ? '' : ' sem-vist'}`} title={c.nome} {...soltarEm(c.email)}>{c.nome} · {n}</div>;
        })}
        {faixas.map((f) => (
          <Fragment key={f}>
            <div className="agenda-vist"><span>{rotuloFaixa(f)}</span></div>
            {colunas.map((c) => (
              <div key={c.email || '-'} className={`agenda-cel largo${alvo === c.email ? ' alvo-soltar' : ''}`} {...soltarEm(c.email)}>
                {frustradasNoFim(doDia.filter((a) => faixaDe(a) === f && (a.vist_email ?? '').toLowerCase() === c.email), frs)
                  .map((a) => <Cartao key={a.id} a={a} abrir={abrir} recusadaPor={recusadas?.get(a.id)} />)}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** Chip vermelho "Recusada por X" (o vistoriador devolveu pelo app; falta atribuir outro). */
function ChipRecusada({ nome }: { nome: string }) {
  return <span className="selo selo-vermelho mini" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} title="O vistoriador recusou no app. Atribua outro."><Icone nome="cancelar" tam={12} />Recusada por {nome}</span>;
}

function ListaCelular({ dias, itens, ocupacao, abrir, recusadas }: { dias: string[]; itens: Agendamento[]; ocupacao: Map<string, Map<string, number>>; abrir?: (a: Agendamento) => void; recusadas?: Map<string, string> }) {
  const conta = useConta();
  const mapaFr = useContext(FrustradasCtx);
  const algum = dias.some((d) => itens.some((a) => a.dia === d));
  if (!algum) return <div className="card"><Vazio texto="Nada marcado neste período." icone="agenda" /></div>;
  return (
    <>
      {dias.map((d) => {
        const doDia = itens.filter((a) => a.dia === d);
        if (!doDia.length) return null;
        return (
          <section key={d}>
            <div className="rotulo-sec">{diaLongo(d)} · {doDia.length}</div>
            {FAIXAS.filter((f) => doDia.some((a) => faixaDe(a) === f)).map((f) => (
              <div key={f} style={{ marginBottom: 10 }}>
                <div className="linha-entre faixa-cel"><b>{rotuloFaixa(f)}</b><Ocupacao m={ocupacao.get(`${d}|${f}`)} /></div>
                {doDia.filter((a) => faixaDe(a) === f).map((a) => {
                  const conteudo = (
                    <>
                      <div className="cresce">
                        <div className="linha" style={{ gap: 6 }}>
                          <span className={`selo ${corTipo(a.tipo)}`}>{rotuloTipo(a.tipo)}</span>
                          {a.codigo_rv && <span className="codigo-mini">{a.codigo_rv}</span>}
                        </div>
                        <div className="forte" style={{ fontFamily: 'var(--titulo)', marginTop: 4 }}>{a.imovel}</div>
                        {recusadas?.get(a.id) && conta.gestor && <ChipRecusada nome={recusadas.get(a.id)!} />}
                        {mapaFr.get(a.id) && <ChipFrustrada f={mapaFr.get(a.id)!} />}
                        <div className={`pequeno cortar${a.vist_nome || !conta.gestor ? ' suave' : ' sem-vist'}`}>{a.vist_nome || (conta.gestor ? 'Sem vistoriador' : 'Vistoriador a definir')}{a.empresa && conta.gestor ? ` · ${a.empresa}` : ''}</div>
                        <SelosAgenda a={a} />
                      </div>
                      <Icone nome="avancar" />
                    </>
                  );
                  const cls = `item-lista t-${(a.tipo ?? '').toUpperCase()}`;
                  return abrir
                    ? <a key={a.id} href="#" className={cls} onClick={(e) => { e.preventDefault(); abrir(a); }}>{conteudo}</a>
                    : <Link key={a.id} className={cls} to={`/agenda/${encodeURIComponent(a.id)}`}>{conteudo}</Link>;
                })}
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}

function Atribuir({ itens, membros, infos, aoFechar, aoMudar }: { itens: Agendamento[]; membros: Membro[]; infos: Map<string, AtribuicaoInfo>; aoFechar: () => void; aoMudar: (msg?: string) => void }) {
  const aviso = useAviso();
  const [feitos, setFeitos] = useState<Record<string, string>>({});
  const [cands, setCands] = useState<Record<string, CandidatoVistoriador[]>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  async function escolher(a: Agendamento, email: string, msg?: string) {
    setOcupado(a.id);
    try {
      await dados.atribuirVistoriador(a.id, email || null);
      setFeitos((x) => ({ ...x, [a.id]: email }));
      aoMudar(msg);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(null);
    }
  }
  async function sugerir(a: Agendamento) {
    setOcupado(a.id);
    try {
      const l = await dados.sugerirVistoriador(a.id);
      setCands((x) => ({ ...x, [a.id]: l }));
      if (!l.length) aviso('Nenhum vistoriador ativo para esta região.', true);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(null);
    }
  }
  async function automatico(a: Agendamento) {
    setOcupado(a.id);
    try {
      const r = await dados.atribuirAuto(a.id, 'automatica');
      if (r.ok) {
        setFeitos((x) => ({ ...x, [a.id]: (r.vist_email ?? '').toLowerCase() }));
        aoMudar(`Atribuída a ${r.vist_nome ?? 'vistoriador'}${r.motivo ? ` (${r.motivo})` : ''}.`);
      } else if (r.situacao === 'sugerida') {
        aoMudar(`Sugerido: ${r.vist_nome ?? '?'} — aprove para enviar ao app.`);
      } else {
        aviso(r.motivo || 'Nenhum vistoriador livre.', true);
      }
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(null);
    }
  }
  return (
    <Modal titulo="Atribuir vistoriador" aoFechar={aoFechar} largura={720} rodape={<button className="btn btn-marinho" onClick={aoFechar}>Pronto</button>}>
      {itens.map((a) => {
        const regiao = a.grupo;
        const info = infos.get(a.id);
        const lista = cands[a.id] ?? (info?.candidatos?.length ? info.candidatos : null);
        const daRegiao = membros.filter((m) => !regiao || !m.regiao || m.regiao === regiao);
        const sugerido = info?.situacao === 'sugerida' && info.sugerido_email && !feitos[a.id] ? info : null;
        const esperando = ocupado === a.id;
        return (
          <div key={a.id} className="link-linha pilha" style={{ gap: 6 }}>
            <div className="linha" style={{ alignItems: 'center' }}>
              <div className="cresce">
                <div className="linha" style={{ gap: 6 }}>{a.codigo_rv && <span className="codigo-mini">{a.codigo_rv}</span>}<b>{rotuloTipo(a.tipo)}</b></div>
                <div className="pequeno">{a.imovel}</div>
                <div className="suave mini">{diaCurto(a.dia)} · {quandoTexto(a)}{regiao ? ` · ${regiao}` : ''}{a.empresa ? ` · ${a.empresa}` : ''}</div>
              </div>
              <select className="entrada" style={{ width: 220 }} value={feitos[a.id] ?? ''} disabled={esperando} onChange={(e) => escolher(a, e.target.value)} aria-label="Vistoriador">
                <option value="">Escolher…</option>
                {lista
                  ? lista.map((c) => <option key={c.email} value={c.email.toLowerCase()}>{c.posicao}. {c.nome}{c.disponivel ? '' : ' (ocupado)'}</option>)
                  : daRegiao.map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
              </select>
            </div>
            {sugerido && (
              <div className="aviso aviso-info pequeno" style={{ margin: 0 }}>
                <Icone nome="ia" />
                <span className="cresce">Sugerido: <b>{sugerido.sugerido_nome}</b>{sugerido.motivo ? ` — ${sugerido.motivo}` : ''}</span>
                <button className="btn btn-p btn-primario" disabled={esperando} onClick={() => escolher(a, (sugerido.sugerido_email ?? '').toLowerCase(), `Aprovado: ${sugerido.sugerido_nome}. Já aparece no app.`)}>Aprovar</button>
              </div>
            )}
            {!sugerido && info?.situacao === 'sem_candidato' && info.motivo && (
              <div className="suave mini">{info.motivo}</div>
            )}
            {info?.recusas && info.recusas.length > 0 && (
              <div className="pilha" style={{ gap: 2 }}>
                {info.situacao === 'recusada' && <ChipRecusada nome={info.recusas[info.recusas.length - 1].nome || info.recusas[info.recusas.length - 1].email} />}
                <div className="mini suave">
                  {info.recusas.map((r) => `${r.nome || r.email} recusou${r.motivo ? ` (${r.motivo})` : ''}`).join(' · ')}. Quem recusou não entra nas sugestões.
                </div>
              </div>
            )}
            {lista && lista.length > 0 && (
              <ol className="mini suave" style={{ margin: '0 0 0 18px', padding: 0 }}>
                {lista.slice(0, 3).map((c) => <li key={c.email}><b>{c.nome}</b> · {c.motivo}</li>)}
              </ol>
            )}
            {!feitos[a.id] && (
              <div className="linha" style={{ gap: 6 }}>
                {!lista && <button className="btn btn-p" disabled={esperando} onClick={() => sugerir(a)}>Ver sugestões</button>}
                <button className="btn btn-p" disabled={esperando} onClick={() => automatico(a)}>Atribuir automaticamente</button>
              </div>
            )}
          </div>
        );
      })}
    </Modal>
  );
}

/** Detalhe só leitura (imobiliária). */
function Detalhe({ a, aoFechar, recarregarAgenda }: { a: Agendamento; aoFechar: () => void; recarregarAgenda: () => void }) {
  const conta = useConta();
  // Vistoria liberada ligada a este agendamento (a imobiliária só vê as liberadas).
  const vist = useCarregar(() => dados.vistoriaDoAgendamento(a, conta.escopo).catch(() => null), [a.id, conta.escopo.imobId]);
  const atrib = useCarregar(() => dados.atribuicaoInfo([a.id]).then((l) => l[0] ?? null).catch(() => null), [a.id]);
  const frustrada = useContext(FrustradasCtx).get(a.id);
  const podeEditar = !a.cancelada && a.origem_painel === 'rv' && !a.vist_email && !frustrada && !vist.carregando && !vist.dados && a.dia >= hojeIso();
  // Cancelar: enquanto o vistoriador não aceitou nem começou (o banco confere de novo).
  // Tiago, 01/12/2026: todos cancelam enquanto a vistoria não está no app (o aceite não trava mais); no app, só o
  // vistoriador ou a equipe Renova.
  // 04/12/2026: a imobiliária cancela também agendamento de dia que já passou, desde que a vistoria não esteja no app.
  const podeCancelar = !a.cancelada && !frustrada && !vist.carregando && (conta.gestor || !vist.dados);
  const linhas: [string, string | null | undefined][] = [
    ['Quando', `${diaLongo(a.dia)} · ${quandoTexto(a)}`],
    ['Tipo', rotuloTipo(a.tipo)],
    ['Imóvel', [a.imovel, a.bairro, a.cidade].filter(Boolean).join(' · ')],
    ['Vistoriador', a.vist_nome || 'A definir'],
    ['Acompanhada', periodoDe(a.inicio) ? 'Não (vistoriador passa no período)' : 'Sim'],
    ['Mobília', [a.mobilia ? ROTULO_MOBILIA[a.mobilia] : a.mobiliado ? 'Mobiliado' : null, a.planejados ? 'com planejados' : null].filter(Boolean).join(' · ')],
    ['Serviços extras', (a.extras ?? []).map((e) => ROTULO_EXTRA[e]).join(' + ')],
    ['Chaves', [a.chaves_local && ROTULO_CHAVES[a.chaves_local], a.chaves_contato].filter(Boolean).join(' · ')],
    ['Garantia locatícia', rotuloGarantia(a.garantia)],
    ['Observações', a.obs],
  ];
  return (
    <Modal titulo="Agendamento" aoFechar={aoFechar}>
      {a.codigo_rv && <div><div className="suave pequeno">Código</div><CodigoRV c={a.codigo_rv} grande /></div>}
      <Ciclo etapa={etapaDe({ situacao: vist.dados?.situacao, vist: a.vist_email, temVistoria: !!vist.dados })} liberadaIa={!!vist.dados?.liberada_pela_ia} />
      <AvisoCancelada a={a} />
      {frustrada && <FrustradaCartao f={frustrada} />}
      {!vist.dados && !frustrada && !a.cancelada && <AndamentoPedido a={a} info={atrib.dados} />}
      {linhas.filter(([, v]) => v).map(([k, v]) => (
        <div key={k}>
          <div className="suave pequeno">{k}</div>
          <div>{v}</div>
        </div>
      ))}
      {vist.dados && <Link className="btn btn-p" to={`/vistorias/${vist.dados.id}`} onClick={aoFechar}><Icone nome="vistoria" tam={16} />Abrir a vistoria</Link>}
      {/* Sem vistoriador definido, a própria imobiliária edita (Tiago, 25/11/2026). */}
      {podeEditar && <Link className="btn btn-primario" to={`/agenda/${encodeURIComponent(a.id)}`} onClick={aoFechar}><Icone nome="lapis" tam={16} />Editar agendamento</Link>}
      {podeCancelar && <BotaoCancelarVistoria agendaId={a.id} aoCancelar={() => { aoFechar(); recarregarAgenda(); }} />}
      {!a.cancelada && <div className="aviso aviso-info pequeno"><Icone nome="info" />{podeEditar
        ? 'Você pode editar enquanto a Renova não define o vistoriador.'
        : podeCancelar ? 'Para mudar a data, fale com a Renova.' : 'O vistoriador já começou esta vistoria no app: para mudar data ou cancelar, fale com a Renova.'}</div>}
    </Modal>
  );
}

/** Imobiliária: pedido recebido → vistoriador definido → já está no app do vistoriador. */
function AndamentoPedido({ a, info }: { a: Agendamento; info: AtribuicaoInfo | null | undefined }) {
  const quando = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const nome = a.vist_nome || info?.vist_nome;
  const passos: [boolean, string][] = [
    [true, `Pedido recebido${info?.recebida_em ? ` em ${quando(info.recebida_em)}` : ''}`],
    [!!a.vist_email, nome && a.vist_email ? `Vistoriador definido: ${nome}${info?.atribuida_em ? ` (${quando(info.atribuida_em)})` : ''}` : 'Vistoriador: a Renova está definindo'],
    [!!info?.app_visto_em, info?.app_visto_em ? `Já está no app do vistoriador (${quando(info.app_visto_em)})` : 'Ainda não chegou ao app do vistoriador'],
  ];
  return (
    <div className="pilha" style={{ gap: 4 }} aria-label="Andamento do pedido">
      {passos.map(([feito, texto]) => (
        <div key={texto} className={`linha pequeno${feito ? '' : ' suave'}`} style={{ gap: 6 }}>
          <Icone nome={feito ? 'ok' : 'relogio'} tam={16} />{texto}
        </div>
      ))}
    </div>
  );
}

// Exportação da agenda para Excel (Tiago, 30/11/2026): uma aba com tudo (ordenada por dia, cidade e tipo) e abas de
// resumo por dia, por cidade, por tipo e dia × cidade × tipo.
function ExportarAgenda({ de, ate, aoFechar }: { de: string; ate: string; aoFechar: () => void }) {
  const conta = useConta();
  const aviso = useAviso();
  const [ini, setIni] = useState(de);
  const [fim, setFim] = useState(ate);
  const [ocupado, setOcupado] = useState(false);
  async function gerar() {
    if (!ini || !fim || fim < ini) return aviso('Confira as datas: o fim não pode ser antes do início.', true);
    setOcupado(true);
    try {
      const lista = (await dados.agenda(ini, fim, conta.escopo)).filter((a) => !a.cancelada);
      if (!lista.length) { aviso('Nenhuma vistoria agendada nesse período.', true); return; }
      const br = (d: string) => d.split('-').reverse().join('/');
      const cidade = (a: Agendamento) => (a.cidade ?? '').trim() || 'Sem cidade';
      const tipo = (a: Agendamento) => rotuloTipo(a.tipo);
      const hora = (a: Agendamento) => { const i = a.inicio ?? ''; return /T\d{2}:\d{2}/.test(i) ? i.slice(11, 16) : i; };
      const ord = [...lista].sort((a, b) => a.dia.localeCompare(b.dia) || cidade(a).localeCompare(cidade(b), 'pt-BR') || tipo(a).localeCompare(tipo(b), 'pt-BR') || hora(a).localeCompare(hora(b)));
      const contar = (chave: (a: Agendamento) => string) => {
        const m = new Map<string, number>();
        for (const a of ord) m.set(chave(a), (m.get(chave(a)) ?? 0) + 1);
        return m;
      };
      const tipos = [...contar(tipo).keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      // resumo com uma coluna por tipo + total
      const cruzar = (chave: (a: Agendamento) => string, rotulo: (k: string) => CelulaXlsx[], ordenar: (a: string, b: string) => number) => {
        const m = new Map<string, Map<string, number>>();
        for (const a of ord) { const k = chave(a); const t = m.get(k) ?? new Map<string, number>(); t.set(tipo(a), (t.get(tipo(a)) ?? 0) + 1); m.set(k, t); }
        const linhas: CelulaXlsx[][] = [...m.keys()].sort(ordenar).map((k) => [...rotulo(k), ...tipos.map((t) => m.get(k)!.get(t) ?? 0), [...m.get(k)!.values()].reduce((x, y) => x + y, 0)]);
        linhas.push([...rotulo('').map((_, i) => (i === 0 ? 'Total' : '')), ...tipos.map((t) => contar(tipo).get(t) ?? 0), ord.length]);
        return linhas;
      };
      const alfa = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
      // proprietário e locatário (só nomes) junto do endereço e em colunas próprias (Tiago, 01/12/2026)
      const rp = await sb().rpc('rv_agendas_partes_resumo', { p_agendas: ord.map((a) => a.id) });
      const partes = ((rp.error ? null : rp.data) ?? {}) as Record<string, { locador: string[]; locatario: string[] }>;
      const prop = (a: Agendamento) => partes[a.id]?.locador.join(' / ') ?? '', loc = (a: Agendamento) => partes[a.id]?.locatario.join(' / ') ?? '';
      const comPartes = (a: Agendamento) => [a.imovel, [prop(a), loc(a)].filter(Boolean).join(' - ')].filter(Boolean).join(' · ');
      baixarXlsx(`agenda_${ini}_a_${fim}.xlsx`, [
        {
          nome: 'Agenda',
          cabecalho: ['Dia', 'Dia da semana', 'Cidade', 'Tipo', 'Horário', 'Imobiliária', 'Endereço', 'Bairro', 'm²', 'Mobília', 'Vistoriador', 'Código', 'Região', 'Garantia', 'Observações', 'Proprietário', 'Locatário'],
          linhas: ord.map((a) => [br(a.dia), dataLocal(a.dia).toLocaleDateString('pt-BR', { weekday: 'long' }), cidade(a), tipo(a), hora(a), a.empresa, comPartes(a), a.bairro, a.m2,
            a.mobilia ? ROTULO_MOBILIA[a.mobilia] : a.mobiliado ? 'Mobiliado' : '', a.vist_nome ?? 'Sem vistoriador', a.codigo_rv ?? a.codigo_cliente ?? '', a.grupo, a.garantia ? rotuloGarantia(a.garantia) : '', a.obs, prop(a), loc(a)]),
        },
        { nome: 'Por dia', cabecalho: ['Dia', 'Dia da semana', ...tipos, 'Total'], linhas: cruzar((a) => a.dia, (k) => (k ? [br(k), dataLocal(k).toLocaleDateString('pt-BR', { weekday: 'long' })] : ['', '']), alfa) },
        { nome: 'Por cidade', cabecalho: ['Cidade', ...tipos, 'Total'], linhas: cruzar(cidade, (k) => [k], alfa) },
        { nome: 'Por tipo', cabecalho: ['Tipo', 'Vistorias'], linhas: [...tipos.map((t) => [t, contar(tipo).get(t) ?? 0] as CelulaXlsx[]), ['Total', ord.length]] },
        { nome: 'Dia x cidade x tipo', cabecalho: ['Dia', 'Cidade', ...tipos, 'Total'], linhas: cruzar((a) => `${a.dia}|${cidade(a)}`, (k) => (k ? [br(k.split('|')[0]), k.split('|')[1]] : ['', '']), alfa) },
      ]);
      aviso(`Excel baixado: ${ord.length} vistorias.`);
      aoFechar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal titulo="Exportar agenda para Excel" aoFechar={aoFechar} largura={460}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-marinho" disabled={ocupado} onClick={() => void gerar()}><Icone nome="baixo" tam={16} />{ocupado ? 'Gerando…' : 'Baixar Excel'}</button></>}>
      <p className="suave pequeno" style={{ marginTop: 0 }}>O arquivo sai com a agenda ordenada por dia, cidade e tipo de vistoria, e abas de resumo por dia, por cidade e por tipo. Canceladas não entram.</p>
      <div className="linha" style={{ gap: 12 }}>
        <label className="campo-rotulo" style={{ flex: 1 }}>De<input className="campo" type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></label>
        <label className="campo-rotulo" style={{ flex: 1 }}>Até<input className="campo" type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
      </div>
      <div className="linha" style={{ gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        <button className="btn btn-p" onClick={() => { setIni(hojeIso()); setFim(hojeIso()); }}>Hoje</button>
        <button className="btn btn-p" onClick={() => { const s = inicioSemana(hojeIso()); setIni(s); setFim(somarDias(s, 6)); }}>Esta semana</button>
        <button className="btn btn-p" onClick={() => { const h = hojeIso(); setIni(h.slice(0, 8) + '01'); setFim(somarDias(somarDias(h.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1)); }}>Este mês</button>
      </div>
    </Modal>
  );
}
