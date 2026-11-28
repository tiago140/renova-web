// Inteligência de dados (Tiago, 27/11/2026): onde estão os problemas dos imóveis — infiltração, elétrica, hidráulica,
// trincas… — por cidade, região, bairro, imobiliária, prédio e endereço; a linha do tempo mês a mês; entrada × saída;
// o mapa; as fichas de cada prédio/endereço; visões salvas e as sugestões de categoria nova da NOVA.
// Alimenta sozinha: cada vistoria liberada é lida pela NOVA (função intel-dados, a cada 2 min).
// Dados em ../dados/intel.ts. Só para Tiago, Luiz e Junno (rv_ajustes 'intel_dados'), com o código do celular.
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type Camada, type Dim, type Ficha, type FiltrosIntel, type IntelPainel, intelApagarVisao, intelDecidirSugestao, intelFicha,
  intelLerAgora, intelPainel, intelSalvarVisao, intelSugestoes, intelVisoes, POUCOS, ROTULO_DIM, type Visao,
} from '../dados/intel';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, mensagemErro } from '../util';
import './vistorias/vistorias.css';
import './inteligencia.css';

const MapaIntel = lazy(() => import('./inteligencia/MapaIntel'));

type Periodo = '3m' | '6m' | '12m' | 'tudo' | 'pers';
const PERIODOS: [Periodo, string][] = [['3m', '3 meses'], ['6m', '6 meses'], ['12m', '12 meses'], ['tudo', 'Tudo'], ['pers', 'Personalizado']];
const hoje = () => new Date().toISOString().slice(0, 10);
const menosMeses = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 10); };
const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0);
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

export default function Inteligencia() {
  const aviso = useAviso();
  const [periodo, setPeriodo] = useState<Periodo>('12m');
  const [pers, setPers] = useState<{ de: string; ate: string }>({ de: menosMeses(12), ate: hoje() });
  const [f, setF] = useState<FiltrosIntel>({});
  const [dim, setDim] = useState<Dim>('bairro');
  const [ficha, setFicha] = useState<{ tipo: string; chave: string } | null>(null);
  const [lendo, setLendo] = useState(false);
  const [verTabela, setVerTabela] = useState(false);

  const [de, ate] = periodo === 'pers' ? [pers.de, pers.ate] : periodo === 'tudo' ? [null, null]
    : [menosMeses(periodo === '3m' ? 3 : periodo === '6m' ? 6 : 12), hoje()];
  const chave = JSON.stringify([de, ate, f]);
  const p = useCarregar(() => intelPainel(de, ate, f), [chave], [chave], { aoVivo: 120000 });
  const visoes = useCarregar(() => intelVisoes(), []);
  const sugest = useCarregar(() => intelSugestoes(), []);

  const mudar = (x: Partial<FiltrosIntel>) => setF((o) => {
    const n = { ...o, ...x };
    for (const k of Object.keys(n) as (keyof FiltrosIntel)[]) if (!n[k]) delete n[k];
    return n;
  });
  const ativos = Object.entries(f).filter(([, v]) => v);

  async function lerAgora() {
    setLendo(true);
    try {
      const r = await intelLerAgora();
      aviso(r.lidas ? `${r.lidas} ${r.lidas === 1 ? 'vistoria lida' : 'vistorias lidas'} agora.` : 'Nada novo para ler: tudo em dia.');
      p.recarregar();
      sugest.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setLendo(false);
    }
  }
  async function salvarVisao() {
    const nome = window.prompt('Nome da visão (ex.: "Piracicaba · infiltração"):');
    if (!nome?.trim()) return;
    try {
      await intelSalvarVisao(nome.trim(), { ...f, periodo, ...(periodo === 'pers' ? pers : {}) });
      aviso('Visão salva. Ela se atualiza sozinha a cada vistoria nova.');
      visoes.recarregar();
    } catch (e) { aviso(mensagemErro(e), true); }
  }
  function abrirVisao(v: Visao) {
    const { periodo: per, de: d0, ate: a0, ...resto } = v.filtros;
    setF(resto);
    if (per && PERIODOS.some(([k]) => k === per)) setPeriodo(per as Periodo);
    if (per === 'pers' && d0 && a0) setPers({ de: d0, ate: a0 });
  }

  const d = p.dados;
  const nomeCat = useMemo(() => Object.fromEntries((d?.categorias ?? []).map((c) => [c.codigo, c])), [d]);

  return (
    <div className="intel">
      <Topo titulo="Inteligência de dados" sub="Onde estão os problemas dos imóveis — por cidade, região, bairro, imobiliária, prédio e endereço. Alimenta sozinha a cada vistoria liberada.">
        <button className="btn" onClick={lerAgora} disabled={lendo}><Icone nome="ia" tam={16} />{lendo ? 'Lendo…' : 'Ler agora'}</button>
        <button className="btn" onClick={salvarVisao}><Icone nome="mais_" tam={16} />Salvar visão</button>
      </Topo>

      {/* filtros: uma linha só, acima de tudo */}
      <div className="intel-barra" role="search" aria-label="Período e filtros">
        <div className="vt-seg" role="group" aria-label="Período">
          {PERIODOS.map(([k, t]) => <button key={k} aria-pressed={periodo === k} onClick={() => setPeriodo(k)}>{t}</button>)}
        </div>
        {periodo === 'pers' && (
          <span className="vt-datas">
            <input className="entrada" type="date" value={pers.de} max={pers.ate} aria-label="De" onChange={(e) => e.target.value && setPers((x) => ({ ...x, de: e.target.value }))} />
            <span className="suave">até</span>
            <input className="entrada" type="date" value={pers.ate} min={pers.de} aria-label="Até" onChange={(e) => e.target.value && setPers((x) => ({ ...x, ate: e.target.value }))} />
          </span>
        )}
        <select className="entrada" value={f.cidade ?? ''} onChange={(e) => mudar({ cidade: e.target.value, bairro: undefined })} aria-label="Cidade">
          <option value="">Todas as cidades</option>
          {(d?.opcoes.cidades ?? []).map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="entrada" value={f.regiao ?? ''} onChange={(e) => mudar({ regiao: e.target.value })} aria-label="Região">
          <option value="">Todas as regiões</option>
          {(d?.opcoes.regioes ?? []).map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="entrada" value={f.bairro ?? ''} onChange={(e) => mudar({ bairro: e.target.value })} aria-label="Bairro">
          <option value="">Todos os bairros</option>
          {(d?.opcoes.bairros ?? []).map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="entrada" value={f.imob ?? ''} onChange={(e) => mudar({ imob: e.target.value })} aria-label="Imobiliária">
          <option value="">Todas as imobiliárias</option>
          {(d?.opcoes.imobs ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select className="entrada" value={f.categoria ?? ''} onChange={(e) => mudar({ categoria: e.target.value })} aria-label="Problema">
          <option value="">Todos os problemas</option>
          {(d?.categorias ?? []).map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
        </select>
        <select className="entrada" value={f.tipo ?? ''} onChange={(e) => mudar({ tipo: e.target.value })} aria-label="Tipo de vistoria">
          <option value="">Entrada e saída</option>
          <option value="ENTRADA">Só entrada</option>
          <option value="SAIDA">Só saída</option>
        </select>
        <select className="entrada" value={f.gravidade ?? ''} onChange={(e) => mudar({ gravidade: e.target.value })} aria-label="Gravidade">
          <option value="">Toda gravidade</option>
          <option value="danificado">Só danificado</option>
          <option value="atencao">Só atenção</option>
        </select>
      </div>

      {(ativos.length > 0 || (visoes.dados ?? []).length > 0) && (
        <div className="intel-chips">
          {(visoes.dados ?? []).map((v) => (
            <span key={v.id} className="intel-visao">
              <button className="vt-filtro" onClick={() => abrirVisao(v)} title="Abrir esta visão"><Icone nome="olho" tam={14} />{v.nome}</button>
              {v.minha && <button className="intel-x" aria-label={`Apagar a visão ${v.nome}`} onClick={async () => { if (confirm(`Apagar a visão "${v.nome}"?`)) { await intelApagarVisao(v.id); visoes.recarregar(); } }}><Icone nome="fechar" tam={12} /></button>}
            </span>
          ))}
          {ativos.map(([k, v]) => (
            <button key={k} className="vt-filtro" onClick={() => mudar({ [k]: undefined })} title="Tirar este filtro">
              {rotFiltro(k, String(v), d, nomeCat)}<Icone nome="fechar" tam={14} />
            </button>
          ))}
          {ativos.length > 1 && <button className="btn btn-fantasma" onClick={() => setF({})}>Limpar tudo</button>}
        </div>
      )}

      <FalhaAtualizar erro={p.erro} dados={d} tentar={p.recarregar} />
      {p.erro && !d ? <Erro erro={p.erro} tentar={p.recarregar} /> : !d ? <Carregando texto="Lendo os dados…" /> : (
        <div className="pilha intel-corpo">
          <Status d={d} />
          <Resumo d={d} />
          {d.resumo.vistorias === 0 ? (
            <div className="card intel-vazio">
              <Icone nome="info" />
              <div>
                <b>Nenhuma vistoria lida neste filtro.</b>
                <div className="suave">{d.resumo.pendentes ? `A NOVA está lendo as vistorias liberadas (${d.resumo.pendentes} na fila). Volte em alguns minutos.` : 'Amplie o período ou tire um filtro.'}</div>
              </div>
            </div>
          ) : (
            <>
              <div className="intel-grade2">
                <Frequentes d={d} sel={f.categoria} aoEscolher={(c) => mudar({ categoria: f.categoria === c ? undefined : c })} />
                <EntradaSaida d={d} />
              </div>
              <LinhaDoTempo d={d} cat={f.categoria} />
              <Camadas d={d} dim={dim} setDim={setDim} nomeCat={nomeCat} verTabela={verTabela} setVerTabela={setVerTabela}
                aoAbrir={(tipo, c) => setFicha({ tipo, chave: c })} />
              <section className="card pilha">
                <div className="intel-h"><h2>Mapa dos problemas</h2><span className="suave pequeno">uma bolha por vistoria com problema · cor = problema principal · borda escura = tem item danificado</span></div>
                <Suspense fallback={<Carregando texto="Abrindo o mapa…" />}>
                  <MapaIntel pontos={d.pontos} nomeCat={nomeCat} />
                </Suspense>
              </section>
            </>
          )}
          <Sugestoes lista={sugest.dados ?? []} aoMudar={() => { sugest.recarregar(); p.recarregar(); }} />
        </div>
      )}
      {ficha && <FichaModal tipo={ficha.tipo} chave={ficha.chave} nomeCat={nomeCat} aoFechar={() => setFicha(null)} />}
    </div>
  );
}

function rotFiltro(k: string, v: string, d: IntelPainel | undefined, nomeCat: Record<string, { nome: string }>) {
  if (k === 'categoria') return `Problema: ${nomeCat[v]?.nome ?? v}`;
  if (k === 'imob') return `Imobiliária: ${d?.opcoes.imobs.find((i) => i.id === v)?.nome ?? v}`;
  if (k === 'tipo') return v === 'SAIDA' ? 'Só saída' : 'Só entrada';
  if (k === 'gravidade') return v === 'danificado' ? 'Só danificado' : 'Só atenção';
  const r: Record<string, string> = { cidade: 'Cidade', regiao: 'Região', bairro: 'Bairro', predio: 'Prédio', endereco: 'Endereço' };
  return `${r[k] ?? k}: ${k === 'predio' || k === 'endereco' ? v.split('|').filter(Boolean).join(', ').toLowerCase() : v}`;
}

function Status({ d }: { d: IntelPainel }) {
  const r = d.resumo;
  return (
    <div className="intel-status suave pequeno">
      <span><Icone nome="relogio" tam={14} />{r.ultima_leitura ? `Última leitura da NOVA: ${dataHoraBr(r.ultima_leitura)}` : 'A NOVA ainda não leu nenhuma vistoria.'}</span>
      {r.pendentes > 0 && <span className="selo selo-azul">{r.pendentes} {r.pendentes === 1 ? 'vistoria liberada na fila' : 'vistorias liberadas na fila'}</span>}
      <span>Período: {dataBr(d.periodo.de)} a {dataBr(d.periodo.ate)} · comparado com {dataBr(d.periodo.anterior_de)} a {dataBr(d.periodo.anterior_ate)}</span>
    </div>
  );
}

function Delta({ agora, antes, base, baseAnt }: { agora: number; antes: number; base: number; baseAnt: number }) {
  if (!baseAnt || !base) return <span className="intel-delta neutro">sem período anterior</span>;
  const a = pct(agora, base), b = pct(antes, baseAnt), dif = a - b;
  if (dif === 0) return <span className="intel-delta neutro">= igual ao período anterior</span>;
  // mais problema é pior: subir fica vermelho
  return <span className={`intel-delta ${dif > 0 ? 'pior' : 'melhor'}`}>{dif > 0 ? '▲' : '▼'} {Math.abs(dif)} p.p. vs. período anterior ({b}%)</span>;
}

function Resumo({ d }: { d: IntelPainel }) {
  const r = d.resumo;
  return (
    <div className="intel-kpis">
      <div className="card intel-kpi">
        <div className="intel-kpi-r">Vistorias lidas</div>
        <div className="intel-kpi-n">{r.vistorias}</div>
        <div className="suave pequeno">{r.vistorias_ant ? `${r.vistorias_ant} no período anterior` : 'no período'}</div>
      </div>
      <div className="card intel-kpi">
        <div className="intel-kpi-r">Com algum problema</div>
        <div className="intel-kpi-n">{pct(r.com_problema, r.vistorias)}<small>%</small></div>
        <div className="pequeno">{r.com_problema} de {r.vistorias} · <Delta agora={r.com_problema} antes={r.com_problema_ant} base={r.vistorias} baseAnt={r.vistorias_ant} /></div>
      </div>
      <div className="card intel-kpi">
        <div className="intel-kpi-r">Itens com problema</div>
        <div className="intel-kpi-n">{r.itens_problema}</div>
        <div className="suave pequeno">{r.vistorias ? `${(r.itens_problema / r.vistorias).toFixed(1).replace('.', ',')} por vistoria` : ''}</div>
      </div>
      <div className="card intel-kpi">
        <div className="intel-kpi-r">Danificados</div>
        <div className="intel-kpi-n">{r.danificados}</div>
        <div className="suave pequeno">quebrado, sem funcionar, vazamento ativo, cupim…</div>
      </div>
    </div>
  );
}

function Frequentes({ d, sel, aoEscolher }: { d: IntelPainel; sel?: string; aoEscolher: (c: string) => void }) {
  const base = d.resumo.vistorias, baseAnt = d.resumo.vistorias_ant;
  const max = Math.max(1, ...d.por_categoria.map((c) => pct(c.vistorias, base)));
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Problemas mais frequentes</h2><span className="suave pequeno">% das vistorias com o problema · toque para filtrar</span></div>
      {!d.por_categoria.length ? <div className="suave">Nenhum problema no período.</div> : (
        <div className="intel-barras" role="list">
          {d.por_categoria.map((c) => {
            const v = pct(c.vistorias, base);
            const dif = baseAnt ? v - pct(c.vistorias_ant, baseAnt) : null;
            return (
              <button key={c.codigo} role="listitem" className={`intel-barra-l${sel === c.codigo ? ' sel' : ''}`} onClick={() => aoEscolher(c.codigo)}
                title={`${c.nome}: ${c.vistorias} de ${base} vistorias (${v}%) · ${c.itens} itens · ${c.danificados} danificados`}>
                <span className="intel-barra-nome"><i style={{ background: c.cor }} />{c.nome}</span>
                <span className="intel-barra-trilho"><span style={{ width: `${(100 * v) / max}%`, background: c.cor }} /></span>
                <span className="intel-barra-v"><b>{v}%</b> <span className="suave">{c.vistorias}</span>
                  {dif != null && dif !== 0 && <span className={`intel-mini ${dif > 0 ? 'pior' : 'melhor'}`}>{dif > 0 ? '▲' : '▼'}{Math.abs(dif)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function EntradaSaida({ d }: { d: IntelPainel }) {
  const e = d.base_tipos.ENTRADA, s = d.base_tipos.SAIDA;
  const linhas = d.entrada_saida.filter((x) => x.entrada || x.saida);
  const max = Math.max(1, ...linhas.flatMap((x) => [pct(x.entrada, e), pct(x.saida, s)]));
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Entrada × saída</h2><span className="suave pequeno">o que mais piora durante a locação · {e} entradas e {s} saídas</span></div>
      <div className="intel-legenda pequeno"><span><i className="es-e" />Na entrada</span><span><i className="es-s" />Na saída</span></div>
      {!linhas.length || !e || !s ? <div className="suave">Precisa de vistorias de entrada e de saída no período para comparar.</div> : (
        <div className="intel-es">
          {linhas.map((x) => {
            const a = pct(x.entrada, e), b = pct(x.saida, s);
            return (
              <div key={x.codigo} className="intel-es-l" title={`${x.nome}: ${a}% das entradas, ${b}% das saídas`}>
                <span className="intel-barra-nome"><i style={{ background: x.cor }} />{x.nome}</span>
                <span className="intel-es-b">
                  <span className="es-e" style={{ width: `${(100 * a) / max}%` }} /><span className="pequeno">{a}%</span>
                </span>
                <span className="intel-es-b">
                  <span className="es-s" style={{ width: `${(100 * b) / max}%` }} /><span className="pequeno"><b>{b}%</b>{b - a >= 10 && <span className="intel-mini pior"> +{b - a}</span>}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Linha do tempo mês a mês: % das vistorias do mês com cada problema (as 4 categorias que mais aparecem, ou a escolhida). */
function LinhaDoTempo({ d, cat }: { d: IntelPainel; cat?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const cats = (cat ? d.por_categoria.filter((c) => c.codigo === cat) : d.por_categoria.filter((c) => c.codigo !== 'outros').slice(0, 4));
  const serie = d.serie;
  const W = 760, H = 220, pl = 36, pr = 12, pt = 12, pb = 28;
  const n = serie.length;
  const x = (i: number) => pl + (n <= 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1));
  const valores = serie.map((s) => Object.fromEntries(cats.map((c) => [c.codigo, s.vistorias ? pct(s.cats[c.codigo] ?? 0, s.vistorias) : null])));
  const max = Math.max(10, ...valores.flatMap((v) => Object.values(v).filter((y): y is number => y != null)));
  const topo = Math.ceil(max / 10) * 10;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / topo);
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Linha do tempo</h2><span className="suave pequeno">% das vistorias de cada mês com o problema · meses com menos de {POUCOS} vistorias em cinza</span></div>
      <div className="intel-legenda pequeno">
        {cats.map((c) => <span key={c.codigo}><i style={{ background: c.cor }} />{c.nome}</span>)}
      </div>
      <div className="intel-graf" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Linha do tempo dos problemas por mês">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line x1={pl} x2={W - pr} y1={y(topo * t)} y2={y(topo * t)} className="grade" />
              <text x={pl - 6} y={y(topo * t) + 4} className="eixo" textAnchor="end">{Math.round(topo * t)}%</text>
            </g>
          ))}
          {serie.map((s, i) => (
            <g key={s.mes}>
              {s.vistorias > 0 && s.vistorias < POUCOS && <rect x={x(i) - 8} y={pt} width={16} height={H - pt - pb} className="poucos" />}
              {(n <= 12 || i % Math.ceil(n / 12) === 0) && <text x={x(i)} y={H - 8} className="eixo" textAnchor="middle">{rotMes(s.mes)}</text>}
              <rect x={x(i) - (W - pl - pr) / Math.max(1, n) / 2} y={pt} width={(W - pl - pr) / Math.max(1, n)} height={H - pt - pb} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          ))}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pt} y2={H - pb} className="cruz" />}
          {cats.map((c) => {
            const pts = valores.map((v, i) => (v[c.codigo] == null ? null : [x(i), y(v[c.codigo] as number)] as const));
            const caminho = pts.reduce((acc, p0, i) => (p0 ? `${acc}${acc && pts[i - 1] ? 'L' : 'M'}${p0[0].toFixed(1)},${p0[1].toFixed(1)}` : acc), '');
            return (
              <g key={c.codigo}>
                <path d={caminho} fill="none" stroke={c.cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {pts.map((p0, i) => p0 && <circle key={i} cx={p0[0]} cy={p0[1]} r={hover === i ? 5 : 3.5} fill={c.cor} stroke="var(--card)" strokeWidth={2} />)}
              </g>
            );
          })}
        </svg>
        {hover != null && serie[hover] && (
          <div className="intel-tip" style={{ left: `${(100 * x(hover)) / W}%` }}>
            <b>{rotMes(serie[hover].mes)}</b> · {serie[hover].vistorias} vistorias{serie[hover].vistorias < POUCOS && serie[hover].vistorias > 0 ? ' (poucos dados)' : ''}
            {cats.map((c) => <div key={c.codigo}><i style={{ background: c.cor }} />{c.nome}: <b>{valores[hover][c.codigo] ?? '—'}{valores[hover][c.codigo] != null ? '%' : ''}</b> ({serie[hover].cats[c.codigo] ?? 0})</div>)}
          </div>
        )}
      </div>
    </section>
  );
}

const DIMS: Dim[] = ['bairro', 'predio', 'endereco', 'cidade', 'regiao', 'imob'];
function Camadas({ d, dim, setDim, nomeCat, verTabela, setVerTabela, aoAbrir }: {
  d: IntelPainel; dim: Dim; setDim: (x: Dim) => void; nomeCat: Record<string, { nome: string; cor: string }>;
  verTabela: boolean; setVerTabela: (v: boolean) => void; aoAbrir: (tipo: string, chave: string) => void;
}) {
  const lista: Camada[] = d.camadas[dim] ?? [];
  const [so, setSo] = useState(false);
  const mostrar = so ? lista.filter((l) => l.vistorias >= POUCOS) : lista;
  return (
    <section className="card pilha">
      <div className="intel-h">
        <h2>Onde estão os problemas</h2>
        <span className="suave pequeno">ordenado por vistorias com problema · toque numa linha para ver a ficha com o histórico</span>
      </div>
      <div className="linha">
        <div className="vt-seg" role="tablist" aria-label="Camada">
          {DIMS.map((x) => <button key={x} role="tab" aria-selected={dim === x} aria-pressed={dim === x} onClick={() => setDim(x)}>{ROTULO_DIM[x]}</button>)}
        </div>
        <label className="linha pequeno suave"><input type="checkbox" checked={so} onChange={(e) => setSo(e.target.checked)} />Só com {POUCOS}+ vistorias</label>
        <button className="btn btn-fantasma" onClick={() => setVerTabela(!verTabela)}>{verTabela ? 'Ver em barras' : 'Ver em tabela'}</button>
      </div>
      {!mostrar.length ? <div className="suave">{dim === 'predio' ? 'Nenhum prédio com mais de uma vistoria no período ainda.' : 'Nada para mostrar com estes filtros.'}</div> : verTabela ? (
        <div className="card-tabela">
          <table className="tabela">
            <thead><tr><th>{ROTULO_DIM[dim]}</th><th>Vistorias</th><th>Com problema</th><th>%</th><th>Itens</th><th>Mais frequentes</th></tr></thead>
            <tbody>
              {mostrar.map((l) => (
                <tr key={l.chave} className="clicavel" onClick={() => aoAbrir(dim, l.chave)}>
                  <td className="forte">{l.nome}{dim === 'bairro' && l.cidade ? <span className="suave"> · {l.cidade}</span> : null}</td>
                  <td>{l.vistorias}</td><td>{l.com_problema}</td><td>{pct(l.com_problema, l.vistorias)}%</td><td>{l.itens}</td>
                  <td>{l.top.map((t) => nomeCat[t.categoria]?.nome ?? t.categoria).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="intel-ranking">
          {mostrar.slice(0, 30).map((l) => {
            const v = pct(l.com_problema, l.vistorias);
            return (
              <button key={l.chave} className="intel-rank-l" onClick={() => aoAbrir(dim, l.chave)} title={`${l.nome}: ${l.com_problema} de ${l.vistorias} vistorias com problema (${v}%)`}>
                <span className="intel-rank-nome">
                  <b>{l.nome}</b>{(dim === 'bairro' || dim === 'predio' || dim === 'endereco') && l.cidade ? <span className="suave"> · {l.cidade}</span> : null}
                  {l.vistorias < POUCOS && <span className="selo intel-poucos">poucos dados</span>}
                </span>
                <span className="intel-rank-barra"><span style={{ width: `${v}%` }} /></span>
                <span className="intel-rank-v"><b>{v}%</b> <span className="suave pequeno">{l.com_problema}/{l.vistorias}</span></span>
                <span className="intel-rank-top">
                  {l.top.map((t) => <span key={t.categoria} className="intel-tag"><i style={{ background: nomeCat[t.categoria]?.cor }} />{nomeCat[t.categoria]?.nome ?? t.categoria} <b>{t.n}</b></span>)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function FichaModal({ tipo, chave, nomeCat, aoFechar }: { tipo: string; chave: string; nomeCat: Record<string, { nome: string; cor: string }>; aoFechar: () => void }) {
  const f = useCarregar<Ficha>(() => intelFicha(tipo, chave), [tipo, chave]);
  const x = f.dados;
  return (
    <Modal titulo={x?.nome ?? 'Ficha'} aoFechar={aoFechar} largura={820}>
      {f.erro ? <Erro erro={f.erro} tentar={f.recarregar} /> : !x ? <Carregando /> : (
        <div className="pilha">
          <div className="suave pequeno">{ROTULO_DIM[tipo as Dim] ?? tipo} · {x.vistorias.length} {x.vistorias.length === 1 ? 'vistoria' : 'vistorias'} lidas{x.vistorias.length < POUCOS ? ' · poucos dados' : ''}</div>
          {x.resumo.length > 0 && (
            <div className="linha">
              {x.resumo.map((r) => (
                <span key={r.categoria} className="intel-tag grande"><i style={{ background: nomeCat[r.categoria]?.cor }} />{nomeCat[r.categoria]?.nome ?? r.categoria}
                  <b>{r.n} de {x.vistorias.length}</b>{r.danificados > 0 && <span className="intel-mini pior">{r.danificados} danif.</span>}</span>
              ))}
            </div>
          )}
          {x.vistorias.map((v) => (
            <div key={v.vistoria_id} className="intel-ficha-v">
              <div className="linha">
                <Link to={`/vistorias/${v.vistoria_id}`} className="forte">{v.codigo ?? 'Vistoria'}</Link>
                <span className={`selo selo-tipo-${v.tipo === 'SAIDA' ? 'saida' : 'entrada'}`}>{v.tipo === 'SAIDA' ? 'Saída' : v.tipo === 'ENTRADA' ? 'Entrada' : v.tipo}</span>
                <span className="suave pequeno">{dataBr(v.data)}{v.imob ? ` · ${v.imob}` : ''}</span>
              </div>
              <div className="suave pequeno">{v.endereco}</div>
              {v.problemas.length === 0 ? <div className="pequeno intel-ok">Nenhum problema encontrado.</div> : (
                <ul className="intel-probs">
                  {v.problemas.map((p0, i) => (
                    <li key={i}><i style={{ background: nomeCat[p0.categoria]?.cor }} /><b>{p0.ambiente} · {p0.item}</b> — {p0.trecho}
                      {p0.gravidade === 'danificado' && <span className="selo selo-vermelho">danificado</span>}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function Sugestoes({ lista, aoMudar }: { lista: { id: number; nome: string; exemplos: string[]; vezes: number }[]; aoMudar: () => void }) {
  const aviso = useAviso();
  if (!lista.length) return null;
  async function decidir(id: number, acao: 'criar' | 'ignorar', nome?: string) {
    try {
      await intelDecidirSugestao(id, acao, nome);
      aviso(acao === 'criar' ? 'Categoria criada. A NOVA vai reler as vistorias com ela nos próximos minutos.' : 'Sugestão ignorada.');
      aoMudar();
    } catch (e) { aviso(mensagemErro(e), true); }
  }
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Padrões novos que a NOVA encontrou</h2><span className="suave pequeno">problemas que não cabem nas categorias de hoje · você decide se viram categoria</span></div>
      {lista.map((s) => (
        <div key={s.id} className="intel-sug">
          <div className="cresce">
            <b>{s.nome}</b> <span className="suave pequeno">· apareceu {s.vezes} {s.vezes === 1 ? 'vez' : 'vezes'}</span>
            <div className="suave pequeno">{s.exemplos.slice(0, 3).map((e) => `“${e}”`).join(' · ')}</div>
          </div>
          <button className="btn btn-primario" onClick={() => { const n = window.prompt('Nome da categoria nova:', s.nome); if (n?.trim()) decidir(s.id, 'criar', n.trim()); }}>Virar categoria</button>
          <button className="btn btn-fantasma" onClick={() => decidir(s.id, 'ignorar')}>Ignorar</button>
        </div>
      ))}
    </section>
  );
}
