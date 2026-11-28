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
              <Camadas d={d} dim={dim} setDim={setDim} nomeCat={nomeCat} verTabela={verTabela} setVerTabela={setVerTabela}
                aoAbrir={(tipo, c) => setFicha({ tipo, chave: c })} />
              <LinhaDoTempo d={d} cat={f.categoria} />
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
  if (dif === 0) return <span className="intel-delta neutro">= período anterior</span>;
  // mais problema é pior: subir fica vermelho
  return <span className={`intel-delta ${dif > 0 ? 'pior' : 'melhor'}`}>{dif > 0 ? '▲' : '▼'} {Math.abs(dif)} p.p. vs. anterior</span>;
}

/** Mini-gráfico de tendência dos indicadores (sem eixos: só a forma). */
function Mini({ v }: { v: number[] }) {
  if (v.length < 2) return <div className="intel-mini-vazio" />;
  const mn = Math.min(...v), mx = Math.max(...v);
  const pts = v.map((y, i) => `${((i * 120) / (v.length - 1)).toFixed(1)},${(30 - (26 * (y - mn)) / (mx - mn || 1)).toFixed(1)}`).join(' ');
  return <svg className="intel-spark" viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden><polyline fill="none" points={pts} /></svg>;
}

/** Três conclusões prontas, tiradas dos números da tela. */
function destaques(d: IntelPainel): string[] {
  const out: string[] = [];
  const cats = d.por_categoria.filter((c) => c.codigo !== 'outros' && c.vistorias > 0);
  const tot = cats.reduce((s, c) => s + c.vistorias, 0);
  if (cats.length >= 3 && tot > 0) {
    const top = cats.slice(0, 3);
    out.push(`${top.map((c) => c.nome).join(', ')} concentram ${pct(top.reduce((s, c) => s + c.vistorias, 0), tot)}% das ocorrências — é onde vale agir primeiro.`);
  } else if (cats[0]) out.push(`${cats[0].nome} é o problema mais frequente: ${pct(cats[0].vistorias, d.resumo.vistorias)}% das vistorias.`);
  // ponto fora da curva: bairro (com base suficiente) onde um problema aparece bem acima da média geral
  let melhor: { nome: string; cat: string; v: number; media: number } | null = null;
  for (const b of d.camadas.bairro ?? []) {
    if (b.vistorias < POUCOS) continue;
    for (const t of b.top) {
      const c = cats.find((x) => x.codigo === t.categoria);
      if (!c || t.n < 3) continue;
      const v = pct(t.n, b.vistorias), media = pct(c.vistorias, d.resumo.vistorias);
      if (v - media >= 15 && (!melhor || v - media > melhor.v - melhor.media)) melhor = { nome: `${b.nome}${b.cidade ? ` (${b.cidade})` : ''}`, cat: c.nome, v, media };
    }
  }
  out.push(melhor ? `${melhor.cat} no bairro ${melhor.nome}: ${melhor.v}% das vistorias, contra ${melhor.media}% na média geral.`
    : `Por bairro ainda há poucos dados (menos de ${POUCOS} vistorias em quase todos): os números ficam firmes conforme a base cresce.`);
  const e = d.base_tipos.ENTRADA, s = d.base_tipos.SAIDA;
  const es = e >= POUCOS && s >= POUCOS
    ? d.entrada_saida.filter((x) => x.codigo !== 'outros').map((x) => ({ ...x, a: pct(x.entrada, e), b: pct(x.saida, s) })).sort((x, y) => (y.b - y.a) - (x.b - x.a))[0] : null;
  if (es && es.b - es.a >= 5) out.push(`${es.nome} é o que mais piora na locação: ${es.a}% na entrada → ${es.b}% na saída.`);
  else if (d.resumo.itens_problema) out.push(`${pct(d.resumo.danificados, d.resumo.itens_problema)}% dos itens com problema estão danificados (quebrado, sem funcionar, vazamento ativo).`);
  return out;
}

function Resumo({ d }: { d: IntelPainel }) {
  const r = d.resumo;
  const meses = d.serie.filter((s) => s.vistorias > 0);
  const n1 = d.por_categoria.find((c) => c.codigo !== 'outros');
  const frases = destaques(d);
  return (
    <>
      {r.vistorias > 0 && (
        <div className="intel-destaques">
          {frases.map((t, i) => <div key={i}><b>Destaque {i + 1}</b>{t}</div>)}
        </div>
      )}
      <div className="intel-kpis">
        <div className="card intel-kpi">
          <div className="intel-kpi-r">Vistorias lidas</div>
          <div className="intel-kpi-n">{r.vistorias}</div>
          <div className="suave pequeno">{r.vistorias_ant ? `${r.vistorias_ant} no período anterior` : 'no período'}</div>
          <Mini v={d.serie.map((s) => s.vistorias)} />
        </div>
        <div className="card intel-kpi">
          <div className="intel-kpi-r">Com problema</div>
          <div className="intel-kpi-n">{pct(r.com_problema, r.vistorias)}<small>%</small></div>
          <div className="pequeno"><Delta agora={r.com_problema} antes={r.com_problema_ant} base={r.vistorias} baseAnt={r.vistorias_ant} /></div>
          <Mini v={meses.map((s) => pct(s.com_problema, s.vistorias))} />
        </div>
        <div className="card intel-kpi">
          <div className="intel-kpi-r">Problemas por vistoria</div>
          <div className="intel-kpi-n">{r.vistorias ? (r.itens_problema / r.vistorias).toFixed(1).replace('.', ',') : '0'}</div>
          <div className="suave pequeno">{r.itens_problema} itens com problema</div>
          <Mini v={meses.map((s) => (s.itens ?? 0) / s.vistorias)} />
        </div>
        <div className="card intel-kpi">
          <div className="intel-kpi-r">Itens danificados</div>
          <div className="intel-kpi-n">{r.danificados}</div>
          <div className="suave pequeno">{r.itens_problema ? `${pct(r.danificados, r.itens_problema)}% dos itens com problema` : ''}</div>
          <Mini v={meses.map((s) => s.danificados ?? 0)} />
        </div>
        <div className="card intel-kpi">
          <div className="intel-kpi-r">Problema nº 1</div>
          <div className="intel-kpi-n intel-kpi-txt">{n1?.nome ?? '—'}</div>
          <div className="suave pequeno">{n1 ? `${pct(n1.vistorias, r.vistorias)}% das vistorias` : ''}</div>
          <Mini v={n1 ? meses.map((s) => pct(s.cats[n1.codigo] ?? 0, s.vistorias)) : []} />
        </div>
      </div>
    </>
  );
}

/** Pareto: vistorias com cada problema, do maior para o menor, com o % acumulado das ocorrências. */
function Frequentes({ d, sel, aoEscolher }: { d: IntelPainel; sel?: string; aoEscolher: (c: string) => void }) {
  const cats = d.por_categoria.filter((c) => c.vistorias > 0);
  const W = 700, H = 290, pl = 36, pr = 16, pt = 22, pb = 62;
  const max = Math.max(1, ...cats.map((c) => c.vistorias));
  const topo = Math.ceil(max / 5) * 5;
  const tot = cats.reduce((s, c) => s + c.vistorias, 0);
  const bw = (W - pl - pr) / Math.max(1, cats.length);
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / topo);
  let ac = 0, forte = 0, somaForte = 0;
  // as primeiras categorias que somam metade das ocorrências ficam em destaque
  for (const c of cats) { if (somaForte * 2 >= tot) break; somaForte += c.vistorias; forte++; }
  const pts = cats.map((c, i) => { ac += c.vistorias; return { x: pl + i * bw + bw / 2, yy: pt + (H - pt - pb) * (1 - ac / tot), p: pct(ac, tot) }; });
  const quebra = (nome: string) => { const p = nome.split(' '); const m = Math.ceil(p.length / 2); return p.length > 2 ? [p.slice(0, m).join(' '), p.slice(m).join(' ')] : [nome]; };
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Pareto dos problemas</h2><span className="suave pequeno">vistorias com cada problema, do maior para o menor · linha = % acumulado · toque numa barra para filtrar</span></div>
      {!cats.length ? <div className="suave">Nenhum problema no período.</div> : (
        <div className="intel-graf">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Pareto dos problemas">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}><line x1={pl} x2={W - pr} y1={y(topo * t)} y2={y(topo * t)} className="grade" /><text x={pl - 6} y={y(topo * t) + 4} className="eixo" textAnchor="end">{Math.round(topo * t)}</text></g>
            ))}
            {cats.map((c, i) => (
              <g key={c.codigo} className="intel-pareto-b" onClick={() => aoEscolher(c.codigo)}>
                <title>{`${c.nome}: ${c.vistorias} de ${d.resumo.vistorias} vistorias (${pct(c.vistorias, d.resumo.vistorias)}%) · ${c.itens} itens · ${c.danificados} danificados`}</title>
                <rect x={pl + i * bw + bw * 0.14} y={y(c.vistorias)} width={bw * 0.72} height={Math.max(1, H - pb - y(c.vistorias))} rx={4}
                  className={sel === c.codigo ? 'sel' : i < forte ? 'forte' : 'fraco'} />
                <text x={pl + i * bw + bw / 2} y={y(c.vistorias) - 6} className="rotulo" textAnchor="middle">{c.vistorias}</text>
                {quebra(c.nome).map((l, k) => <text key={k} x={pl + i * bw + bw / 2} y={H - pb + 16 + k * 13} className="eixo nome" textAnchor="middle">{l}</text>)}
              </g>
            ))}
            <polyline className="acum" fill="none" points={pts.map((p0) => `${p0.x.toFixed(1)},${p0.yy.toFixed(1)}`).join(' ')} />
            {pts.map((p0, i) => (
              <g key={i}><circle className="acum-p" cx={p0.x} cy={p0.yy} r={3.5} /><text x={p0.x + 6} y={p0.yy - 7} className="acum-t">{p0.p}%</text></g>
            ))}
          </svg>
          <div className="suave pequeno">Em azul-escuro: {forte === 1 ? 'a categoria que soma' : `as ${forte} categorias que somam`} metade das ocorrências — onde vale agir primeiro.</div>
        </div>
      )}
    </section>
  );
}

/** Entrada × saída em halteres: dois pontos por problema; a distância é o quanto piora na locação. */
function EntradaSaida({ d }: { d: IntelPainel }) {
  const e = d.base_tipos.ENTRADA, s = d.base_tipos.SAIDA;
  const linhas = d.entrada_saida.filter((x) => x.entrada || x.saida).map((x) => ({ ...x, a: pct(x.entrada, e), b: pct(x.saida, s) })).sort((x, y) => (y.b - y.a) - (x.b - x.a));
  const W = 600, rh = 34, x0 = 190;
  const x = (v: number) => x0 + (v * (W - x0 - 70)) / 100;
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Entrada × saída</h2><span className="suave pequeno">% das vistorias com o problema · a distância mostra o quanto piora na locação · {e} entradas e {s} saídas</span></div>
      <div className="intel-legenda pequeno"><span><i className="es-e" />Entrada</span><span><i className="es-s" />Saída</span></div>
      {!linhas.length || !e || !s ? <div className="suave">Precisa de vistorias de entrada e de saída no período para comparar.</div> : (
        <div className="intel-graf">
          <svg viewBox={`0 0 ${W} ${linhas.length * rh + 24}`} role="img" aria-label="Entrada e saída por problema" style={{ minWidth: 420 }}>
            {[0, 25, 50, 75, 100].map((t) => (
              <g key={t}><line x1={x(t)} x2={x(t)} y1={0} y2={linhas.length * rh} className="grade" /><text x={x(t)} y={linhas.length * rh + 16} className="eixo" textAnchor="middle">{t}%</text></g>
            ))}
            {linhas.map((l, i) => {
              const yy = i * rh + 17, dif = l.b - l.a;
              return (
                <g key={l.codigo}>
                  <title>{`${l.nome}: ${l.a}% das entradas (${l.entrada}), ${l.b}% das saídas (${l.saida})`}</title>
                  <text x={0} y={yy + 4} className="nome-l">{l.nome}</text>
                  <line x1={x(l.a)} x2={x(l.b)} y1={yy} y2={yy} className="haste" />
                  <circle cx={x(l.a)} cy={yy} r={6} className="es-e" /><circle cx={x(l.b)} cy={yy} r={6} className="es-s" />
                  <text x={Math.max(x(l.a), x(l.b)) + 11} y={yy + 4} className={`dif${dif >= 20 ? ' pior' : ''}`}>{dif > 0 ? '+' : ''}{dif} p.p.</text>
                </g>
              );
            })}
          </svg>
          {(e < POUCOS || s < POUCOS) && <div className="suave pequeno">Poucos dados: menos de {POUCOS} vistorias de entrada ou de saída no período.</div>}
        </div>
      )}
    </section>
  );
}

/** Evolução mês a mês em mini-gráficos: um por problema, todos na mesma escala (% das vistorias do mês). */
function LinhaDoTempo({ d, cat }: { d: IntelPainel; cat?: string }) {
  const meses = d.serie.filter((s) => s.vistorias > 0);
  const cats = (cat ? d.por_categoria.filter((c) => c.codigo === cat) : d.por_categoria.filter((c) => c.vistorias > 0)).slice(0, 8);
  const series = cats.map((c) => ({ c, v: meses.map((m) => pct(m.cats[c.codigo] ?? 0, m.vistorias)) }));
  const topo = Math.max(10, ...series.flatMap((x) => x.v));
  return (
    <section className="card pilha">
      <div className="intel-h"><h2>Evolução mês a mês</h2><span className="suave pequeno">um gráfico por problema, todos na mesma escala · % das vistorias do mês · a seta compara o último mês com o primeiro</span></div>
      {meses.length < 2 ? <div className="suave">Ainda há só {meses.length === 1 ? 'um mês' : 'nenhum mês'} com vistorias no período: a evolução aparece a partir do segundo mês.</div> : (
        <div className="intel-multi">
          {series.map(({ c, v }) => {
            const dif = v[v.length - 1] - v[0];
            const pts = v.map((y, i) => `${((i * 120) / (v.length - 1)).toFixed(1)},${(42 - (y * 40) / topo).toFixed(1)}`).join(' ');
            return (
              <div key={c.codigo} title={meses.map((m, i) => `${rotMes(m.mes)}: ${v[i]}% (${m.cats[c.codigo] ?? 0} de ${m.vistorias})`).join('\n')}>
                <div className="intel-multi-n">{c.nome}</div>
                <div className="intel-multi-v">{v[v.length - 1]}% {dif !== 0 && <span className={`intel-mini ${dif > 0 ? 'pior' : 'melhor'}`}>{dif > 0 ? '▲' : '▼'}{Math.abs(dif)}</span>}</div>
                <svg viewBox="0 0 120 44" preserveAspectRatio="none" aria-hidden><polygon className="area" points={`0,44 ${pts} 120,44`} /><polyline fill="none" points={pts} /></svg>
                <div className="intel-multi-e"><span>{rotMes(meses[0].mes)}</span><span>{rotMes(meses[meses.length - 1].mes)}</span></div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const DIMS: Dim[] = ['bairro', 'predio', 'endereco', 'cidade', 'regiao', 'imob'];
/** Onde estão os problemas: mapa de calor (camada × problema) e os 10 locais mais críticos com semáforo. */
function Camadas({ d, dim, setDim, aoAbrir }: {
  d: IntelPainel; dim: Dim; setDim: (x: Dim) => void; nomeCat: Record<string, { nome: string; cor: string }>;
  verTabela: boolean; setVerTabela: (v: boolean) => void; aoAbrir: (tipo: string, chave: string) => void;
}) {
  const lista: Camada[] = d.camadas[dim] ?? [];
  const cats = d.por_categoria.filter((c) => c.vistorias > 0).slice(0, 9);
  const linhas = [...lista].sort((a, b) => b.vistorias - a.vistorias || b.itens - a.itens).slice(0, 14);
  const media = d.resumo.vistorias ? d.resumo.itens_problema / d.resumo.vistorias : 0;
  const porV = (l: Camada) => (l.vistorias ? l.itens / l.vistorias : 0);
  // críticos: mais problemas por vistoria; quem tem base (5+) vem antes
  const top = [...lista].filter((l) => l.itens > 0).sort((a, b) => Number(b.vistorias >= POUCOS) - Number(a.vistorias >= POUCOS) || porV(b) - porV(a)).slice(0, 10);
  const maxV = Math.max(1, ...top.map(porV));
  const fundo = (v: number) => { const t = Math.min(1, v / 80); return `rgb(${Math.round(238 - 214 * t)},${Math.round(242 - 195 * t)},${Math.round(247 - 167 * t)})`; };
  const local = (l: Camada) => <><b>{l.nome}</b>{(dim === 'bairro' || dim === 'predio' || dim === 'endereco') && l.cidade ? <span className="suave"> · {l.cidade}</span> : null}</>;
  return (
    <>
      <section className="card pilha">
        <div className="intel-h"><h2>Mapa de calor: {ROTULO_DIM[dim].toLowerCase()} × problema</h2>
          <span className="suave pequeno">% das vistorias do local com cada problema · quanto mais escuro, mais frequente · cinza = menos de {POUCOS} vistorias (poucos dados) · toque na linha para ver a ficha</span></div>
        <div className="vt-seg" role="tablist" aria-label="Ver por">
          {DIMS.map((x) => <button key={x} role="tab" aria-selected={dim === x} aria-pressed={dim === x} onClick={() => setDim(x)}>{ROTULO_DIM[x]}</button>)}
        </div>
        {!linhas.length ? <div className="suave">{dim === 'predio' ? 'Nenhum prédio com mais de uma vistoria no período ainda.' : 'Nada para mostrar com estes filtros.'}</div> : (
          <div className="intel-calor-rolo">
            <table className="intel-calor">
              <thead><tr><th className="l">{ROTULO_DIM[dim]}</th><th>Vistorias</th>{cats.map((c) => <th key={c.codigo}>{c.nome}</th>)}</tr></thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.chave} onClick={() => aoAbrir(dim, l.chave)}>
                    <td className="l">{local(l)}</td>
                    <td className="n">{l.vistorias}</td>
                    {cats.map((c) => {
                      const n = l.top.find((t) => t.categoria === c.codigo)?.n ?? 0, v = pct(n, l.vistorias);
                      return l.vistorias < POUCOS
                        ? <td key={c.codigo} className="v poucos" title={`${c.nome}: ${n} de ${l.vistorias} (poucos dados)`}>{v}%</td>
                        : <td key={c.codigo} className="v" style={{ background: fundo(v), color: v > 42 ? '#fff' : undefined }} title={`${c.nome}: ${n} de ${l.vistorias} vistorias`}>{v}%</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card pilha">
        <div className="intel-h"><h2>Top 10 mais críticos · {ROTULO_DIM[dim].toLowerCase()}</h2>
          <span className="suave pequeno">problemas por vistoria · semáforo contra a média geral ({media.toFixed(1).replace('.', ',')}): vermelho = bem acima · amarelo = perto · verde = abaixo</span></div>
        {!top.length ? <div className="suave">Nada para mostrar com estes filtros.</div> : (
          <div className="card-tabela">
            <table className="tabela intel-top">
              <thead><tr><th>Local</th><th>Vistorias</th><th>Problemas por vistoria</th><th>Mais frequentes</th></tr></thead>
              <tbody>
                {top.map((l) => {
                  const v = porV(l), cor = l.vistorias < POUCOS ? 'cinza' : v > media * 1.3 ? 'vermelho' : v >= media * 0.8 ? 'amarelo' : 'verde';
                  return (
                    <tr key={l.chave} className="clicavel" onClick={() => aoAbrir(dim, l.chave)}>
                      <td><span className={`intel-farol ${cor}`} title={cor === 'cinza' ? 'Poucos dados' : cor === 'vermelho' ? 'Bem acima da média' : cor === 'amarelo' ? 'Perto da média' : 'Abaixo da média'} />{local(l)}
                        {l.vistorias < POUCOS && <span className="selo intel-poucos">poucos dados</span>}</td>
                      <td>{l.vistorias}</td>
                      <td><span className="intel-top-b"><span><span style={{ width: `${(100 * v) / maxV}%` }} /></span><b>{v.toFixed(1).replace('.', ',')}</b></span></td>
                      <td>{[...l.top].filter((t) => t.categoria !== 'outros').slice(0, 3).map((t) => <span key={t.categoria} className="intel-tag">{cats.find((c) => c.codigo === t.categoria)?.nome ?? t.categoria} <b>{t.n}</b></span>)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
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
