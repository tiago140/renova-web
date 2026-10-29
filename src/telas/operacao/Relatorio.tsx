// Relatório da operação (para imprimir / salvar em PDF): números do período, ranking de qualidade,
// por vistoriador, imobiliárias e a tabela de tempos. /operacao/relatorio?de=AAAA-MM-DD&ate=AAAA-MM-DD&regiao=
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { operacao } from '../../dados/operacao';
import { Icone } from '../../ui/Icone';
import { BotaoVoltar } from '../../ui/navegacao';
import { Carregando, Erro, useCarregar } from '../../ui/comum';
import { dataBr, hojeIso, inicioSemana, rotuloTipo } from '../../util';
import { ROTULO_STATUS, diaMes, distancia, duracao, hm } from './util';
import './operacao.css';

export default function Relatorio() {
  const [qs] = useSearchParams();
  const hoje = hojeIso();
  const de = qs.get('de') ?? inicioSemana(hoje);
  const ate = qs.get('ate') ?? hoje;
  const regiao = qs.get('regiao') || null;
  const tudo = useCarregar(() => Promise.all([
    operacao.resumo(de, ate, regiao), operacao.ranking(de, ate, { regiao }), operacao.rankingImobiliarias(de, ate, regiao), operacao.tempos(de, ate, regiao),
  ]), [de, ate, regiao]);
  useEffect(() => {
    document.title = `Relatório da operação ${dataBr(de)} a ${dataBr(ate)}`;
    return () => { document.title = 'Painel Renova'; };
  }, [de, ate]);

  if (tudo.erro) return <div style={{ padding: 16 }}><Erro erro={tudo.erro} tentar={tudo.recarregar} /></div>;
  if (!tudo.dados) return <Carregando texto="Montando o relatório…" />;
  const [r, rk, imobs, ts] = tudo.dados;
  const concl = ts.filter((t) => t.status === 'concluida');
  return (
    <div className="op-relatorio">
      <div className="nao-imprimir linha" style={{ marginBottom: 14 }}>
        <BotaoVoltar para="/operacao?aba=tempos" className="btn btn-p" />
        <button className="btn btn-p btn-marinho" onClick={() => window.print()}><Icone nome="imprimir" tam={16} /> Imprimir / salvar PDF</button>
      </div>
      <header className="op-rel-cab">
        <div>
          <div className="marca">RENOVA</div>
          <h1>Relatório da operação</h1>
          <div className="suave">De {dataBr(de)} a {dataBr(ate)}{regiao ? ` · ${regiao}` : ''} · gerado em {new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div>
        </div>
      </header>

      <h2>Números do período</h2>
      <table className="op-rel-tab">
        <tbody>
          <tr><td>Agendadas</td><td>{r.agendadas}</td><td>Concluídas (app ou check-in)</td><td>{r.concluidas}</td></tr>
          <tr><td>Em andamento</td><td>{r.em_andamento}</td><td>Sem registro de campo</td><td>{r.sem_registro}</td></tr>
          <tr><td>Em revisão agora</td><td>{r.em_revisao}</td><td>Laudos liberados</td><td>{r.liberadas}</td></tr>
          <tr><td>Tempo médio em campo</td><td>{duracao(r.tempo_medio_min)}</td><td>Agendado → liberação</td><td>{r.agendamento_liberacao_h == null ? '—' : `${String(r.agendamento_liberacao_h).replace('.', ',')} h`}</td></tr>
          <tr><td>Frustradas</td><td>{r.frustradas}</td><td>Sem vistoriador</td><td>{r.sem_vistoriador}</td></tr>
        </tbody>
      </table>
      {r.por_tipo.some((t) => t.qtd) && (
        <p className="pequeno">Tempo médio por tipo: {r.por_tipo.filter((t) => t.qtd).map((t) => `${rotuloTipo(t.tipo)} ${duracao(t.tempo_medio_min)} (${t.qtd})`).join(' · ')}</p>
      )}

      <h2>Ranking de qualidade</h2>
      <table className="op-rel-tab">
        <thead><tr><th>#</th><th>Vistoriador</th><th>Score</th><th>Qualidade</th><th>Pontualidade</th><th>Velocidade</th><th>Volume</th><th>Vistorias</th><th>Achados/vist.</th><th>Nova 1ª</th><th>Fora</th></tr></thead>
        <tbody>
          {rk.vistoriadores.map((v, i) => (
            <tr key={v.email}>
              <td>{v.score != null ? `${i + 1}º` : '—'}</td><td>{v.nome}</td><td><b>{v.score ?? 'poucos dados'}</b></td>
              <td>{v.notas.qualidade ?? '—'}</td><td>{v.notas.pontualidade ?? '—'}</td><td>{v.notas.velocidade ?? '—'}</td><td>{v.notas.volume ?? '—'}</td>
              <td>{v.vistorias}</td><td>{v.qualidade.achados_por_vistoria ?? '—'}</td><td>{v.qualidade.pct_liberada_nova ?? '—'}%</td><td>{v.tempo.pct_fora ?? 0}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mini suave">Score 0–100 · Qualidade {rk.pesos.qualidade}% · Pontualidade {rk.pesos.pontualidade}% · Velocidade {rk.pesos.velocidade}% · Volume {rk.pesos.volume}% · 50 = mediana da equipe · mínimo {rk.min_vistorias} vistorias.</p>

      <h2>Por vistoriador</h2>
      <table className="op-rel-tab">
        <thead><tr><th>Vistoriador</th><th>Agendadas</th><th>Concluídas</th><th>Tempo médio</th><th>Atraso médio</th><th>% fora</th><th>Nota imob.</th></tr></thead>
        <tbody>
          {r.por_vistoriador.map((v) => (
            <tr key={v.email ?? 'sem'}><td>{v.nome}</td><td>{v.agendadas}</td><td>{v.concluidas}</td><td>{duracao(v.tempo_medio_min)}</td><td>{v.atraso_medio_min == null ? '—' : duracao(v.atraso_medio_min)}</td><td>{v.pct_fora ?? '—'}{v.pct_fora != null ? '%' : ''}</td><td>{v.nota ?? '—'}</td></tr>
          ))}
        </tbody>
      </table>

      <h2>Imobiliárias</h2>
      <table className="op-rel-tab">
        <thead><tr><th>Imobiliária</th><th>Agendadas</th><th>Frustradas</th><th>Até o laudo</th><th>Contestadas</th><th>Procedentes</th><th>Saídas c/ reparo</th></tr></thead>
        <tbody>
          {imobs.map((i) => (
            <tr key={i.imob_id}><td>{i.nome}</td><td>{i.agendadas}</td><td>{i.frustradas}</td><td>{i.agendamento_liberacao_h == null ? '—' : `${i.agendamento_liberacao_h} h`}</td><td>{i.pct_contestadas ?? '—'}%</td><td>{i.pct_procedentes ?? '—'}%</td><td>{i.pct_saidas_reparo ?? '—'}%</td></tr>
          ))}
        </tbody>
      </table>

      <h2>Tempos por vistoria ({concl.length} concluídas de {ts.length})</h2>
      <table className="op-rel-tab op-rel-peq">
        <thead><tr><th>Dia</th><th>Código</th><th>Tipo</th><th>Vistoriador</th><th>Agendada</th><th>Início</th><th>Fim</th><th>Duração</th><th>Distância</th><th>Situação</th></tr></thead>
        <tbody>
          {ts.map((t, i) => (
            <tr key={(t.agenda_id ?? t.vistoria_id ?? '') + i}>
              <td>{diaMes(t.dia)}</td><td>{t.codigo_rv ?? '—'}</td><td>{rotuloTipo(t.tipo)}</td><td>{t.vistoriador ?? '—'}</td><td>{hm(t.agendada)}</td>
              <td>{t.inicio ? hm(t.inicio) : '—'}</td><td>{t.fim ? hm(t.fim) : '—'}</td><td>{duracao(t.duracao_min)}</td><td>{distancia(t.distancia_m)}{t.fora ? ' (fora)' : ''}</td><td>{ROTULO_STATUS[t.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
