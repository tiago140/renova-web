// Indicadores › Equipe (Tiago, 28/11/2026): "quem performa mais, quem erra menos (a própria NOVA vê quem tem que
// corrigir muito)". Mesmos números do ranking da Operação (rv_ranking_vistoriadores), no formato de painel executivo:
// destaques, indicadores, ranking com semáforo, mapa de calor das notas e quem é mais corrigido. Tocar numa pessoa
// abre onde ela mais erra e as últimas vistorias.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { operacao, type OpRankVist } from '../../dados/operacao';
import { Carregando, Erro, FalhaAtualizar, Modal, useCarregar } from '../../ui/comum';
import { dataBr } from '../../util';

const n1 = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(1).replace('.', ','));
const n0 = (v: number | null | undefined, suf = '') => (v == null ? '—' : `${Math.round(v)}${suf}`);

function Mini({ v }: { v: number[] }) {
  if (v.length < 2) return <span className="suave pequeno">—</span>;
  const mn = Math.min(...v), mx = Math.max(...v);
  const pts = v.map((y, i) => `${((i * 120) / (v.length - 1)).toFixed(1)},${(30 - (26 * (y - mn)) / (mx - mn || 1)).toFixed(1)}`).join(' ');
  return <svg className="intel-spark" style={{ width: 90, height: 26, margin: 0 }} viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden><polyline fill="none" points={pts} /></svg>;
}

export default function AbaEquipe({ de, ate }: { de: string; ate: string }) {
  const p = useCarregar(() => operacao.ranking(de, ate, {}), [de, ate]);
  const [aberto, setAberto] = useState<OpRankVist | null>(null);
  const d = p.dados;
  if (p.erro && !d) return <Erro erro={p.erro} tentar={p.recarregar} />;
  if (!d) return <Carregando texto="Somando o desempenho da equipe…" />;
  const todos = d.vistoriadores.filter((v) => v.vistorias > 0);
  const firmes = todos.filter((v) => !v.poucos_dados);
  const base = firmes.length ? firmes : todos;
  const tot = todos.reduce((a, v) => a + v.vistorias, 0);
  const pond = (f: (v: OpRankVist) => number | null) => { let s = 0, w = 0; for (const v of todos) { const x = f(v); if (x != null) { s += x * v.vistorias; w += v.vistorias; } } return w ? s / w : null; };
  const corrMedia = pond((v) => v.qualidade.correcoes_por_vistoria), scoreMedio = pond((v) => v.score), pontMedia = pond((v) => v.tempo.pct_pontual);
  const porScore = [...todos].sort((a, b) => Number(a.poucos_dados) - Number(b.poucos_dados) || (b.score ?? -1) - (a.score ?? -1));
  const melhor = [...base].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0];
  const maisCorr = [...base].filter((v) => v.qualidade.correcoes_por_vistoria != null).sort((a, b) => (b.qualidade.correcoes_por_vistoria ?? 0) - (a.qualidade.correcoes_por_vistoria ?? 0))[0];
  const menosCorr = [...base].filter((v) => v.qualidade.correcoes_por_vistoria != null).sort((a, b) => (a.qualidade.correcoes_por_vistoria ?? 0) - (b.qualidade.correcoes_por_vistoria ?? 0))[0];
  const menosPont = [...base].filter((v) => v.tempo.pct_pontual != null).sort((a, b) => (a.tempo.pct_pontual ?? 0) - (b.tempo.pct_pontual ?? 0))[0];
  const corr = [...todos].filter((v) => v.qualidade.correcoes_por_vistoria != null).sort((a, b) => (b.qualidade.correcoes_por_vistoria ?? 0) - (a.qualidade.correcoes_por_vistoria ?? 0));
  const maxCorr = Math.max(1, ...corr.map((v) => v.qualidade.correcoes_por_vistoria ?? 0));
  const farol = (v: OpRankVist) => (v.poucos_dados || v.score == null ? 'cinza' : scoreMedio == null ? 'amarelo' : v.score >= scoreMedio + 5 ? 'verde' : v.score <= scoreMedio - 8 ? 'vermelho' : 'amarelo');
  const fundo = (x: number | null) => { if (x == null) return undefined; const t = Math.max(0, Math.min(1, x / 100)); return `rgb(${Math.round(238 - 214 * t)},${Math.round(242 - 195 * t)},${Math.round(247 - 167 * t)})`; };
  const destaques = [
    melhor ? `${melhor.nome} tem o melhor desempenho geral: nota ${n0(melhor.score)} em ${melhor.vistorias} vistorias.` : 'Sem vistorias no período.',
    maisCorr && menosCorr && maisCorr.email !== menosCorr.email
      ? `Quem a NOVA mais corrige: ${maisCorr.nome} (${n1(maisCorr.qualidade.correcoes_por_vistoria)} correções por vistoria). Quem erra menos: ${menosCorr.nome} (${n1(menosCorr.qualidade.correcoes_por_vistoria)}).`
      : 'Ainda sem base para comparar as correções entre os vistoriadores.',
    menosPont ? `Pontualidade: ${menosPont.nome} chega no horário em ${n0(menosPont.tempo.pct_pontual, '%')} das vistorias${pontMedia != null ? ` — a média da equipe é ${n0(pontMedia, '%')}` : ''}.` : 'Ainda sem dados de pontualidade no período.',
  ];
  return (
    <div className="pilha intel-corpo">
      <FalhaAtualizar erro={p.erro} dados={d} tentar={p.recarregar} />
      <div className="intel-destaques">{destaques.map((t, i) => <div key={i}><b>Destaque {i + 1}</b>{t}</div>)}</div>
      <div className="intel-kpis">
        <div className="card intel-kpi"><div className="intel-kpi-r">Vistoriadores ativos</div><div className="intel-kpi-n">{todos.length}</div><div className="suave pequeno">{todos.length - firmes.length ? `${todos.length - firmes.length} com poucos dados (menos de ${d.min_vistorias} vistorias)` : 'com vistorias no período'}</div></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Vistorias feitas</div><div className="intel-kpi-n">{tot}</div><div className="suave pequeno">{todos.length ? `${n1(tot / todos.length)} por pessoa` : ''}</div></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Nota média</div><div className="intel-kpi-n">{n0(scoreMedio)}</div><div className="suave pequeno">qualidade, pontualidade, velocidade e volume</div></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Correções por vistoria</div><div className="intel-kpi-n">{n1(corrMedia)}</div><div className="suave pequeno">o que a NOVA e a revisão precisaram mudar</div></div>
        <div className="card intel-kpi"><div className="intel-kpi-r">Pontualidade</div><div className="intel-kpi-n">{n0(pontMedia)}<small>%</small></div><div className="suave pequeno">começou no horário agendado</div></div>
      </div>

      <section className="card pilha">
        <div className="intel-h"><h2>Quem performa mais</h2><span className="suave pequeno">nota geral de 0 a 100 · semáforo contra a média da equipe · toque na pessoa para ver onde ela mais erra</span></div>
        <div className="card-tabela">
          <table className="tabela intel-top">
            <thead><tr><th>Vistoriador</th><th>Vistorias</th><th>Nota geral</th><th>Evolução</th><th>Correções / vistoria</th><th>Refazer</th><th>Liberada sem ajuste</th><th>Pontual</th><th>Duração média</th></tr></thead>
            <tbody>
              {porScore.map((v) => (
                <tr key={v.email} className="clicavel" onClick={() => setAberto(v)}>
                  <td><span className={`intel-farol ${farol(v)}`} /><b>{v.nome}</b>{v.poucos_dados && <span className="selo intel-poucos">poucos dados</span>}</td>
                  <td>{v.vistorias}</td>
                  <td><span className="intel-top-b"><span><span style={{ width: `${Math.max(0, Math.min(100, v.score ?? 0))}%` }} /></span><b>{n0(v.score)}</b></span></td>
                  <td><Mini v={v.semanas.map((s) => s.score).filter((x): x is number => x != null)} /></td>
                  <td>{n1(v.qualidade.correcoes_por_vistoria)}</td>
                  <td>{v.qualidade.refazer}</td>
                  <td>{n0(v.qualidade.pct_liberada_nova, '%')}</td>
                  <td>{n0(v.tempo.pct_pontual, '%')}</td>
                  <td>{v.tempo.duracao_media_min == null ? '—' : `${Math.floor(v.tempo.duracao_media_min / 60)}h${String(Math.round(v.tempo.duracao_media_min % 60)).padStart(2, '0')}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>Quem erra menos</h2><span className="suave pequeno">correções por vistoria, de quem mais é corrigido para quem menos · vermelho = acima da média da equipe</span></div>
          <div className="ind-ticket">
            {corr.map((v) => {
              const x = v.qualidade.correcoes_por_vistoria ?? 0;
              return (
                <div key={v.email} className="ind-ticket-l" title={`${v.nome}: ${v.qualidade.correcoes_escrita} de escrita e ${v.qualidade.correcoes_fato} de fato em ${v.vistorias} vistorias`}>
                  <span className="ind-ticket-n">{v.nome}</span>
                  <span className="ind-ticket-b"><span className={corrMedia != null && x > corrMedia * 1.15 ? 'baixo' : 'ok'} style={{ width: `${(100 * x) / maxCorr}%` }} />{corrMedia != null && <i style={{ left: `${(100 * corrMedia) / maxCorr}%` }} />}</span>
                  <span className="ind-ticket-v"><b>{n1(x)}</b> <span className="suave pequeno">{v.qualidade.correcoes_fato} de fato</span></span>
                </div>
              );
            })}
          </div>
          <div className="suave pequeno">Linha tracejada = média da equipe ({n1(corrMedia)}). "De fato" = a descrição estava errada (não só a escrita).</div>
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Mapa de calor das notas</h2><span className="suave pequeno">cada nota de 0 a 100 · quanto mais escuro, melhor</span></div>
          <div className="intel-calor-rolo">
            <table className="intel-calor" style={{ minWidth: 420 }}>
              <thead><tr><th className="l">Vistoriador</th><th>Qualidade</th><th>Pontualidade</th><th>Velocidade</th><th>Volume</th></tr></thead>
              <tbody>
                {porScore.map((v) => (
                  <tr key={v.email} onClick={() => setAberto(v)}>
                    <td className="l"><b>{v.nome}</b></td>
                    {(['qualidade', 'pontualidade', 'velocidade', 'volume'] as const).map((k) => {
                      const x = v.notas[k];
                      return v.poucos_dados || x == null ? <td key={k} className="v poucos">{n0(x)}</td>
                        : <td key={k} className="v" style={{ background: fundo(x), color: x > 52 ? '#fff' : undefined }}>{n0(x)}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      {aberto && <Detalhe v={aberto} de={de} ate={ate} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

function Detalhe({ v, de, ate, aoFechar }: { v: OpRankVist; de: string; ate: string; aoFechar: () => void }) {
  const p = useCarregar(() => operacao.rankingDetalhe(v.email, de, ate), [v.email, de, ate]);
  const d = p.dados;
  return (
    <Modal titulo={v.nome} aoFechar={aoFechar} largura={820}>
      {p.erro ? <Erro erro={p.erro} tentar={p.recarregar} /> : !d ? <Carregando /> : (
        <div className="pilha">
          <div className="suave pequeno">{v.vistorias} vistorias no período · nota {n0(v.score)} · {n1(v.qualidade.correcoes_por_vistoria)} correções por vistoria · {v.qualidade.refazer} para refazer · {v.tempo.atrasos} atrasos</div>
          <div><b>Onde mais erra</b>
            {!d.piores.length ? <div className="suave pequeno">Nenhum item com correção no período.</div> : (
              <div className="linha" style={{ marginTop: 6 }}>{d.piores.slice(0, 10).map((x, i) => <span key={i} className="intel-tag grande">{x.ambiente} · {x.item} <b>{x.total}</b></span>)}</div>
            )}
          </div>
          <div><b>Últimas vistorias</b>
            <div className="card-tabela" style={{ marginTop: 6 }}>
              <table className="tabela">
                <thead><tr><th>Vistoria</th><th>Dia</th><th>Tipo</th><th>Correções</th><th>Refazer</th><th>Duração</th></tr></thead>
                <tbody>{d.recentes.slice(0, 15).map((r) => (
                  <tr key={r.vistoria_id}><td><Link to={`/vistorias/${r.vistoria_id}`} className="forte">{r.codigo_rv ?? 'Abrir'}</Link></td><td>{dataBr(r.dia)}</td><td>{r.tipo}</td><td>{r.correcoes}</td><td>{r.refazer}</td><td>{r.duracao_min == null ? '—' : `${Math.round(r.duracao_min)} min`}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
