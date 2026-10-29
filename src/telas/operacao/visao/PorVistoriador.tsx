// Visão geral › Por vistoriador: uma linha por vistoriador com a linha do tempo do dia (horário agendado × início/fim
// reais), números do período, tempo médio, nota de qualidade (rv_ranking_vistoriadores) e situação agora
// (em campo / livre / sem sinal). Clique → detalhe do vistoriador.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ETAPAS, ROTULO_ETAPA, agrupar, chaveImob, chaveVist, contarEtapas, itensDe, lerVisao, nomeImob, nomeVist, tempoMedio, type Grupo, type VgLinha,
} from '../../../dados/visao';
import { operacao, type OpPosAgora } from '../../../dados/operacao';
import { Vazio, useCarregar } from '../../../ui/comum';
import { Icone } from '../../../ui/Icone';
import { dataBr, diaLongo, rotuloTipo, somarDias } from '../../../util';
import { atrasoTexto, duracao, hm, janelaPlanejada, minutosDoDia, textoIdade } from '../util';
import { BalaoLinhas, BarraEmpilhada, Legenda, VerTabela, corEtapa, legendaEtapas, useBalao } from './graficos';
import { DiasEtapas, Lista, Mini } from './partes';
import { CabDetalhe, type CtxVisao } from './VisaoGeral';

const INI = 7 * 60;
const FIM = 19 * 60;
const pos = (min: number) => `${(100 * (Math.max(INI, Math.min(FIM, min)) - INI)) / (FIM - INI)}%`;

type Agora = { tipo: 'campo' | 'livre' | 'sem'; texto: string };
function situacaoAgora(itensHoje: VgLinha[], p: OpPosAgora | undefined): Agora {
  const ativa = itensHoje.find((l) => l.etapa === 'em_andamento');
  if (ativa) return { tipo: 'campo', texto: `em campo desde ${hm(ativa.inicio)}${ativa.empresa ? ` · ${ativa.empresa}` : ''}` };
  if (p && p.idade_min < 30) return { tipo: 'livre', texto: `livre · GPS ${textoIdade(p.idade_min)}` };
  return { tipo: 'sem', texto: p ? `sem sinal · último GPS ${textoIdade(p.idade_min)}` : 'sem sinal de GPS hoje' };
}
const AGORA_ROT = { campo: 'Em campo', livre: 'Livre', sem: 'Sem sinal' } as const;
const AGORA_IC = { campo: 'mapa', livre: 'ok', sem: 'cancelar' } as const;
export function ChipAgora({ a }: { a: Agora }) {
  return (
    <span className={`vg-agora vg-agora-${a.tipo}`} title={a.texto}>
      <Icone nome={AGORA_IC[a.tipo]} tam={13} /> {AGORA_ROT[a.tipo]}
    </span>
  );
}

const corNota = (n: number | null) => (n == null ? '' : n >= 60 ? 'op-nota-boa' : n >= 40 ? 'op-nota-media' : 'op-nota-ruim');

export default function PorVistoriador({ ctx }: { ctx: CtxVisao }) {
  const sel = ctx.qs.get('vv');
  const diaQs = ctx.qs.get('vdia');
  const dia = diaQs && diaQs >= ctx.de && diaQs <= ctx.ate ? diaQs : ctx.hoje >= ctx.de && ctx.hoje <= ctx.ate ? ctx.hoje : ctx.ate;
  const ranking = useCarregar(() => operacao.ranking(ctx.de, ctx.ate, { tipo: ctx.tipo || null, regiao: ctx.regiao || null }).catch(() => null), [ctx.de, ctx.ate, ctx.tipo, ctx.regiao]);
  const posicoes = useCarregar(() => operacao.posicoesAgora().catch(() => [] as OpPosAgora[]), [ctx.tique], []);
  const hojeR = useCarregar(
    () => // "agora" precisa de hoje mesmo quando o período é outro
      (ctx.hoje >= ctx.de && ctx.hoje <= ctx.ate ? Promise.resolve(null) : lerVisao(ctx.hoje, ctx.hoje, ctx.regiao || null, ctx.tipo || null).then(itensDe).catch(() => [] as VgLinha[])),
    [ctx.hoje, ctx.de, ctx.ate, ctx.regiao, ctx.tipo, ctx.tique],
  );
  const itensHoje = hojeR.dados ?? ctx.itens.filter((l) => l.dia === ctx.hoje);

  const grupos = useMemo(() => agrupar(ctx.itens.filter((l) => chaveVist(l) !== 'sem' || l.agenda_id), chaveVist, nomeVist), [ctx.itens]);
  const notas = new Map((ranking.dados?.vistoriadores ?? []).map((v) => [v.email.toLowerCase(), v]));
  const posPor = new Map((posicoes.dados ?? []).map((p) => [p.email.toLowerCase(), p]));
  const agoraDe = (g: Grupo): Agora | null =>
    g.chave === 'sem' ? null : situacaoAgora(itensHoje.filter((l) => chaveVist(l) === g.chave), posPor.get(g.chave.replace(/^nome:/, '')));

  if (sel) {
    const g = grupos.find((x) => x.chave === sel);
    if (g) return <Detalhe ctx={ctx} g={g} nota={notas.get(sel)?.score ?? null} agora={agoraDe(g)} />;
  }
  if (!grupos.length) return <Vazio texto="Nenhuma vistoria no período e filtros escolhidos." icone="pessoas" />;

  const mudarDia = (d: string) => ctx.ir({ vdia: d });
  const c = contarEtapas(ctx.itens.filter((l) => l.dia === dia));
  return (
    <div className="card vg-card">
      <div className="linha-entre">
        <div>
          <h2>Vistoriadores · {diaLongo(dia)}</h2>
          <p className="suave pequeno vg-sub">
            Linha do tempo do dia: o contorno é o horário agendado, a barra cheia é o início e o fim de verdade (cor = etapa). Os números de cada pessoa são do período inteiro.
          </p>
        </div>
        <div className="linha vg-nav">
          <button type="button" className="btn btn-p btn-icone" aria-label="Dia anterior" disabled={dia <= ctx.de} onClick={() => mudarDia(somarDias(dia, -1))}><Icone nome="voltar" tam={16} /></button>
          <input type="date" className="vg-data" value={dia} min={ctx.de} max={ctx.ate} aria-label="Dia da linha do tempo" onChange={(e) => e.target.value && mudarDia(e.target.value)} />
          <button type="button" className="btn btn-p btn-icone" aria-label="Próximo dia" disabled={dia >= ctx.ate} onClick={() => mudarDia(somarDias(dia, 1))}><Icone nome="avancar" tam={16} /></button>
        </div>
      </div>
      <Legenda itens={[...legendaEtapas(c).filter((x) => x.valor && x.rotulo !== 'Frustrada'), { cor: 'transparent', rotulo: '▢ horário agendado' }]} />
      <div className="vg-rolar">
        <div className="vg-vt">
          <div className="vg-vt-linha vg-vt-cab" aria-hidden="true">
            <span>Vistoriador</span>
            <div className="vg-vt-trilho">
              {Array.from({ length: (FIM - INI) / 120 + 1 }, (_, i) => INI + i * 120).map((m) => (
                <span key={m} className="vg-vt-hora" style={{ left: pos(m), transform: m === INI ? 'none' : m === FIM ? 'translateX(-100%)' : undefined }}>{m / 60}h</span>
              ))}
            </div>
            <span className="vg-vt-nums"><span>Vist.</span><span>Atrasos</span><span>Tempo médio</span><span title="Nota de qualidade do ranking (0–100; 50 = mediana da equipe)">Nota</span></span>
          </div>
          {grupos.map((g) => {
            const doDia = g.itens.filter((l) => l.dia === dia && l.etapa !== 'frustrada');
            const nota = notas.get(g.chave)?.score ?? null;
            const a = agoraDe(g);
            return (
              <div key={g.chave} className="vg-vt-linha">
                <div className="vg-vt-quem">
                  {g.chave === 'sem' ? <span className="suave">Sem vistoriador</span> : (
                    <button type="button" className="vg-vt-nome" onClick={() => ctx.ir({ vv: g.chave }, true)}>{g.nome}</button>
                  )}
                  {a && <ChipAgora a={a} />}
                </div>
                <Trilho itens={doDia} dia={dia} hoje={ctx.hoje} nome={g.nome} />
                <span className="vg-vt-nums">
                  <span><small>Vist.</small><b>{g.total}</b></span>
                  <span className={g.itens.some((l) => l.atrasada) ? 'vg-k-alerta' : undefined}><small>Atrasos</small>{g.itens.filter((l) => l.atrasada).length}</span>
                  <span><small>Tempo médio</small>{duracao(tempoMedio(g.itens))}</span>
                  <span><small>Nota</small>{nota == null ? <span className="suave">—</span> : <span className={`op-nota ${corNota(nota)}`}>{nota}</span>}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <VerTabela>
        <table className="tabela">
          <thead><tr><th>Vistoriador</th><th>Agora</th><th>Vistorias</th>{ETAPAS.map((e) => <th key={e}>{ROTULO_ETAPA[e]}</th>)}<th>Atrasos</th><th>Tempo médio</th><th>Nota</th></tr></thead>
          <tbody>
            {grupos.map((g) => (
              <tr key={g.chave}>
                <td>{g.nome}</td><td>{agoraDe(g)?.texto ?? '—'}</td><td><b>{g.total}</b></td>{ETAPAS.map((e) => <td key={e}>{g.etapas[e] || ''}</td>)}
                <td>{g.itens.filter((l) => l.atrasada).length}</td><td>{duracao(tempoMedio(g.itens))}</td><td>{notas.get(g.chave)?.score ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </VerTabela>
    </div>
  );
}

/** Trilho de 7h às 19h: contorno = janela agendada; barra cheia = início→fim real (ou até agora). */
function Trilho({ itens, dia, hoje, nome }: { itens: VgLinha[]; dia: string; hoje: string; nome: string }) {
  const balao = useBalao();
  const agora = dia === hoje ? minutosDoDia(new Date().toISOString()) : null;
  return (
    <div className="vg-vt-trilho" role="img" aria-label={`${nome}: ${itens.length} vistorias no dia`}>
      {Array.from({ length: (FIM - INI) / 60 + 1 }, (_, i) => INI + i * 60).map((m) => <i key={m} className="vg-vt-grade" style={{ left: pos(m) }} />)}
      {agora != null && agora > INI && agora < FIM && <i className="vg-vt-agora" style={{ left: pos(agora) }} title={`Agora (${hm(new Date().toISOString())})`} />}
      {!itens.length && <span className="vg-vt-vazio">sem vistorias neste dia</span>}
      {itens.map((l, i) => {
        const jan = janelaPlanejada({ inicio: l.slot && !/^\d/.test(l.slot) ? l.slot : null, previsto: l.previsto, duracao_min: l.duracao_min });
        const ri = minutosDoDia(l.inicio);
        const rf = l.fim ? minutosDoDia(l.fim) : l.etapa === 'em_andamento' && agora != null ? agora : null;
        const dica = () => (
          <BalaoLinhas titulo={`${l.codigo_rv ?? 'Sem código'} · ${rotuloTipo(l.tipo)}`} linhas={[
            { cor: corEtapa(l.etapa), valor: ROTULO_ETAPA[l.etapa], rotulo: l.empresa ?? '' },
            { valor: l.slot ?? (l.previsto ? hm(l.previsto) : '—'), rotulo: 'agendada' },
            { valor: l.inicio ? `${hm(l.inicio)} → ${l.fim ? hm(l.fim) : '…'}` : '—', rotulo: l.inicio ? `real${l.atraso_min != null ? ` · ${atrasoTexto(l.atraso_min)}` : ''}` : l.atrasada ? 'não começou (atrasada)' : 'ainda não começou' },
          ]} rodape={l.endereco ?? undefined} />
        );
        return (
          <span key={`${l.agenda_id}-${i}`}>
            {jan && (
              <span className={`vg-vt-plano${l.atrasada && !l.inicio ? ' vg-vt-plano-atr' : ''}`} style={{ left: pos(jan[0]), width: `calc(${pos(jan[1])} - ${pos(jan[0])})` }}
                tabIndex={0} {...balao(dica)} />
            )}
            {ri != null && rf != null && (
              <span className="vg-vt-real" style={{ left: pos(ri), width: `max(4px, calc(${pos(rf)} - ${pos(ri)}))`, background: corEtapa(l.etapa) }} {...balao(dica)} />
            )}
          </span>
        );
      })}
    </div>
  );
}

function Detalhe({ ctx, g, nota, agora }: { ctx: CtxVisao; g: Grupo; nota: number | null; agora: Agora | null }) {
  const imobs = agrupar(g.itens, chaveImob, nomeImob);
  const maxI = Math.max(1, ...imobs.map((x) => x.total));
  const atrasos = g.itens.filter((l) => l.atrasada).length;
  return (
    <div className="vg-det">
      <CabDetalhe voltar={() => ctx.ir({ vv: null })} rotuloVoltar="Todos os vistoriadores" titulo={g.nome}
        sub={<>{g.total} vistorias de {dataBr(ctx.de)} a {dataBr(ctx.ate)}{agora && <> · <ChipAgora a={agora} /> <span className="suave">{agora.texto}</span></>}</>}>
        <Link className="btn btn-p" to="/operacao?aba=ranking"><Icone nome="info" tam={16} /> Qualidade no ranking</Link>
      </CabDetalhe>
      <Mini itens={[
        { rotulo: 'Vistorias', valor: g.total },
        { rotulo: 'Concluídas', valor: g.etapas.concluida + g.etapas.em_revisao + g.etapas.liberada },
        { rotulo: 'Atrasos', valor: atrasos, alerta: atrasos > 0 },
        { rotulo: 'Tempo médio', valor: duracao(tempoMedio(g.itens)) },
        { rotulo: 'Nota de qualidade', valor: nota ?? '—', dica: '0–100; 50 = mediana da equipe (ranking do período)' },
        { rotulo: 'Frustradas', valor: g.etapas.frustrada, alerta: g.etapas.frustrada > 0 },
      ]} />
      <div className="vg-det-grade">
        <DiasEtapas itens={g.itens} de={ctx.de} ate={ctx.ate} titulo="Dias" sub="Vistorias deste vistoriador por dia. Clique num dia para ver a linha do tempo."
          aoClicar={(d) => ctx.ir({ vv: null, vdia: d }, true)} />
        <div className="card vg-card">
          <h2>Imobiliárias</h2>
          <p className="suave pequeno vg-sub">Para quem este vistoriador trabalhou no período.</p>
          <Legenda itens={legendaEtapas(g.etapas).filter((x) => x.valor)} />
          <div className="vg-rank vg-rank-simples">
            {imobs.map((v) => (
              <button key={v.chave} type="button" className="vg-rank-linha" onClick={() => ctx.ir({ vg: 'imob', vi: v.chave, vv: null }, true)}
                aria-label={`${v.nome}: ${v.total} vistorias. Abrir imobiliária`}>
                <span className="vg-rank-nome"><span className="cortar">{v.nome}</span></span>
                <BarraEmpilhada titulo={v.nome} max={maxI} partes={ETAPAS.map((e) => ({ chave: e, valor: v.etapas[e], cor: corEtapa(e), rotulo: ROTULO_ETAPA[e] }))} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <Lista itens={g.itens} mostrar={['imob']} />
    </div>
  );
}
