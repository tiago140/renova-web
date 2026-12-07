// Visão geral das rescisões (Tiago, 05/12/2026): substitui a lista antiga. Números do topo, funil das etapas,
// "Precisa de você hoje" e a lista com a nota de saúde, a barra das etapas e o prazo numa frase só.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConta } from '../../conta';
import { Topo } from '../../ui/Layout';
import { Icone } from '../../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Vazio, useCarregar } from '../../ui/comum';
import { FiadorDaRescisao } from '../Rescisoes';
import type { Rescisao } from '../../dados/tipos';
import { FAIXA, faixaVista, motivoFaixa, SITUACAO, type Situacao, carregarPainel, ddmm, difDias, estadoEtapa, etapaAtual, frasePrazo, type LinhaResc } from './dados';
import { Carinha } from './Semaforo';
import './rescisoes.css';

const ORDENS = {
  situacao: ['Pela situação', 'Com conflito primeiro, depois sinistro, risco iminente e tranquilas. Empate: pela nota de saúde.'],
  saude: ['Mais críticas primeiro', 'Pela nota de saúde: soma de ocorrências abertas, reclamações, etapa atrasada, partes sem abrir o link e documentos que faltam.'],
  prazo: ['Prazo mais próximo', 'Pelo prazo da etapa em que a rescisão está agora; as atrasadas vêm primeiro.'],
  numero: ['Mais recentes', 'Pelo número da rescisão, da mais nova para a mais antiga.'],
} as const;
type Ordem = keyof typeof ORDENS;

const ETAPAS_FUNIL = [
  ['aviso', 'Aviso'], ['agendamento', 'Agendamento'], ['vistoria', 'Vistoria'], ['reparos', 'Reparos'], ['contestacao', 'Contestação'],
  ['contas', 'Contas'], ['calculo', 'Cálculo'], ['acerto', 'Acerto'], ['chaves', 'Chaves'],
] as const;

export default function VisaoGeral() {
  const conta = useConta();
  const navegar = useNavigate();
  const [situacao, setSituacao] = useState<'ativa' | 'encerradas'>('ativa');
  const { dados: lista, erro, carregando, recarregar } = useCarregar(() => carregarPainel(situacao), [situacao, conta.escopo.imobId]);
  const [ordem, setOrdem] = useState<Ordem>('situacao');
  const [busca, setBusca] = useState('');
  const [etapaF, setEtapaF] = useState('');
  const [fiadorDe, setFiadorDe] = useState<LinhaResc | null>(null);
  const [sitF, setSitF] = useState<Situacao | ''>('');

  const doEscopo = useMemo(() => (lista ?? []).filter((r) => !conta.escopo.imobId || r.imob_id === conta.escopo.imobId), [lista, conta.escopo.imobId]);
  const n = useMemo(() => {
    const ativas = doEscopo.filter((r) => r.status === 'ativa');
    return {
      ativas: ativas.length,
      criticas: ativas.filter((r) => faixaVista(r.saude, r.situacao) === 'critica').length,
      atencao: ativas.filter((r) => faixaVista(r.saude, r.situacao) === 'atencao').length,
      ocorrencias: ativas.reduce((s, r) => s + r.ocorrencias, 0),
      atrasadas: ativas.filter((r) => frasePrazo(r).tom === 'ruim').length,
      chavesSemAcerto: ativas.filter((r) => r.chaves_em && etapaAtual(r.etapas).e).length,
      duplicadas: ativas.filter((r) => r.duplicada).length,
      negociacao: ativas.filter((r) => r.pend).length,
    };
  }, [doEscopo]);
  const funil = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of doEscopo) {
      if (r.status !== 'ativa' || r.pend) continue;
      const k = etapaAtual(r.etapas).e?.k; if (k) c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [doEscopo]);
  const porSit = useMemo(() => {
    const c: Partial<Record<Situacao, number>> = {};
    for (const r of doEscopo) { const v = r.situacao?.valor; if (v) c[v] = (c[v] ?? 0) + 1; }
    return c;
  }, [doEscopo]);
  const notaMedia = useMemo(() => {
    const ns = doEscopo.flatMap((r) => r.nota_clientes?.itens.map((i) => i.nota) ?? []);
    return ns.length ? { media: ns.reduce((a, b) => a + b, 0) / ns.length, n: ns.length } : null;
  }, [doEscopo]);
  const hojeLista = useMemo(() => doEscopo.filter((r) => r.status === 'ativa' && (r.saude.nota >= 30 || faixaVista(r.saude, r.situacao) !== 'bem' || frasePrazo(r).tom === 'ruim' || r.duplicada))
    .sort((a, b) => b.saude.nota - a.saude.nota).slice(0, 5), [doEscopo]);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const l = doEscopo.filter((r) => (!q || [r.imovel, r.inq_nome, r.loc_nome, r.imobiliaria, String(r.numero)].some((x) => (x ?? '').toLowerCase().includes(q)))
      && (!sitF || r.situacao?.valor === sitF) && (!etapaF || (etapaF === 'pend' ? r.pend : !r.pend && etapaAtual(r.etapas).e?.k === etapaF)));
    const prazo = (r: LinhaResc) => { const e = etapaAtual(r.etapas).e; return e?.prazo ? difDias(e.prazo) : 9999; };
    const peso: Record<string, number> = { conflito: 4, sinistro: 3, risco: 2, tranquila: 1, satisfatorio: 0 };
    return [...l].sort((a, b) => ordem === 'situacao' ? (peso[b.situacao?.valor] ?? 0) - (peso[a.situacao?.valor] ?? 0) || b.saude.nota - a.saude.nota
      : ordem === 'saude' ? b.saude.nota - a.saude.nota || prazo(a) - prazo(b)
      : ordem === 'prazo' ? prazo(a) - prazo(b) : b.numero - a.numero);
  }, [doEscopo, busca, etapaF, ordem, sitF]);

  return (
    <>
      <Topo titulo="Rescisões" sub="Todas as desocupações: em que etapa cada uma está, o que está atrasado e o que pode virar problema"
>
        <Link className="btn btn-primario" to="/rescisoes/nova">+ Nova rescisão</Link>
      </Topo>
      <FalhaAtualizar erro={erro} dados={lista} tentar={recarregar} />
      {erro && !lista ? <Erro erro={erro} tentar={recarregar} /> : carregando && !lista ? <Carregando /> : (
        <div className="rs pilha">
          <section className="card rs-sits" aria-label="Situação">
            <div className="linha-entre"><h2>Situação {situacao === 'ativa' ? 'das rescisões em andamento' : 'final das encerradas'}</h2>
              {notaMedia && <span className="rs-nota-cli" title={`${notaMedia.n} avaliações de locatários, proprietários e fiadores`}>★ {notaMedia.media.toFixed(1).replace('.', ',')} <span className="suave pequeno">nota dos clientes · {notaMedia.n} avaliações</span></span>}</div>
            <div className="rs-sits-trilho">
              {(situacao === 'ativa' ? ['tranquila', 'risco', 'conflito', 'sinistro'] as Situacao[] : ['satisfatorio', 'conflito', 'sinistro'] as Situacao[]).map((k) => (
                <button key={k} className={`rs-sit-btn ${SITUACAO[k].cls}${sitF === k ? ' sel' : ''}`} title={SITUACAO[k].ajuda} onClick={() => setSitF(sitF === k ? '' : k)}>
                  <b>{porSit[k] ?? 0}</b><span>{SITUACAO[k].nome}</span>
                </button>
              ))}
            </div>
            <p className="ajuda" style={{ margin: 0 }}>A Nova (IA) relê cada rescisão quando há movimento novo e sugere a situação; a equipe pode definir na ficha.</p>
          </section>
          {situacao === 'ativa' && (
            <>
              <div className="rs-kpis">
                <Kpi n={n.ativas} rot="em andamento" />
                <Kpi n={n.criticas} rot="críticas" tom={n.criticas ? 'ruim' : undefined} ajuda="nota de saúde 60 ou mais" />
                <Kpi n={n.atencao} rot="em atenção" tom={n.atencao ? 'aviso' : undefined} ajuda="nota de 30 a 59" />
                <Kpi n={n.atrasadas} rot="com etapa atrasada" tom={n.atrasadas ? 'ruim' : undefined} />
                <Kpi n={n.ocorrencias} rot="ocorrências abertas" tom={n.ocorrencias ? 'aviso' : undefined} />
                <Kpi n={n.chavesSemAcerto} rot="chaves entregues, sem acerto" />
              </div>

              <section className="card rs-funil" aria-label="Etapas">
                <div className="linha-entre"><h2>Onde estão as rescisões</h2>{etapaF && <button className="btn btn-p btn-fantasma" onClick={() => setEtapaF('')}>Ver todas</button>}</div>
                <div className="rs-funil-trilho">
                  {ETAPAS_FUNIL.map(([k, nome], i) => (
                    <button key={k} className={`rs-funil-et${etapaF === k ? ' sel' : ''}${funil[k] ? '' : ' vazio'}`} onClick={() => setEtapaF(etapaF === k ? '' : k)}>
                      <span className="rs-funil-n">{funil[k] ?? 0}</span><span className="rs-funil-nome">{i + 1}. {nome}</span>
                    </button>
                  ))}
                  <button className={`rs-funil-et neg${etapaF === 'pend' ? ' sel' : ''}${n.negociacao ? '' : ' vazio'}`} onClick={() => setEtapaF(etapaF === 'pend' ? '' : 'pend')}>
                    <span className="rs-funil-n">{n.negociacao}</span><span className="rs-funil-nome">Em negociação</span>
                  </button>
                </div>
              </section>

              {hojeLista.length > 0 && (
                <section className="card rs-hoje">
                  <h2><Icone nome="alerta" tam={18} /> Precisa de você hoje</h2>
                  <ul>
                    {hojeLista.map((r) => (
                      <li key={r.id}>
                        <Link to={`/rescisoes/${r.id}`}>
                          <Carinha faixa={faixaVista(r.saude, r.situacao)} tam={26} /><span className={`selo ${FAIXA[faixaVista(r.saude, r.situacao)][1]}`}>{r.saude.nota}</span>
                          <b>nº {r.numero}</b> · {r.imovel}
                          <span className="suave"> — {r.duplicada ? 'outra rescisão ativa no mesmo imóvel' : frasePrazo(r).tom === 'ruim' ? frasePrazo(r).texto : r.saude.fatores[0]?.fator}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {n.duplicadas > 0 && (
                <div className="aviso aviso-info"><Icone nome="alerta" /><span><b>{n.duplicadas} rescisões ativas repetem o mesmo imóvel.</b> Provavelmente foram abertas duas vezes: abra as duas (marcadas com "Imóvel repetido") e encerre a que sobrou.</span></div>
              )}
            </>
          )}


          <div className="rs-filtros">
            <div className="segmento">
              <button aria-pressed={situacao === 'ativa'} onClick={() => { setSituacao('ativa'); setSitF(''); }}>Em andamento</button>
              <button aria-pressed={situacao === 'encerradas'} onClick={() => { setSituacao('encerradas'); setSitF(''); }}>Encerradas</button>
            </div>
            <input className="rs-busca" type="search" placeholder="Buscar imóvel, locatário, proprietário ou nº" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <label className="rs-ordem">
              <span>Ordenar</span>
              <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
                {Object.entries(ORDENS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </label>
          </div>
          <p className="ajuda" style={{ margin: 0 }}>{ORDENS[ordem][1]}</p>

          {!filtradas.length ? <div className="card"><Vazio texto="Nenhuma rescisão por aqui." icone="chave" /></div> : (
            <div className="rs-lista">
              {filtradas.map((r) => <Cartao key={r.id} r={r} gestor={conta.gestor} abrir={() => navegar(`/rescisoes/${r.id}`)} fiador={() => setFiadorDe(r)}
                agendar={() => navegar(`/rescisoes/${r.id}/agendar`)} />)}
            </div>
          )}
        </div>
      )}
      {fiadorDe && <FiadorDaRescisao r={fiadorDe as unknown as Rescisao} aoFechar={() => { setFiadorDe(null); recarregar(); }} />}
    </>
  );
}

function Kpi({ n, rot, tom, ajuda }: { n: number; rot: string; tom?: 'ruim' | 'aviso'; ajuda?: string }) {
  return <div className={`rs-kpi ${tom ?? ''}`} title={ajuda}><b>{n}</b><span>{rot}</span></div>;
}

const PAPEIS: [string, string][] = [['inquilino', 'Locatário'], ['locador', 'Proprietário'], ['fiador', 'Fiador']];

function Cartao({ r, gestor, abrir, fiador, agendar }: { r: LinhaResc; gestor: boolean; abrir: () => void; fiador: () => void; agendar: () => void }) {
  const at = etapaAtual(r.etapas);
  const p = frasePrazo(r);
  const faixa = faixaVista(r.saude, r.situacao); const puxou = motivoFaixa(r.saude, r.situacao);
  const [fx, cor] = FAIXA[faixa];
  const ativa = r.status === 'ativa';
  return (
    <article className={`card rs-cartao ${r.situacao ? SITUACAO[r.situacao.valor].cls : ''}`} onClick={abrir} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && abrir()}>
      <div className="rs-cartao-topo">
        <div className="rs-cartao-id">
          <div className="rs-num">nº {r.numero}{r.pend && <span className="selo selo-azul">em negociação</span>}{r.duplicada && <span className="selo selo-vermelho">Imóvel repetido</span>}</div>
          <div className="forte rs-imovel">{r.imovel}</div>
          <div className="suave pequeno">{[r.inq_nome && `Locatário: ${r.inq_nome}`, r.loc_nome && `Proprietário: ${r.loc_nome}`, gestor && r.imobiliaria].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="rs-lado">
          {r.situacao && <span className={`rs-sit ${SITUACAO[r.situacao.valor].cls}`} title={`${r.situacao.motivo ?? ''} (${r.situacao.origem === 'ia' ? 'Nova (IA)' : r.situacao.origem === 'equipe' ? 'equipe' : 'regras'})`}>
            {r.situacao.origem === 'ia' && <span className="rs-ia">IA</span>}{SITUACAO[r.situacao.valor].nome}</span>}
          <div className="rs-lado-n">
            {ativa && <span className="rs-saude-mini" title={[puxou && `${puxou} (pesa mais que a nota)`, ...r.saude.fatores.map((f) => `${f.fator} (+${f.pontos})`)].filter(Boolean).join('\n') || 'Nada pesando'}><Carinha faixa={faixa} tam={54} /><span className="rs-saude-txt"><span className={`selo ${cor}`}>{fx}</span><span><b>{r.saude.nota}</b><span className="suave mini"> de 100</span></span></span></span>}
            {r.nota_clientes && <span className="rs-nota-cli" title={`Nota dos clientes: ${r.nota_clientes.n} avaliação(ões)`}>★ {String(r.nota_clientes.media).replace('.', ',')}</span>}
          </div>
        </div>
      </div>

      <div className="rs-barra" aria-label={`Etapa ${Math.min(at.feitas + 1, at.total)} de ${at.total}`}>
        {r.etapas.map((e, i) => <span key={e.k} className={`rs-seg ${estadoEtapa(r.etapas, i)}`} title={`${e.nome}${e.prazo ? ' · até ' + ddmm(e.prazo) : ''}${e.feita_em ? ' · feita em ' + ddmm(e.feita_em) : ''}`} />)}
      </div>
      <div className="rs-cartao-meio">
        <span className="rs-etapa-txt">{at.e ? <>Etapa {at.i + 1} de {at.total}: <b>{at.e.nome}</b></> : <b>Concluída</b>}</span>
        <span className={`rs-prazo ${p.tom}`}>{p.texto}</span>
      </div>

      <div className="rs-cartao-pe">
        <div className="rs-chips">
          {r.ocorrencias > 0 && <span className="rs-chip aviso">{r.ocorrencias} {r.ocorrencias === 1 ? 'ocorrência' : 'ocorrências'}</span>}
          {r.contas_total > 0 && <span className={`rs-chip${r.contas_pend ? '' : ' ok'}`}>Contas {r.contas_total - r.contas_pend}/{r.contas_total}</span>}
          {!r.tem_entrada && <span className="rs-chip aviso">sem vistoria de entrada</span>}
          {r.calculo_publicado && <span className="rs-chip ok">cálculo publicado</span>}
          {r.data_limite && !r.chaves_em && <span className="rs-chip">desocupação prevista {ddmm(r.data_limite)}</span>}
          {PAPEIS.filter(([k]) => k !== 'fiador' || r.fiador).map(([k, nome]) => {
            const u = r.acessos?.[k];
            const d = u ? -difDias(u) : null;
            return <span key={k} className={`rs-chip ${u == null ? 'aviso' : d! > 5 ? 'aviso' : 'ok'}`} title={u ? `Último acesso ${ddmm(u)}` : 'Nunca abriu o link'}>{nome}: {u == null ? 'não abriu' : d === 0 ? 'abriu hoje' : `há ${d}d`}</span>;
          })}
        </div>
        <div className="rs-acoes" onClick={(e) => e.stopPropagation()}>
          {ativa && !r.agenda_id && <button className="btn btn-primario btn-p" onClick={agendar}><Icone nome="agenda" tam={16} />Agendar saída</button>}
          {ativa && <button className="btn btn-p" onClick={fiador}>Fiador</button>}
          <button className="btn btn-p" onClick={abrir}>Abrir</button>
        </div>
      </div>
    </article>
  );
}
