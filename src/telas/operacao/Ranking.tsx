// Aba "Ranking": qualidade dos vistoriadores (score 0–100) e ranking das imobiliárias.
// Métricas e pesos: painel/OPERACAO.md › "Ranking de qualidade".
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { operacao, type OpRankDetalhe, type OpRankImob, type OpRankVist, type OpRanking } from '../../dados/operacao';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useCarregar } from '../../ui/comum';
import { rotuloTipo } from '../../util';
import { BotaoCsv, Dica, Medalha, Sparkline, useOrdenar } from './comum';
import { corDe, csvDe, diaMes, distancia, duracao } from './util';

const fmt = (v: number | null | undefined, casas = 0, suf = '') => (v == null ? '—' : `${Number(v).toFixed(casas).replace('.', ',')}${suf}`);

export const EXPLICA = {
  score: 'Nota geral de 0 a 100: Qualidade 50%, Pontualidade 20%, Velocidade 15%, Volume 15% (pesos em rv_ajustes). Cada métrica é comparada com a mediana da equipe no período: 50 = igual à mediana, mais que 50 = melhor que a maioria. Só entra quem tem 3 ou mais vistorias no período.',
  qualidade: 'Quanto menos a Nova e a equipe precisaram mexer: achados da Nova por vistoria (alta pesa 3, média 2, baixa 1), correções de texto, itens devolvidos para refazer, avisos do copiloto ignorados no app, contestações procedentes, % liberadas pela Nova de primeira e % de itens sem foto.',
  pontualidade: '% das vistorias começadas até 15 min depois do horário agendado (manhã/tarde: dentro do período) e % concluídas fora do endereço (quanto menos, melhor).',
  velocidade: 'Minutos em campo por ambiente e por 10 m², e o tempo entre concluir e as fotos chegarem. Menos tempo é melhor, mas a Qualidade pesa mais para não premiar pressa.',
  volume: 'Vistorias concluídas no período, comparadas com a mediana da equipe.',
  achados: 'Achados da Nova (revisão automática) e das regras por vistoria, ponderados: alta = 3, média = 2, baixa = 1.',
  correcoes: 'Correções de texto feitas pela Nova e aceitas, por vistoria (escrita + fatos).',
  refazer: 'Itens ou ambientes devolvidos ao vistoriador para refazer.',
  copiloto: 'Pendências do copiloto (certeza alta ou média) que o vistoriador ignorou no app.',
  nova: '% das vistorias liberadas pela Nova de primeira, sem correção manual e sem refazer.',
  pontual: '% das vistorias começadas no horário (até 15 min de tolerância).',
  fora: '% das vistorias concluídas a mais de 300 m do imóvel.',
  duracao: 'Tempo médio do início ao fim da vistoria no app.',
  semFoto: '% dos itens da vistoria sem nenhuma foto.',
};

export default function Ranking({ de, ate, regiao, tique }: { de: string; ate: string; regiao: string; tique: number }) {
  const [tipo, setTipo] = useState('');
  const [imob, setImob] = useState('');
  const [aberto, setAberto] = useState<OpRankVist | null>(null);
  const imobs = useCarregar(() => operacao.imobiliarias().catch(() => []), []);
  const rk = useCarregar(() => operacao.ranking(de, ate, { tipo: tipo || null, regiao: regiao || null, imobId: imob || null }), [de, ate, regiao, tipo, imob, tique], [de, ate, regiao, tipo, imob]);
  const ri = useCarregar(() => operacao.rankingImobiliarias(de, ate, regiao || null), [de, ate, regiao, tique], [de, ate, regiao]);

  return (
    <>
      <section className="card">
        <div className="linha-entre" style={{ marginBottom: 10 }}>
          <div>
            <h2>Ranking de qualidade <Dica texto={EXPLICA.score} /></h2>
            <div className="suave pequeno">Clique num vistoriador para ver a evolução, onde mais erra e as últimas vistorias.</div>
          </div>
          <div className="filtros" style={{ margin: 0 }}>
            <select className="entrada" style={{ width: 'auto' }} value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de vistoria">
              <option value="">Todos os tipos</option>
              {['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'].map((t) => <option key={t} value={t}>{rotuloTipo(t)}</option>)}
            </select>
            <select className="entrada" style={{ width: 'auto', maxWidth: 220 }} value={imob} onChange={(e) => setImob(e.target.value)} aria-label="Imobiliária">
              <option value="">Todas as imobiliárias</option>
              {(imobs.dados ?? []).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
            {rk.dados && <BotaoCsv nome={`ranking-vistoriadores_${de}_a_${ate}.csv`} gerar={() => csvRanking(rk.dados!)} />}
          </div>
        </div>
        <FalhaAtualizar erro={rk.erro} dados={rk.dados} tentar={rk.recarregar} />
        {rk.erro && !rk.dados ? <Erro erro={rk.erro} tentar={rk.recarregar} /> : !rk.dados ? <Carregando /> : <TabelaRanking r={rk.dados} abrir={setAberto} />}
      </section>

      <section className="card op-sec">
        <FalhaAtualizar erro={ri.erro} dados={ri.dados} tentar={ri.recarregar} />
        {ri.erro && !ri.dados ? <Erro erro={ri.erro} tentar={ri.recarregar} /> : !ri.dados ? <Carregando /> : <RankingImobs lista={ri.dados} de={de} ate={ate} />}
      </section>

      {aberto && <Detalhe v={aberto} de={de} ate={ate} cor={corDe(rk.dados?.vistoriadores.indexOf(aberto) ?? 0)} fechar={() => setAberto(null)} />}
    </>
  );
}

function csvRanking(r: OpRanking) {
  return csvDe(r.vistoriadores, [
    ['Vistoriador', (v) => v.nome], ['Score', (v) => v.score ?? 'poucos dados'], ['Qualidade', (v) => v.notas.qualidade], ['Pontualidade', (v) => v.notas.pontualidade],
    ['Velocidade', (v) => v.notas.velocidade], ['Volume', (v) => v.notas.volume], ['Vistorias', (v) => v.vistorias],
    ['Achados alta', (v) => v.qualidade.achados_alta], ['Achados média', (v) => v.qualidade.achados_media], ['Achados baixa', (v) => v.qualidade.achados_baixa],
    ['Achados por vistoria (ponderado)', (v) => v.qualidade.achados_por_vistoria], ['Correções de escrita', (v) => v.qualidade.correcoes_escrita],
    ['Correções de fato', (v) => v.qualidade.correcoes_fato], ['Refazer', (v) => v.qualidade.refazer], ['Copiloto ignorado', (v) => v.qualidade.copiloto_ignorados],
    ['Contestações procedentes', (v) => v.qualidade.contestacoes_procedentes], ['% liberada pela Nova de primeira', (v) => v.qualidade.pct_liberada_nova],
    ['Fotos por item', (v) => v.qualidade.fotos_por_item], ['% itens sem foto', (v) => v.qualidade.pct_itens_sem_foto],
    ['Duração média (min)', (v) => v.tempo.duracao_media_min], ['Min por 10 m²', (v) => v.tempo.min_por_10m2], ['Min por ambiente', (v) => v.tempo.min_por_ambiente],
    ['Min por item', (v) => v.tempo.min_por_item], ['% pontual', (v) => v.tempo.pct_pontual], ['Atrasos', (v) => v.tempo.atrasos],
    ['Atraso médio (min)', (v) => v.tempo.atraso_medio_min], ['Conclusão → envio (min)', (v) => v.tempo.conclusao_envio_min], ['% fora do endereço', (v) => v.tempo.pct_fora],
    ['Frustradas', (v) => v.volume.frustradas],
  ]);
}

function Nota({ v }: { v: number | null }) {
  if (v == null) return <span className="suave">—</span>;
  return <span className={`op-nota ${v >= 60 ? 'op-nota-boa' : v >= 40 ? 'op-nota-media' : 'op-nota-ruim'}`}>{Math.round(v)}</span>;
}

function TabelaRanking({ r, abrir }: { r: OpRanking; abrir: (v: OpRankVist) => void }) {
  const { ordenadas, cab } = useOrdenar(r.vistoriadores, { chave: 'score', desc: true }, {
    score: (v) => v.score ?? -1, nome: (v) => v.nome, q: (v) => v.notas.qualidade, p: (v) => v.notas.pontualidade, vel: (v) => v.notas.velocidade,
    vol: (v) => v.notas.volume, n: (v) => v.vistorias, ach: (v) => v.qualidade.achados_por_vistoria, cor: (v) => v.qualidade.correcoes_por_vistoria,
    ref: (v) => v.qualidade.refazer, nova: (v) => v.qualidade.pct_liberada_nova, pont: (v) => v.tempo.pct_pontual, dur: (v) => v.tempo.duracao_media_min,
    fora: (v) => v.tempo.pct_fora,
  });
  const posicao = new Map(r.vistoriadores.filter((v) => v.score != null).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).map((v, i) => [v.email, i + 1]));
  if (!r.vistoriadores.length) return <Vazio texto="Nenhuma vistoria concluída no app neste período." icone="pessoas" />;
  return (
    <>
      <div className="card-tabela" style={{ padding: 0 }}>
        <table className="tabela op-rank op-rank-q">
          <thead>
            <tr>
              <th>#</th>
              {cab('nome', 'Vistoriador')}
              {cab('score', <Dica texto={EXPLICA.score}>Score</Dica>)}
              <th className="so-desk">Semanas</th>
              {cab('q', <Dica texto={EXPLICA.qualidade}>Qualid.</Dica>)}
              {cab('p', <Dica texto={EXPLICA.pontualidade}>Pont.</Dica>, { className: 'so-desk' })}
              {cab('vel', <Dica texto={EXPLICA.velocidade}>Veloc.</Dica>, { className: 'so-desk' })}
              {cab('vol', <Dica texto={EXPLICA.volume}>Vol.</Dica>, { className: 'so-desk' })}
              {cab('n', 'Vist.')}
              {cab('ach', <Dica texto={EXPLICA.achados}>Achados</Dica>, { className: 'so-desk' })}
              {cab('cor', <Dica texto={EXPLICA.correcoes}>Correções</Dica>, { className: 'so-desk' })}
              {cab('ref', <Dica texto={EXPLICA.refazer}>Refazer</Dica>, { className: 'so-desk' })}
              {cab('nova', <Dica texto={EXPLICA.nova}>Nova 1ª</Dica>, { className: 'so-desk' })}
              {cab('pont', <Dica texto={EXPLICA.pontual}>Pontual</Dica>, { className: 'so-desk' })}
              {cab('dur', <Dica texto={EXPLICA.duracao}>Duração</Dica>, { className: 'so-desk' })}
              {cab('fora', <Dica texto={EXPLICA.fora}>Fora</Dica>, { className: 'so-desk' })}
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((v) => (
              <tr key={v.email} className="clicavel" onClick={() => abrir(v)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && abrir(v)}>
                <td>{v.score != null ? <Medalha pos={posicao.get(v.email) ?? 99} /> : <span className="suave">—</span>}</td>
                <td><b>{v.nome}</b>{v.poucos_dados && <div className="mini suave">poucos dados (menos de {r.min_vistorias})</div>}</td>
                <td>{v.score != null ? <span className="op-score">{v.score}</span> : <span className="mini suave">poucos dados</span>}</td>
                <td className="so-desk"><Sparkline valores={v.semanas.map((s) => s.score)} /></td>
                <td><Nota v={v.notas.qualidade} /></td>
                <td className="so-desk"><Nota v={v.notas.pontualidade} /></td>
                <td className="so-desk"><Nota v={v.notas.velocidade} /></td>
                <td className="so-desk"><Nota v={v.notas.volume} /></td>
                <td>{v.vistorias}</td>
                <td className="so-desk">{fmt(v.qualidade.achados_por_vistoria, 1)}<small className="suave"> ({v.qualidade.achados_alta}A·{v.qualidade.achados_media}M)</small></td>
                <td className="so-desk">{fmt(v.qualidade.correcoes_por_vistoria, 1)}</td>
                <td className="so-desk">{v.qualidade.refazer}</td>
                <td className="so-desk">{fmt(v.qualidade.pct_liberada_nova, 0, '%')}</td>
                <td className="so-desk">{fmt(v.tempo.pct_pontual, 0, '%')}</td>
                <td className="so-desk">{duracao(v.tempo.duracao_media_min)}</td>
                <td className="so-desk">{v.tempo.pct_fora ? <span className={`selo ${v.tempo.pct_fora >= 10 ? 'selo-vermelho' : 'selo-aviso'}`}>{v.tempo.pct_fora}%</span> : <span className="suave">0%</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mini suave" style={{ marginTop: 8 }}>
        Pesos: Qualidade {r.pesos.qualidade}% · Pontualidade {r.pesos.pontualidade}% · Velocidade {r.pesos.velocidade}% · Volume {r.pesos.volume}%. Notas de 0 a 100 comparadas com a mediana da equipe (50 = mediana). Passe o mouse nos títulos para ver o que cada número quer dizer.
      </div>
    </>
  );
}

function Detalhe({ v, de, ate, cor, fechar }: { v: OpRankVist; de: string; ate: string; cor: string; fechar: () => void }) {
  const d = useCarregar(() => operacao.rankingDetalhe(v.email, de, ate), [v.email, de, ate]);
  return (
    <Modal titulo={v.nome} aoFechar={fechar} largura={920}>
      <div className="op-kpis" style={{ marginBottom: 12 }}>
        <div className="op-kpi"><b>{v.score ?? '—'}</b><span>score {v.poucos_dados ? '(poucos dados)' : ''}</span></div>
        <div className="op-kpi"><b>{v.notas.qualidade ?? '—'}</b><span>qualidade</span></div>
        <div className="op-kpi"><b>{v.notas.pontualidade ?? '—'}</b><span>pontualidade</span></div>
        <div className="op-kpi"><b>{v.notas.velocidade ?? '—'}</b><span>velocidade</span></div>
        <div className="op-kpi"><b>{v.vistorias}</b><span>vistorias</span></div>
      </div>
      {d.erro && !d.dados ? <Erro erro={d.erro} tentar={d.recarregar} /> : !d.dados ? <Carregando /> : <CorpoDetalhe d={d.dados} v={v} cor={cor} />}
    </Modal>
  );
}

function CorpoDetalhe({ d, v, cor }: { d: OpRankDetalhe; v: OpRankVist; cor: string }) {
  const sem = d.semanas;
  const serie = (f: (m: NonNullable<OpRankDetalhe['semanas'][number]['metricas']>) => number | null | undefined) => sem.map((s) => (s.metricas ? f(s.metricas) ?? null : null));
  const maxAmb = Math.max(1, ...d.piores_ambientes.map((a) => a.total));
  return (
    <div className="pilha">
      <div>
        <h3 style={{ marginBottom: 6 }}>Semana a semana</h3>
        <div className="op-series">
          {([['Qualidade', serie((m) => m.notas.qualidade)], ['Pontualidade', serie((m) => m.notas.pontualidade)], ['Velocidade', serie((m) => m.notas.velocidade)],
            ['Vistorias', serie((m) => m.vistorias)]] as [string, (number | null)[]][]).map(([nome, s]) => (
            <div key={nome} className="op-serie">
              <span className="mini suave">{nome}</span>
              <Sparkline valores={nome === 'Vistorias' ? s.map((x) => (x == null ? null : Math.min(100, x * 5))) : s} largura={150} altura={34} cor={cor} />
              <span className="mini">{s.map((x) => x ?? '—').join(' · ')}</span>
            </div>
          ))}
        </div>
        <div className="mini suave">Semanas a partir de {sem.map((s) => diaMes(s.semana)).join(', ')}. Na semana, entra quem fez pelo menos 1 vistoria.</div>
      </div>

      <div className="op-det-grade">
        <div>
          <h3 style={{ marginBottom: 6 }}>Onde mais aparecem problemas</h3>
          {!d.piores.length ? <div className="suave pequeno">Nenhum achado, correção ou refazer no período.</div> : (
            <table className="tabela op-tempos">
              <thead><tr><th>Ambiente · item</th><th>Achados</th><th>Correções</th><th>Refazer</th></tr></thead>
              <tbody>
                {d.piores.slice(0, 8).map((p) => (
                  <tr key={p.ambiente + p.item}>
                    <td className="cortar" style={{ maxWidth: 220 }}><b>{p.ambiente}</b> · {p.item}</td>
                    <td>{p.achados}{p.achados_graves ? <small className="op-tarde"> ({p.achados_graves} graves)</small> : null}</td>
                    <td>{p.correcoes}</td>
                    <td>{p.refazer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div>
          <h3 style={{ marginBottom: 6 }}>Por ambiente</h3>
          {d.piores_ambientes.map((a) => (
            <div key={a.ambiente} className="op-tipo">
              <div className="linha-entre pequeno"><span>{a.ambiente}</span><b>{a.total}</b></div>
              <div className="op-barra" style={{ ['--cor' as string]: cor }}><i style={{ width: `${(100 * a.total) / maxAmb}%` }} /></div>
            </div>
          ))}
          <h3 style={{ margin: '14px 0 6px' }}>Números do período</h3>
          <ul className="op-regras pequeno">
            <li><Dica texto={EXPLICA.achados}>Achados por vistoria</Dica>: <b>{fmt(v.qualidade.achados_por_vistoria, 2)}</b></li>
            <li><Dica texto={EXPLICA.copiloto}>Copiloto ignorado</Dica>: <b>{v.qualidade.copiloto_ignorados}</b></li>
            <li><Dica texto={EXPLICA.semFoto}>Itens sem foto</Dica>: <b>{fmt(v.qualidade.pct_itens_sem_foto, 0, '%')}</b> · fotos por item <b>{fmt(v.qualidade.fotos_por_item, 1)}</b></li>
            <li>Duração por tipo: {Object.entries(v.tempo.por_tipo).map(([t, m]) => `${rotuloTipo(t)} ${duracao(m)}`).join(' · ') || '—'}</li>
            <li>Minutos por ambiente <b>{fmt(v.tempo.min_por_ambiente, 1)}</b> · por 10 m² <b>{fmt(v.tempo.min_por_10m2, 1)}</b> · por item <b>{fmt(v.tempo.min_por_item, 2)}</b></li>
            <li>Conclusão → fotos enviadas: <b>{duracao(v.tempo.conclusao_envio_min)}</b> · atrasos: <b>{v.tempo.atrasos}</b> (média {duracao(v.tempo.atraso_medio_min)})</li>
          </ul>
        </div>
      </div>

      <div>
        <h3 style={{ marginBottom: 6 }}>Últimas vistorias</h3>
        {!d.recentes.length ? <div className="suave pequeno">Nenhuma vistoria concluída no período.</div> : (
          <div className="card-tabela" style={{ padding: 0 }}>
            <table className="tabela op-tempos">
              <thead><tr><th>Dia</th><th>Código</th><th>Tipo</th><th>Endereço</th><th>Duração</th><th>Achados</th><th>Correções</th><th>Refazer</th><th>Distância</th></tr></thead>
              <tbody>
                {d.recentes.map((x) => (
                  <tr key={x.vistoria_id + x.dia}>
                    <td>{diaMes(x.dia)}</td>
                    <td>{x.vistoria_id && !x.vistoria_id.startsWith('demo') ? <Link to={`/vistorias/${x.vistoria_id}`} className="codigo-mini">{x.codigo_rv ?? 'abrir'}</Link> : <span className="codigo-mini">{x.codigo_rv ?? '—'}</span>}</td>
                    <td>{rotuloTipo(x.tipo)}</td>
                    <td className="cortar" style={{ maxWidth: 200 }}>{x.endereco}</td>
                    <td>{duracao(x.duracao_min)}</td>
                    <td>{x.achados}</td>
                    <td>{x.correcoes}</td>
                    <td>{x.refazer}</td>
                    <td>{x.fora ? <span className="selo selo-vermelho">{distancia(x.dist_m)}</span> : distancia(x.dist_m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function RankingImobs({ lista, de, ate }: { lista: OpRankImob[]; de: string; ate: string }) {
  const { ordenadas, cab } = useOrdenar(lista, { chave: 'ag', desc: true }, {
    nome: (i) => i.nome, ag: (i) => i.agendadas, fat: (i) => i.faturadas, fr: (i) => i.pct_frustradas, lib: (i) => i.agendamento_liberacao_h,
    cont: (i) => i.pct_contestadas, proc: (i) => i.pct_procedentes, rep: (i) => i.pct_saidas_reparo,
  });
  return (
    <>
      <div className="linha-entre" style={{ marginBottom: 10 }}>
        <div>
          <h2>Ranking das imobiliárias</h2>
          <div className="suave pequeno">Volume, frustradas, prazo até o laudo, contestações e saídas com reparo no período.</div>
        </div>
        <BotaoCsv nome={`ranking-imobiliarias_${de}_a_${ate}.csv`} desabilitado={!lista.length} gerar={() => csvDe(ordenadas, [
          ['Imobiliária', (i) => i.nome], ['Região', (i) => i.regiao], ['Agendadas', (i) => i.agendadas], ['Faturadas', (i) => i.faturadas], ['Vistorias no app', (i) => i.vistorias_app],
          ['Frustradas', (i) => i.frustradas], ['% frustradas', (i) => i.pct_frustradas], ['Agendamento → liberação (h)', (i) => i.agendamento_liberacao_h],
          ['Liberadas', (i) => i.liberadas], ['% contestadas', (i) => i.pct_contestadas], ['% contestações procedentes', (i) => i.pct_procedentes], ['% saídas com reparo', (i) => i.pct_saidas_reparo],
        ])} />
      </div>
      {!lista.length ? <Vazio texto="Nenhuma imobiliária com vistorias no período." icone="predio" /> : (
        <div className="card-tabela" style={{ padding: 0 }}>
          <table className="tabela op-rank op-rank-imob">
            <thead>
              <tr>
                {cab('nome', 'Imobiliária')}
                {cab('ag', <Dica texto="Agendamentos no período (agenda do portal e do painel).">Agendadas</Dica>)}
                {cab('fat', <Dica texto="Vistorias na base de faturamento do portal no período.">Faturadas</Dica>, { className: 'so-desk' })}
                {cab('fr', <Dica texto="% das vistorias marcadas como frustradas (o portal não registra cancelamentos separados).">Frustradas</Dica>)}
                {cab('lib', <Dica texto="Horas, em média, do horário agendado até o laudo ser liberado.">Até o laudo</Dica>, { className: 'so-desk' })}
                {cab('cont', <Dica texto="% dos laudos liberados que receberam contestação.">Contestadas</Dica>, { className: 'so-desk' })}
                {cab('proc', <Dica texto="% dos itens contestados em que a Renova corrigiu ou marcou revistoria (contestação procedente).">Procedentes</Dica>, { className: 'so-desk' })}
                {cab('rep', <Dica texto="% das vistorias de saída com pelo menos um item com reparo apontado.">Saídas c/ reparo</Dica>, { className: 'so-desk' })}
              </tr>
            </thead>
            <tbody>
              {ordenadas.map((i) => (
                <tr key={i.imob_id}>
                  <td><Link to={`/imobiliarias/${i.imob_id}`} className="forte" style={{ color: 'var(--texto)' }} onClick={(e) => i.imob_id.startsWith('imob-') && e.preventDefault()}>{i.nome}</Link><div className="mini suave">{i.regiao ?? ''}</div></td>
                  <td>{i.agendadas}</td>
                  <td className="so-desk">{i.faturadas}</td>
                  <td>{i.frustradas} <small className="suave">({fmt(i.pct_frustradas, 1, '%')})</small></td>
                  <td className="so-desk">{i.agendamento_liberacao_h == null ? '—' : `${fmt(i.agendamento_liberacao_h, 1)} h`}</td>
                  <td className="so-desk">{fmt(i.pct_contestadas, 1, '%')}</td>
                  <td className="so-desk">{fmt(i.pct_procedentes, 1, '%')}</td>
                  <td className="so-desk">{fmt(i.pct_saidas_reparo, 1, '%')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
