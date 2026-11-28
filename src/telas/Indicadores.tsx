// Indicadores (Tiago, 28/11/2026): os números da empresa num lugar só, no formato de painel executivo (destaques em
// frase, indicadores com tendência, barras contra a meta, semáforo). Abas: Fechamentos (pronta); Equipe, Operação,
// Financeiro e Comercial entram na sequência. Dados em ../dados/indicadores.ts.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { type Fechamentos, type ImobFech, indFechamentos, podeVerDinheiro } from '../dados/indicadores';
import { Topo } from '../ui/Layout';
import { Carregando, Erro, FalhaAtualizar, useCarregar } from '../ui/comum';
import { dataBr } from '../util';
import AbaEquipe from './indicadores/Equipe';
import { AbaComercial, AbaFinanceiro, AbaOperacao } from './indicadores/Outras';
import './vistorias/vistorias.css';
import './inteligencia.css';

const brl = (v: number | null | undefined, casas = 0) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas }));
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const mesAtual = () => new Date().toISOString().slice(0, 7);
const menosMeses = (m: string, n: number) => { const d = new Date(`${m}-15T12:00:00`); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 7); };
const ROT_TIPO: Record<string, string> = { ENTRADA: 'Entrada', SAIDA: 'Saída', REVISTORIA: 'Revistoria', CONSTATACAO: 'Constatação', TELHADO: 'Telhado' };

function Mini({ v }: { v: number[] }) {
  if (v.length < 2) return <div className="intel-mini-vazio" />;
  const mn = Math.min(...v), mx = Math.max(...v);
  const pts = v.map((y, i) => `${((i * 120) / (v.length - 1)).toFixed(1)},${(30 - (26 * (y - mn)) / (mx - mn || 1)).toFixed(1)}`).join(' ');
  return <svg className="intel-spark" viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden><polyline fill="none" points={pts} /></svg>;
}
function Var({ agora, antes, bomSubir = true }: { agora: number | null; antes: number | null; bomSubir?: boolean }) {
  if (!agora || !antes) return <span className="intel-delta neutro">sem período anterior</span>;
  const p = Math.round((100 * (agora - antes)) / antes);
  if (p === 0) return <span className="intel-delta neutro">= período anterior</span>;
  return <span className={`intel-delta ${(p > 0) === bomSubir ? 'melhor' : 'pior'}`}>{p > 0 ? '▲' : '▼'} {Math.abs(p)}% vs. anterior</span>;
}

type Aba = 'operacao' | 'equipe' | 'fechamentos' | 'financeiro' | 'comercial';
const ABAS: [Aba, string][] = [['operacao', 'Operação'], ['equipe', 'Equipe'], ['fechamentos', 'Fechamentos'], ['financeiro', 'Financeiro'], ['comercial', 'Comercial']];

export default function Indicadores() {
  const [meses, setMeses] = useState(6);
  // Operação e Equipe: toda a equipe Renova. Fechamentos, Financeiro e Comercial: só Master, Financeiro e Administrativo.
  const dinheiro = useCarregar(() => podeVerDinheiro(), []);
  const [qs, setQs] = useSearchParams();
  const abas = ABAS.filter(([k]) => dinheiro.dados || k === 'operacao' || k === 'equipe');
  const pedida = qs.get('aba') as Aba | null;
  const aba: Aba = pedida && abas.some(([k]) => k === pedida) ? pedida : 'operacao';
  const setAba = (a: Aba) => setQs((q) => { const n = new URLSearchParams(q); n.set('aba', a); return n; }, { replace: true });
  const ate = mesAtual(), de = menosMeses(ate, meses - 1);
  const p = useCarregar(() => (aba === 'fechamentos' ? indFechamentos(de, ate) : Promise.resolve(null)), [de, ate, aba]);
  const d = p.dados;
  return (
    <div className="intel">
      <Topo titulo="Indicadores" sub="Os números da empresa num lugar só. Operação, Equipe, Fechamentos, Financeiro e Comercial." />
      <div className="intel-barra">
        <div className="vt-seg" role="tablist" aria-label="Área">
          {abas.map(([k, t]) => <button key={k} role="tab" aria-selected={aba === k} aria-pressed={aba === k} onClick={() => setAba(k)}>{t}</button>)}
        </div>
        {aba !== 'financeiro' && <div className="vt-seg" role="group" aria-label="Período">
          {[3, 6, 12].map((n) => <button key={n} aria-pressed={meses === n} onClick={() => setMeses(n)}>{n} meses</button>)}
        </div>}
        {aba !== 'financeiro' ? <span className="suave pequeno">{rotMes(de)} a {rotMes(ate)} · o mês atual ainda está aberto</span> : <span className="suave pequeno">posição de hoje</span>}
      </div>
      {aba === 'equipe' ? <AbaEquipe de={`${de}-01`} ate={new Date().toISOString().slice(0, 10)} />
        : aba === 'operacao' ? <AbaOperacao de={`${de}-01`} ate={new Date().toISOString().slice(0, 10)} />
        : aba === 'financeiro' ? <AbaFinanceiro />
        : aba === 'comercial' ? <AbaComercial de={de} ate={ate} /> : (
        <>
          <FalhaAtualizar erro={p.erro} dados={d} tentar={p.recarregar} />
          {p.erro && !d ? <Erro erro={p.erro} tentar={p.recarregar} /> : !d ? <Carregando texto="Somando os fechamentos…" /> : <AbaFechamentos d={d} />}
        </>
      )}
    </div>
  );
}

/** Por que o ticket desta imobiliária está baixo: o motivo mais provável, pelos números dela. */
function motivo(i: ImobFech, d: Fechamentos): string {
  const m: string[] = [];
  if (i.com_m2 >= 5 && i.pequenos / i.com_m2 >= 0.5) m.push(`${Math.round((100 * i.pequenos) / i.com_m2)}% dos imóveis até 50 m²`);
  if (i.n && i.sem_m2 / i.n >= 0.25) m.push(`${Math.round((100 * i.sem_m2) / i.n)}% sem m² cadastrado (cobrado pela menor faixa?)`);
  if (!m.length) m.push(i.m2_medio && i.m2_medio > 70 ? 'tabela de preços abaixo da média para o tamanho dos imóveis' : 'tabela de preços baixa');
  void d;
  return m.join(' · ');
}

function AbaFechamentos({ d }: { d: Fechamentos }) {
  const r = d.resumo, piso = d.piso;
  const fechados = d.serie.filter((s) => s.n > 0);
  const baixos = d.imobs.filter((i) => i.n >= 3 && i.ticket != null && i.ticket < piso).map((i) => ({ ...i, falta: (piso - (i.ticket as number)) * i.n }))
    .sort((a, b) => b.falta - a.falta);
  const ranking = d.imobs.filter((i) => i.n >= 3 && i.ticket != null).slice(0, 18);
  const maxT = Math.max(piso * 1.3, ...ranking.map((i) => i.ticket as number));
  const pior = [...d.faixas].filter((f) => f.n >= 20).sort((a, b) => a.ticket - b.ticket)[0];
  const nMeses = Math.max(1, fechados.length);
  const destaques = [
    r.ticket == null ? 'Sem vistorias com valor no período.' : r.ticket >= piso
      ? `O ticket médio de entrada e saída está em ${brl(r.ticket, 2)} — acima do piso de ${brl(piso)}, mas ${r.abaixo} de ${r.imobs} imobiliárias estão abaixo dele.`
      : `O ticket médio de entrada e saída está em ${brl(r.ticket, 2)} — abaixo do piso de ${brl(piso)}.`,
    baixos.length ? `Levar as ${baixos.length} imobiliárias abaixo do piso até ${brl(piso)} traria cerca de ${brl(r.falta / nMeses)} a mais por mês. As 3 maiores: ${baixos.slice(0, 3).map((i) => i.nome).join(', ')}.`
      : 'Nenhuma imobiliária com volume está abaixo do piso no período.',
    pior ? `Onde o ticket mais pesa para baixo: imóveis "${pior.faixa}" (${brl(pior.ticket)} em ${pior.n} entradas e saídas).` : 'Ainda sem base para apontar a faixa de metragem que mais pesa.',
  ];
  return (
    <div className="pilha intel-corpo">
      <div className="intel-destaques">{destaques.map((t, i) => <div key={i}><b>Destaque {i + 1}</b>{t}</div>)}</div>

      <div className="intel-kpis">
        <div className="card intel-kpi"><div className="intel-kpi-r">Faturado</div><div className="intel-kpi-n">{brl(r.receita)}</div>
          <div className="pequeno"><Var agora={r.receita} antes={r.receita_ant} /></div><Mini v={fechados.map((s) => s.receita)} /></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Entradas e saídas</div><div className="intel-kpi-n">{r.vistorias.toLocaleString('pt-BR')}</div>
          <div className="pequeno"><Var agora={r.vistorias} antes={r.vistorias_ant} /></div><Mini v={fechados.map((s) => s.n)} /></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Ticket médio (base)</div>
          <div className="intel-kpi-n">{brl(r.ticket, 2)}</div>
          <div className="pequeno"><span className={`intel-farol ${r.ticket != null && r.ticket >= piso ? 'verde' : 'vermelho'}`} />piso {brl(piso)} · <Var agora={r.ticket} antes={r.ticket_ant} /></div>
          <Mini v={fechados.map((s) => s.ticket ?? 0)} /></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Abaixo do piso</div><div className="intel-kpi-n">{r.abaixo}<small> de {r.imobs}</small></div>
          <div className="suave pequeno">imobiliárias com ticket abaixo de {brl(piso)}</div><div className="intel-mini-vazio" /></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Deixa de entrar</div><div className="intel-kpi-n">{brl(r.falta / nMeses)}</div>
          <div className="suave pequeno">por mês, pela distância até o piso</div><div className="intel-mini-vazio" /></div>
      </div>

      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>Ticket médio por imobiliária</h2><span className="suave pequeno">só entrada e saída (a base) · as de maior faturamento · linha tracejada = piso de {brl(piso)} · vermelho = abaixo</span></div>
          <div className="ind-ticket">
            {ranking.map((i) => {
              const t = i.ticket as number;
              return (
                <div key={i.id ?? i.nome} className="ind-ticket-l" title={`${i.nome}: ${brl(t, 2)} em ${i.n} vistorias · faturado ${brl(i.receita)}`}>
                  <span className="ind-ticket-n">{i.nome}</span>
                  <span className="ind-ticket-b"><span className={t < piso ? 'baixo' : 'ok'} style={{ width: `${(100 * t) / maxT}%` }} /><i style={{ left: `${(100 * piso) / maxT}%` }} /></span>
                  <span className="ind-ticket-v"><b>{brl(t)}</b> <span className="suave pequeno">{i.n}</span></span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Ticket médio mês a mês</h2><span className="suave pequeno">contra o piso de {brl(piso)}</span></div>
          <TicketMes d={d} />
          <div className="intel-h" style={{ marginTop: 6 }}><h2>Por que o ticket está baixo</h2><span className="suave pequeno">ticket da base (entrada e saída) por tipo e por metragem</span></div>
          <div className="ind-porque">
            <BarrasPiso piso={piso} linhas={d.tipos.map((t) => ({ nome: ROT_TIPO[t.tipo] ?? t.tipo, v: t.ticket, n: t.n }))} />
            <BarrasPiso piso={piso} linhas={d.faixas.map((f) => ({ nome: f.faixa, v: f.ticket, n: f.n }))} />
          </div>
        </section>
      </div>

      <section className="card pilha">
        <div className="intel-h"><h2>De onde vem o faturamento</h2><span className="suave pequeno">entrada e saída são a base · móveis e planejados são adicionais · revistoria é complemento · constatação é serviço extra</span></div>
        <div className="ind-comp">
          {d.composicao.filter((c) => c.valor > 0).map((c) => {
            const tot = d.composicao.reduce((a, x) => a + x.valor, 0) || 1, pc = Math.round((100 * c.valor) / tot);
            return (
              <div key={c.nome} className="ind-comp-l" title={`${c.nome}: ${brl(c.valor)} em ${c.n} lançamentos`}>
                <span className="ind-ticket-n">{c.nome}</span>
                <span className="ind-ticket-b"><span className="ok" style={{ width: `${pc}%` }} /></span>
                <span className="ind-ticket-v"><b>{brl(c.valor)}</b> <span className="suave pequeno">{pc}% · {c.n}</span></span>
                {/* constatação (Tiago, 28/11/2026): cobra R$ 100 e paga R$ 50 ao vistoriador — metade fica para a Renova */}
                {c.nome.startsWith('Constatação') && <span className="ind-comp-nota suave pequeno">metade é repassada ao vistoriador: ficam {brl(c.valor / 2)} para a Renova</span>}
              </div>
            );
          })}
        </div>
      </section>

      <section className="card pilha">
        <div className="intel-h"><h2>Quem precisa de reajuste</h2><span className="suave pequeno">imobiliárias abaixo do piso, da que mais pesa para a que menos · reajuste = quanto o ticket precisa subir para chegar em {brl(piso)}</span></div>
        {!baixos.length ? <div className="suave">Nenhuma imobiliária com volume está abaixo do piso.</div> : (
          <div className="card-tabela">
            <table className="tabela intel-top">
              <thead><tr><th>Imobiliária</th><th>Vistorias</th><th>Ticket médio</th><th>Reajuste necessário</th><th>Impacto por mês</th><th>Motivo provável</th></tr></thead>
              <tbody>
                {baixos.map((i) => {
                  const t = i.ticket as number, reaj = Math.round((100 * (piso - t)) / t);
                  return (
                    <tr key={i.id ?? i.nome}>
                      <td><span className={`intel-farol ${reaj >= 15 ? 'vermelho' : 'amarelo'}`} /><b>{i.nome}</b></td>
                      <td>{i.n}</td>
                      <td><b>{brl(t, 2)}</b>{i.ticket_ant != null && Math.abs(t - i.ticket_ant) >= 1 && <span className={`intel-mini ${t > i.ticket_ant ? 'melhor' : 'pior'}`}>{t > i.ticket_ant ? '▲' : '▼'}{brl(Math.abs(t - i.ticket_ant))}</span>}</td>
                      <td><b>+{reaj}%</b></td>
                      <td>{brl(i.falta / nMeses)}</td>
                      <td className="suave pequeno">{motivo(i, d)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card pilha">
        <div className="intel-h"><h2>Cadastro × o que a equipe viu</h2><span className="suave pequeno">o que pode estar sendo cobrado a menos</span></div>
        <div className="intel-kpis ind-div">
          <div className="intel-kpi"><div className="intel-kpi-r">Sem m² cadastrado</div><div className="intel-kpi-n">{r.sem_m2}</div><div className="suave pequeno">entradas e saídas sem metragem: a faixa de preço fica no escuro</div></div>
          <div className="intel-kpi"><div className="intel-kpi-r">Sem valor lançado</div><div className="intel-kpi-n">{r.sem_valor}</div><div className="suave pequeno">vistorias feitas ainda sem valor no fechamento</div></div>
          <div className="intel-kpi"><div className="intel-kpi-r">Visitas frustradas</div><div className="intel-kpi-n">{r.frustradas}</div><div className="suave pequeno">no período</div></div>
          <div className="intel-kpi"><div className="intel-kpi-r">Mobília não declarada</div><div className="intel-kpi-n">{d.mobilia.length}</div><div className="suave pequeno">agendado "sem mobília", mas o app registrou móveis</div></div>
        </div>
        {d.mobilia.length > 0 && (
          <div className="card-tabela">
            <table className="tabela">
              <thead><tr><th>Vistoria</th><th>Dia</th><th>Imobiliária</th><th>Endereço</th><th>O que a equipe registrou</th></tr></thead>
              <tbody>{d.mobilia.map((m) => (
                <tr key={m.vistoria_id}><td><Link to={`/vistorias/${m.vistoria_id}`} className="forte">{m.codigo ?? 'Abrir'}</Link></td><td>{dataBr(m.dia)}</td><td>{m.imob}</td><td>{m.endereco}</td><td>{m.itens} itens: {m.exemplos}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="suave pequeno">A comparação de metragem cadastrada × medida ainda não é possível: o app não registra a metragem vista no local. A de mobília usa as vistorias feitas pelo app e cresce com elas.</div>
      </section>
    </div>
  );
}

function BarrasPiso({ linhas, piso }: { linhas: { nome: string; v: number; n: number }[]; piso: number }) {
  const max = Math.max(piso * 1.3, ...linhas.map((l) => l.v));
  return (
    <div className="ind-ticket">
      {linhas.map((l) => (
        <div key={l.nome} className="ind-ticket-l curto" title={`${l.nome}: ${brl(l.v, 2)} em ${l.n} vistorias`}>
          <span className="ind-ticket-n">{l.nome}</span>
          <span className="ind-ticket-b"><span className={l.v < piso ? 'baixo' : 'ok'} style={{ width: `${(100 * l.v) / max}%` }} /><i style={{ left: `${(100 * piso) / max}%` }} /></span>
          <span className="ind-ticket-v"><b>{brl(l.v)}</b> <span className="suave pequeno">{l.n}</span></span>
        </div>
      ))}
    </div>
  );
}

function TicketMes({ d }: { d: Fechamentos }) {
  const s = d.serie.filter((x) => x.ticket != null && x.n > 0), piso = d.piso;
  if (s.length < 2) return <div className="suave">A evolução aparece a partir do segundo mês com valores.</div>;
  const W = 600, H = 190, pl = 44, pr = 14, pt = 16, pb = 26;
  const vs = s.map((x) => x.ticket as number), mn = Math.min(piso, ...vs) - 8, mx = Math.max(piso, ...vs) + 8;
  const x = (i: number) => pl + (i * (W - pl - pr)) / (s.length - 1), y = (v: number) => pt + (H - pt - pb) * (1 - (v - mn) / (mx - mn));
  return (
    <div className="intel-graf">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ticket médio por mês" style={{ minWidth: 380 }}>
        <line x1={pl} x2={W - pr} y1={y(piso)} y2={y(piso)} className="ind-piso" /><text x={pl - 6} y={y(piso) + 4} className="eixo" textAnchor="end">{brl(piso)}</text>
        <polyline fill="none" className="ind-linha" points={s.map((p0, i) => `${x(i).toFixed(1)},${y(p0.ticket as number).toFixed(1)}`).join(' ')} />
        {s.map((p0, i) => (
          <g key={p0.mes}><title>{`${rotMes(p0.mes)}: ${brl(p0.ticket, 2)} em ${p0.n} vistorias · faturado ${brl(p0.receita)}`}</title>
            <circle cx={x(i)} cy={y(p0.ticket as number)} r={4} className={(p0.ticket as number) < piso ? 'ind-p baixo' : 'ind-p'} />
            <text x={x(i)} y={y(p0.ticket as number) - 8} className="rotulo" textAnchor="middle">{Math.round(p0.ticket as number)}</text>
            <text x={x(i)} y={H - 8} className="eixo" textAnchor="middle">{rotMes(p0.mes)}</text></g>
        ))}
      </svg>
    </div>
  );
}
