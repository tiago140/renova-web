// Aba "Tempos": números do período, tempo por tipo, resumo por vistoriador e a tabela de tempos de cada vistoria (CSV).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { OpResumo, OpTempo, OpVistoriador, StatusOp } from '../../dados/operacao';
import { Icone } from '../../ui/Icone';
import { Carregando, Erro, Vazio } from '../../ui/comum';
import { dataBr, rotuloTipo, semAcento } from '../../util';
import { BotaoCsv, Kpi } from './comum';
import { ROTULO_STATUS, SELO_STATUS, atrasoClasse, atrasoTexto, csvDe, csvTempos, distancia, duracao, hm } from './util';

export default function Tempos({ resumo, tempos, de, ate, regiao, semanaAtual }: {
  resumo: { dados?: OpResumo; erro?: unknown; recarregar: () => void };
  tempos: { dados?: OpTempo[]; erro?: unknown; recarregar: () => void };
  de: string; ate: string; regiao: string; semanaAtual: boolean;
}) {
  const r = resumo.dados;
  return (
    <>
      {resumo.erro && !r ? <Erro erro={resumo.erro} tentar={resumo.recarregar} /> : !r ? <Carregando /> : (
        <>
          <div className="rotulo-sec" style={{ marginTop: 0 }}>{semanaAtual ? 'Nesta semana' : `De ${dataBr(de)} a ${dataBr(ate)}`}{regiao ? ` · ${regiao}` : ''}</div>
          <div className="op-kpis">
            <Kpi valor={r.agendadas} rotulo="agendadas" icone="agenda" extra={r.sem_vistoriador ? `${r.sem_vistoriador} sem vistoriador` : undefined} />
            <Kpi valor={r.concluidas} rotulo="concluídas no app ou com check-in" icone="ok" cor="verde"
              extra={r.sem_registro ? `${r.sem_registro} sem registro de campo` : undefined}
              dica="Sem registro de campo = agendamento de dia passado que não tem vistoria no app nem check-in (ex.: feito pelo sistema antigo)." />
            <Link to="/vistorias" className="op-kpi-link"><Kpi valor={r.em_revisao} rotulo="em revisão agora" icone="vistoria" cor={r.em_revisao ? 'laranja' : undefined} /></Link>
            <Kpi valor={r.liberadas} rotulo="laudos liberados" icone="ok" cor="verde" />
            <Kpi valor={duracao(r.tempo_medio_min)} rotulo="tempo médio em campo" icone="relogio" dica="Do início ao fim da vistoria no app (ou da chegada à saída no Renova Campo)." />
            <Kpi valor={r.agendamento_liberacao_h == null ? '—' : `${String(r.agendamento_liberacao_h).replace('.', ',')} h`} rotulo="do horário agendado à liberação" icone="relogio" />
            <Kpi valor={r.frustradas} rotulo="frustradas" icone="cancelar" cor={r.frustradas ? 'aviso' : undefined} />
          </div>
          <div className="op-sec"><PorVistoriador lista={r.por_vistoriador} porTipo={r.por_tipo} de={de} ate={ate} /></div>
        </>
      )}
      {tempos.erro && !tempos.dados ? <Erro erro={tempos.erro} tentar={tempos.recarregar} /> : !tempos.dados ? <Carregando /> : (
        <TabelaTempos linhas={tempos.dados} de={de} ate={ate} />
      )}
    </>
  );
}

function PorVistoriador({ lista, porTipo, de, ate }: { lista: OpVistoriador[]; porTipo: { tipo: string; qtd: number; tempo_medio_min: number | null }[]; de: string; ate: string }) {
  const com = lista.filter((v) => v.email);
  const max = Math.max(1, ...com.map((v) => v.concluidas));
  const ordem = [...com].sort((a, b) => b.concluidas - a.concluidas || (a.tempo_medio_min ?? 1e9) - (b.tempo_medio_min ?? 1e9));
  return (
    <div className="op-rank-grade">
      <div className="card card-tabela">
        <div className="linha-entre" style={{ padding: '10px 10px 0' }}>
          <h3>Por vistoriador</h3>
          <BotaoCsv nome={`operacao-vistoriadores_${de}_a_${ate}.csv`} gerar={() => csvDe(ordem, [
            ['Vistoriador', (v) => v.nome], ['Agendadas', (v) => v.agendadas], ['Concluídas', (v) => v.concluidas], ['Em andamento', (v) => v.em_andamento],
            ['Atrasadas', (v) => v.atrasadas], ['Sem registro', (v) => v.sem_registro], ['Tempo médio (min)', (v) => v.tempo_medio_min],
            ['Atraso médio (min)', (v) => v.atraso_medio_min], ['% fora do endereço', (v) => v.pct_fora], ['Nota imob.', (v) => v.nota], ['Frustradas', (v) => v.frustradas],
          ])} />
        </div>
        <table className="tabela op-rank">
          <thead>
            <tr><th>#</th><th>Vistoriador</th><th>Concluídas</th><th>Tempo médio</th><th className="so-desk">Atraso médio</th><th>Fora do endereço</th><th className="so-desk">Nota imob.</th></tr>
          </thead>
          <tbody>
            {ordem.map((v, i) => (
              <tr key={v.email}>
                <td className="suave">{i + 1}º</td>
                <td>
                  <b>{v.nome}</b>
                  {(v.atrasadas > 0 || v.sem_registro > 0) && (
                    <div className="mini suave">{[v.atrasadas ? `${v.atrasadas} atrasada${v.atrasadas > 1 ? 's' : ''}` : '', v.sem_registro ? `${v.sem_registro} sem registro` : ''].filter(Boolean).join(' · ')}</div>
                  )}
                </td>
                <td>
                  <div className="op-rank-qtd"><i style={{ width: `${(100 * v.concluidas) / max}%` }} /><span>{v.concluidas}<small className="suave"> / {v.agendadas}</small></span></div>
                </td>
                <td>{duracao(v.tempo_medio_min)}</td>
                <td className={`so-desk ${atrasoClasse(v.atraso_medio_min)}`}>{v.atraso_medio_min == null ? '—' : atrasoTexto(v.atraso_medio_min)}</td>
                <td>{v.pct_fora == null ? <span className="suave">—</span> : <span className={`selo ${v.pct_fora >= 20 ? 'selo-vermelho' : v.pct_fora > 0 ? 'selo-aviso' : 'selo-verde'}`}>{v.pct_fora}%</span>}</td>
                <td className="so-desk">{v.nota == null ? <span className="suave">—</span> : String(v.nota).replace('.', ',')}</td>
              </tr>
            ))}
            {!ordem.length && <tr><td colSpan={7}><Vazio texto="Nenhum vistoriador com vistorias no período." icone="pessoas" /></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h3 style={{ marginBottom: 10 }}>Tempo médio em campo por tipo</h3>
        {porTipo.filter((t) => t.qtd).length === 0 ? <div className="suave pequeno">Sem vistorias concluídas no período.</div> : (() => {
          const mx = Math.max(1, ...porTipo.map((t) => t.tempo_medio_min ?? 0));
          return porTipo.filter((t) => t.qtd).map((t) => (
            <div key={t.tipo} className="op-tipo">
              <div className="linha-entre pequeno"><span className="forte">{rotuloTipo(t.tipo)}</span><span>{duracao(t.tempo_medio_min)} <small className="suave">· {t.qtd}</small></span></div>
              <div className="op-barra"><i style={{ width: `${(100 * (t.tempo_medio_min ?? 0)) / mx}%` }} /></div>
            </div>
          ));
        })()}
      </div>
    </div>
  );
}

const STATUS_FILTRO: StatusOp[] = ['concluida', 'em_andamento', 'agendada', 'atrasada', 'sem_registro'];
function TabelaTempos({ linhas, de, ate }: { linhas: OpTempo[]; de: string; ate: string }) {
  const [busca, setBusca] = useState('');
  const [vist, setVist] = useState('');
  const [tipo, setTipo] = useState('');
  const [status, setStatus] = useState('');
  const [soFora, setSoFora] = useState(false);
  const [limite, setLimite] = useState(100);
  const vists = useMemo(() => [...new Set(linhas.map((t) => t.vistoriador ?? 'Sem vistoriador'))].sort(), [linhas]);
  const tipos = useMemo(() => [...new Set(linhas.map((t) => t.tipo))].sort(), [linhas]);
  const filtradas = useMemo(() => {
    const b = semAcento(busca.trim());
    return linhas.filter((t) => (!b || semAcento(`${t.codigo_rv ?? ''} ${t.endereco ?? ''} ${t.empresa ?? ''}`).includes(b))
      && (!vist || (t.vistoriador ?? 'Sem vistoriador') === vist) && (!tipo || t.tipo === tipo) && (!status || t.status === status) && (!soFora || t.fora));
  }, [linhas, busca, vist, tipo, status, soFora]);
  const visiveis = filtradas.slice(0, limite);

  return (
    <div className="card op-sec" style={{ marginTop: 14 }}>
      <div className="linha-entre" style={{ marginBottom: 10 }}>
        <h3>Tempos por vistoria <span className="suave pequeno">({filtradas.length})</span></h3>
        <BotaoCsv nome={`operacao-tempos_${de}_a_${ate}.csv`} gerar={() => csvTempos(filtradas)} desabilitado={!filtradas.length} />
      </div>
      <div className="filtros">
        <div className="busca" style={{ flex: '2 1 200px' }}>
          <Icone nome="busca" />
          <input className="entrada" placeholder="Código, endereço ou imobiliária" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        </div>
        <select className="entrada" style={{ width: 'auto', flex: '1 1 150px' }} value={vist} onChange={(e) => setVist(e.target.value)} aria-label="Vistoriador">
          <option value="">Todos os vistoriadores</option>
          {vists.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <select className="entrada" style={{ width: 'auto', flex: '1 1 120px' }} value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {tipos.map((t) => <option key={t} value={t}>{rotuloTipo(t)}</option>)}
        </select>
        <select className="entrada" style={{ width: 'auto', flex: '1 1 130px' }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação no campo">
          <option value="">Todas as situações</option>
          {STATUS_FILTRO.map((s) => <option key={s} value={s}>{ROTULO_STATUS[s]}</option>)}
        </select>
        <label className="check pequeno" style={{ alignItems: 'center' }}><input type="checkbox" checked={soFora} onChange={(e) => setSoFora(e.target.checked)} /> Só fora do endereço</label>
      </div>

      {!filtradas.length ? <Vazio texto="Nenhuma vistoria com estes filtros." icone="relogio" /> : (
        <>
          <div className="card-tabela tabela-desk" style={{ padding: 0 }}>
            <table className="tabela op-tempos">
              <thead>
                <tr><th>Dia</th><th>Código</th><th>Tipo</th><th>Vistoriador</th><th>Agendada</th><th>Início</th><th>Fim</th><th>Duração</th><th>Distância</th><th>m²</th><th>Amb.</th><th>Fotos</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {visiveis.map((t, i) => (
                  <tr key={(t.agenda_id ?? t.vistoria_id ?? '') + i} className={t.vistoria_id ? 'clicavel' : undefined}>
                    <td>{t.dia.slice(8)}/{t.dia.slice(5, 7)}</td>
                    <td>{t.codigo_rv ? (t.vistoria_id && !t.vistoria_id.startsWith('demo') ? <Link to={`/vistorias/${t.vistoria_id}`} className="codigo-mini">{t.codigo_rv}</Link> : <span className="codigo-mini">{t.codigo_rv}</span>) : <span className="suave">—</span>}</td>
                    <td>{rotuloTipo(t.tipo)}</td>
                    <td className="cortar" style={{ maxWidth: 160 }} title={t.endereco ?? ''}>{t.vistoriador ?? <span className="suave">Sem vistoriador</span>}</td>
                    <td>{hm(t.agendada)}</td>
                    <td>{t.inicio ? <>{hm(t.inicio)} {t.atraso_min != null && Math.abs(t.atraso_min) >= 15 && <small className={atrasoClasse(t.atraso_min)}>{atrasoTexto(t.atraso_min)}</small>}</> : <span className="suave">—</span>}</td>
                    <td>{t.fim ? hm(t.fim) : <span className="suave">—</span>}</td>
                    <td className="forte">{duracao(t.duracao_min)}</td>
                    <td>{t.fora ? <span className="selo selo-vermelho">{t.distancia_m != null ? distancia(t.distancia_m) : 'fora'}</span> : distancia(t.distancia_m)}</td>
                    <td>{t.m2 ?? '—'}</td>
                    <td>{t.ambientes ?? '—'}</td>
                    <td>{t.fotos ?? '—'}</td>
                    <td><span className={`selo ${SELO_STATUS[t.status]}`}>{ROTULO_STATUS[t.status]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lista-cards">
            {visiveis.map((t, i) => (
              <div key={(t.agenda_id ?? t.vistoria_id ?? '') + i} className="op-tcard">
                <div className="linha-entre">
                  <b>{t.dia.slice(8)}/{t.dia.slice(5, 7)} · {hm(t.agendada)} · {rotuloTipo(t.tipo)}</b>
                  <span className={`selo ${SELO_STATUS[t.status]}`}>{ROTULO_STATUS[t.status]}</span>
                </div>
                <div className="pequeno">{t.vistoriador ?? 'Sem vistoriador'}{t.codigo_rv ? ` · ${t.codigo_rv}` : ''}</div>
                <div className="mini suave cortar">{t.endereco}</div>
                <div className="op-tcard-num">
                  <span><small>Início</small>{hm(t.inicio)}{t.atraso_min != null && Math.abs(t.atraso_min) >= 15 && <small className={atrasoClasse(t.atraso_min)}> {atrasoTexto(t.atraso_min)}</small>}</span>
                  <span><small>Fim</small>{hm(t.fim)}</span>
                  <span><small>Duração</small>{duracao(t.duracao_min)}</span>
                  <span><small>Distância</small><b style={{ color: t.fora ? 'var(--pendente)' : undefined, fontWeight: t.fora ? 700 : 400 }}>{distancia(t.distancia_m)}</b></span>
                </div>
              </div>
            ))}
          </div>
          {filtradas.length > limite && (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <button className="btn btn-p" onClick={() => setLimite((x) => x + 200)}>Mostrar mais ({filtradas.length - limite})</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
