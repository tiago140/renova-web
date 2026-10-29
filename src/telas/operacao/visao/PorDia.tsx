// Visão geral › Por dia: calendário de calor do mês (volume + vagas ocupadas por região), colunas da semana escolhida
// (por etapa ou por tipo) e, ao clicar num dia, o quadro do dia (vistoriadores × horários, cartões pela etapa).
import { useMemo } from 'react';
import {
  ETAPAS, ROTULO_ETAPA, chaveVist, contarEtapas, diasEntre, fimDoMes, inicioDoMes, itensDe, lerVisao, nomeVist, type VgDados, type VgLinha,
} from '../../../dados/visao';
import { Carregando, Erro, useCarregar } from '../../../ui/comum';
import { Icone } from '../../../ui/Icone';
import { dataLocal, diaCurto, diaLongo, inicioSemana, rotuloTipo, somarDias } from '../../../util';
import { atrasoTexto, hm } from '../util';
import {
  Calendario, ColunasEmpilhadas, Legenda, TIPOS_COR, VerTabela, corEtapa, corTipoVg, legendaEtapas, rotuloTipoVg, tipoGrupo, useBalao, BalaoLinhas,
  type DiaCal,
} from './graficos';
import { Lista, Mini } from './partes';
import { CabDetalhe, type CtxVisao } from './VisaoGeral';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const somarMes = (m: string, n: number) => {
  const [a, mm] = m.split('-').map(Number);
  const d = new Date(a, mm - 1 + n, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export default function PorDia({ ctx }: { ctx: CtxVisao }) {
  const dia = ctx.qs.get('vd');
  if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) return <QuadroDia ctx={ctx} dia={dia} />;
  return <Mes ctx={ctx} />;
}

function Mes({ ctx }: { ctx: CtxVisao }) {
  const mes = /^\d{4}-\d{2}$/.test(ctx.qs.get('vm') ?? '') ? ctx.qs.get('vm')! : ctx.de.slice(0, 7);
  const ancora = ctx.qs.get('vs') && /^\d{4}-\d{2}-\d{2}$/.test(ctx.qs.get('vs')!) ? ctx.qs.get('vs')! : (ctx.hoje >= ctx.de && ctx.hoje <= ctx.ate ? ctx.hoje : ctx.de);
  const semana = inicioSemana(ancora);
  const porTipo = ctx.qs.get('vc') === 'tipo';
  const ini = [inicioDoMes(`${mes}-01`), semana].sort()[0];
  const fim = [fimDoMes(`${mes}-01`), somarDias(semana, 6)].sort()[1];
  const r = useCarregar(() => lerVisao(ini, fim, ctx.regiao || null, ctx.tipo || null), [ini, fim, ctx.regiao, ctx.tipo, ctx.tique], [ini, fim, ctx.regiao, ctx.tipo]);
  const itens = useMemo(() => (r.dados ? itensDe(r.dados) : []), [r.dados]);

  const dias = useMemo(() => {
    const m = new Map<string, DiaCal>();
    if (!r.dados) return m;
    for (const d of diasEntre(ini, fim)) m.set(d, { total: 0, ocupadas: 0, vagas: 0, regioes: [], etapas: contarEtapas([]) });
    for (const l of itens) {
      const x = m.get(l.dia);
      if (x) { x.total++; x.etapas[l.etapa]++; }
    }
    for (const c of r.dados.capacidade) {
      const x = m.get(c.dia);
      if (!x) continue;
      x.ocupadas += c.ocupadas;
      x.vagas += c.vagas;
      x.regioes.push({ regiao: c.regiao, ocupadas: c.ocupadas, vagas: c.vagas });
    }
    return m;
  }, [r.dados, itens, ini, fim]);

  if (r.erro && !r.dados) return <Erro erro={r.erro} tentar={r.recarregar} />;
  if (!r.dados) return <Carregando />;

  const doMes = new Map([...dias].filter(([d]) => d.startsWith(mes)));
  const totMes = [...doMes.values()].reduce((s, x) => s + x.total, 0);
  const capMes = [...doMes.values()].reduce((s, x) => ({ o: s.o + x.ocupadas, v: s.v + x.vagas }), { o: 0, v: 0 });
  const abrirDia = (d: string) => ctx.ir({ vd: d }, true);

  const diasSemana = diasEntre(semana, somarDias(semana, 6));
  const itensSemana = itens.filter((l) => l.dia >= semana && l.dia <= somarDias(semana, 6));
  const tiposSemana = [...TIPOS_COR.filter((t) => itensSemana.some((l) => l.tipo === t)), ...(itensSemana.some((l) => tipoGrupo(l.tipo) === 'OUTRO') ? ['OUTRO'] : [])];
  const colunas = diasSemana.map((d) => {
    const ls = itensSemana.filter((l) => l.dia === d);
    const c = contarEtapas(ls);
    const cap = dias.get(d);
    return {
      chave: d, rotulo: diaCurto(d).slice(0, 3), sub: `${d.slice(8)}/${d.slice(5, 7)}`, destaque: d === ctx.hoje,
      titulo: diaLongo(d),
      extra: cap && cap.vagas ? `${cap.ocupadas} de ${cap.vagas} vagas ocupadas · ` : '',
      partes: porTipo
        ? tiposSemana.map((t) => ({ chave: t, valor: ls.filter((l) => tipoGrupo(l.tipo) === t).length, cor: corTipoVg(t), rotulo: rotuloTipoVg(t) }))
        : ETAPAS.map((e) => ({ chave: e, valor: c[e], cor: corEtapa(e), rotulo: ROTULO_ETAPA[e] })),
    };
  });

  return (
    <div className={r.carregando ? 'vg-recarregando' : undefined}>
      <div className="vg-dia-grade">
        <div className="card vg-card">
          <div className="linha-entre">
            <div>
              <h2>Calendário · {nomeMes(mes)}</h2>
              <p className="suave pequeno vg-sub">
                {totMes} vistorias no mês{capMes.v ? ` · ${Math.round((100 * capMes.o) / capMes.v)}% das vagas ocupadas` : ''}. Cor = volume; barrinha = vagas ocupadas. Clique num dia para ver o quadro.
              </p>
            </div>
            <div className="linha vg-nav">
              <button type="button" className="btn btn-p btn-icone" aria-label="Mês anterior" onClick={() => ctx.ir({ vm: somarMes(mes, -1) })}><Icone nome="voltar" tam={16} /></button>
              <button type="button" className="btn btn-p" onClick={() => ctx.ir({ vm: null })}>Mês do período</button>
              <button type="button" className="btn btn-p btn-icone" aria-label="Próximo mês" onClick={() => ctx.ir({ vm: somarMes(mes, 1) })}><Icone nome="avancar" tam={16} /></button>
            </div>
          </div>
          <Calendario mes={mes} dias={doMes} selecionado={null} de={semana} ate={somarDias(semana, 6)} hoje={ctx.hoje} aoClicar={abrirDia} />
          <VerTabela>
            <table className="tabela">
              <thead><tr><th>Dia</th><th>Vistorias</th><th>Vagas ocupadas</th>{ETAPAS.map((e) => <th key={e}>{ROTULO_ETAPA[e]}</th>)}</tr></thead>
              <tbody>
                {[...doMes].map(([d, x]) => (
                  <tr key={d}><td>{diaCurto(d)}</td><td><b>{x.total}</b></td><td>{x.vagas ? `${x.ocupadas}/${x.vagas}` : '—'}</td>{ETAPAS.map((e) => <td key={e}>{x.etapas[e] || ''}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </VerTabela>
        </div>

        <div className="card vg-card">
          <div className="linha-entre">
            <div>
              <h2>Semana de {dataLocal(semana).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</h2>
              <p className="suave pequeno vg-sub">{itensSemana.length} vistorias · clique num dia para ver o quadro.</p>
            </div>
            <div className="linha vg-nav">
              <button type="button" className="btn btn-p btn-icone" aria-label="Semana anterior" onClick={() => ctx.ir({ vs: somarDias(semana, -7), vm: somarDias(semana, -7).slice(0, 7) })}><Icone nome="voltar" tam={16} /></button>
              <button type="button" className="btn btn-p btn-icone" aria-label="Próxima semana" onClick={() => ctx.ir({ vs: somarDias(semana, 7), vm: somarDias(semana, 7).slice(0, 7) })}><Icone nome="avancar" tam={16} /></button>
            </div>
          </div>
          <div className="vg-seg vg-seg-p" role="radiogroup" aria-label="Separar por">
            <button type="button" role="radio" aria-checked={!porTipo} onClick={() => ctx.ir({ vc: null })}>Por etapa</button>
            <button type="button" role="radio" aria-checked={porTipo} onClick={() => ctx.ir({ vc: 'tipo' })}>Por tipo</button>
          </div>
          <Legenda itens={porTipo
            ? tiposSemana.map((t) => ({ cor: corTipoVg(t), rotulo: rotuloTipoVg(t), valor: itensSemana.filter((l) => tipoGrupo(l.tipo) === t).length }))
            : legendaEtapas(contarEtapas(itensSemana)).filter((x) => x.valor)} />
          {itensSemana.length ? (
            <ColunasEmpilhadas colunas={colunas} aoClicar={abrirDia} rotuloAcao="clique para ver o quadro do dia" altura={190} />
          ) : (
            <p className="suave">Nenhuma vistoria nesta semana.</p>
          )}
          <VerTabela>
            <table className="tabela">
              <thead><tr><th>Dia</th>{colunas[0]?.partes.map((p) => <th key={p.chave}>{p.rotulo}</th>)}<th>Total</th></tr></thead>
              <tbody>
                {colunas.map((c) => <tr key={c.chave}><td>{diaCurto(c.chave)}</td>{c.partes.map((p) => <td key={p.chave}>{p.valor || ''}</td>)}<td><b>{c.partes.reduce((s, p) => s + p.valor, 0)}</b></td></tr>)}
              </tbody>
            </table>
          </VerTabela>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quadro do dia: vistoriadores × horários
// ---------------------------------------------------------------------------
const PERIODOS = ['Manhã', 'Tarde'];

function QuadroDia({ ctx, dia }: { ctx: CtxVisao; dia: string }) {
  const r = useCarregar(() => lerVisao(dia, dia, ctx.regiao || null, ctx.tipo || null), [dia, ctx.regiao, ctx.tipo, ctx.tique], [dia, ctx.regiao, ctx.tipo]);
  const voltar = () => ctx.ir({ vd: null });
  const nav = (n: number) => ctx.ir({ vd: somarDias(dia, n) });
  const cab = (
    <CabDetalhe voltar={voltar} rotuloVoltar="Calendário" titulo={`Quadro do dia · ${diaLongo(dia)}`} sub="Cada cartão é uma vistoria, na linha do vistoriador e na coluna do horário. A cor é a etapa.">
      <div className="linha vg-nav">
        <button type="button" className="btn btn-p btn-icone" aria-label="Dia anterior" onClick={() => nav(-1)}><Icone nome="voltar" tam={16} /></button>
        <button type="button" className="btn btn-p btn-icone" aria-label="Próximo dia" onClick={() => nav(1)}><Icone nome="avancar" tam={16} /></button>
      </div>
    </CabDetalhe>
  );
  if (r.erro && !r.dados) return <>{cab}<Erro erro={r.erro} tentar={r.recarregar} /></>;
  if (!r.dados) return <>{cab}<Carregando /></>;
  return <>{cab}<Grade dados={r.dados} ctx={ctx} recarregando={r.carregando} /></>;
}

function Grade({ dados, ctx, recarregando }: { dados: VgDados; ctx: CtxVisao; recarregando: boolean }) {
  const balao = useBalao();
  const itens = itensDe(dados);
  const naGrade = itens.filter((l) => l.etapa !== 'frustrada');
  const frustradas = itens.filter((l) => l.etapa === 'frustrada');
  const colDe = (l: VgLinha) => (l.slot && (dados.horarios.includes(l.slot) || PERIODOS.includes(l.slot)) ? l.slot : 'Outro');
  const usadas = new Set(naGrade.map(colDe));
  const colunas = [...dados.horarios, ...PERIODOS.filter((p) => usadas.has(p)), ...(usadas.has('Outro') ? ['Outro'] : [])];
  const vists = new Map<string, string>();
  for (const l of naGrade) vists.set(chaveVist(l), nomeVist(l));
  const linhas = [...vists].sort((a, b) => (a[0] === 'sem' ? 1 : b[0] === 'sem' ? -1 : a[1].localeCompare(b[1], 'pt-BR')));
  const c = contarEtapas(itens);
  const nRegioes = new Set(dados.capacidade.filter((x) => x.vagas > 0).map((x) => x.regiao)).size;
  const cap = dados.capacidade.reduce((s, x) => ({ o: s.o + x.ocupadas, v: s.v + x.vagas }), { o: 0, v: 0 });
  const porSlot = (s: string) => naGrade.filter((l) => colDe(l) === s).length;

  return (
    <div className={recarregando ? 'vg-recarregando' : undefined}>
      <Mini itens={[
        { rotulo: 'Vistorias', valor: itens.length },
        { rotulo: 'Concluídas', valor: c.concluida + c.em_revisao + c.liberada },
        { rotulo: 'Em andamento', valor: c.em_andamento },
        { rotulo: 'Atrasadas', valor: itens.filter((l) => l.atrasada).length, alerta: itens.some((l) => l.atrasada) },
        { rotulo: 'Vagas ocupadas', valor: cap.v ? `${cap.o}/${cap.v}` : '—', dica: `Limite de ${dados.limite_por_horario} por horário em cada região` },
        { rotulo: 'Frustradas', valor: c.frustrada, alerta: c.frustrada > 0 },
      ]} />
      <div className="card vg-card">
        <Legenda itens={legendaEtapas(c).filter((x) => x.valor)} />
        {!naGrade.length ? (
          <p className="suave">Nenhuma vistoria agendada neste dia.</p>
        ) : (
          <div className="vg-rolar">
            <div className="vg-quadro" style={{ gridTemplateColumns: `var(--vg-q-nome, 150px) repeat(${colunas.length}, minmax(132px, 1fr))` }}>
              <div className="vg-q-canto">Vistoriador</div>
              {colunas.map((s) => {
                const n = porSlot(s);
                const lim = dados.horarios.includes(s) && nRegioes ? dados.limite_por_horario * nRegioes : null;
                return (
                  <div key={s} className="vg-q-hora">
                    <b>{s}</b>
                    <small className={lim && n >= lim ? 'op-tarde' : 'suave'}>{lim ? `${n}/${lim} vagas` : `${n}`}</small>
                  </div>
                );
              })}
              {linhas.map(([k, nome]) => (
                <div key={k} className="vg-q-linha" role="row">
                  {k !== 'sem' ? (
                    <button type="button" className="vg-q-nome" onClick={() => ctx.ir({ vg: 'vist', vv: k, vd: null }, true)}>{nome}</button>
                  ) : (
                    <span className="vg-q-nome vg-q-sem">Sem vistoriador</span>
                  )}
                  {colunas.map((s) => (
                    <div key={s} className="vg-q-cel">
                      {naGrade.filter((l) => chaveVist(l) === k && colDe(l) === s).map((l, i) => (
                        <div key={`${l.agenda_id}-${i}`} className={`vg-q-cartao vg-e-${l.etapa}`} tabIndex={0}
                          {...balao(() => (
                            <BalaoLinhas titulo={l.codigo_rv ?? 'Sem código'} linhas={[
                              { cor: corEtapa(l.etapa), valor: ROTULO_ETAPA[l.etapa], rotulo: '' },
                              { valor: rotuloTipo(l.tipo), rotulo: l.empresa ?? '' },
                              ...(l.inicio ? [{ valor: `${hm(l.inicio)} → ${l.fim ? hm(l.fim) : '…'}`, rotulo: l.atraso_min != null ? atrasoTexto(l.atraso_min) : '' }] : []),
                            ]} rodape={l.endereco ?? undefined} />
                          ))}>
                          <span className="vg-q-etapa"><i aria-hidden="true" />{ROTULO_ETAPA[l.etapa]}{l.atrasada && <b className="vg-q-atraso"> · atraso</b>}</span>
                          <b className="vg-cod">{l.codigo_rv ?? 'sem código'}</b>
                          <span className="cortar">{l.empresa ?? '—'}</span>
                          <small className="suave cortar">{rotuloTipo(l.tipo)}{s === 'Outro' && l.previsto ? ` · ${hm(l.previsto)}` : ''}</small>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {frustradas.length > 0 && (
        <div className="card vg-card">
          <h2>Frustradas neste dia</h2>
          <ul className="vg-frustradas">
            {frustradas.map((l, i) => <li key={i}><b>{l.empresa ?? '—'}</b> · {rotuloTipo(l.tipo)} · {l.vist_nome ?? 'sem vistoriador'}</li>)}
          </ul>
        </div>
      )}
      <Lista itens={itens} mostrar={['imob', 'vist']} />
    </div>
  );
}
