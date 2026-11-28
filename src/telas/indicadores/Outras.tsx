// Indicadores › Operação, Financeiro e Comercial (Tiago, 28/11/2026), no mesmo formato de painel executivo.
// Operação: "preciso ver tudo que está acontecendo" — o dia de hoje, a esteira, o que está parado e os prazos.
// Financeiro: quanto a receber, quanto a pagar, quem deve, quem cobrar, gastos e as próximas semanas.
// Comercial: visitas, propostas, contratos, desempenho de cada vendedor e a carteira (novos e parados).
import { Link } from 'react-router-dom';
import { type Comercial, type Financeiro, indComercial, indFinanceiro } from '../../dados/indicadores';
import { type EtapaQuadro, operacao } from '../../dados/operacao';
import { Carregando, Erro, useCarregar } from '../../ui/comum';
import { dataBr } from '../../util';

const brl = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0);
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const horas = (h: number | null | undefined) => (h == null ? '—' : h >= 48 ? `${Math.round(h / 24)} dias` : `${Math.round(h)} h`);

function Kpi({ r, n, s, farol }: { r: string; n: React.ReactNode; s?: React.ReactNode; farol?: string }) {
  return <div className="card intel-kpi"><div className="intel-kpi-r">{r}</div><div className="intel-kpi-n">{n}</div><div className="suave pequeno">{farol && <span className={`intel-farol ${farol}`} />}{s}</div></div>;
}
function Barras({ linhas, cor }: { linhas: { nome: string; v: number; rot: string; ruim?: boolean; dica?: string }[]; cor?: string }) {
  const max = Math.max(1, ...linhas.map((l) => l.v));
  return (
    <div className="ind-ticket">
      {linhas.map((l) => (
        <div key={l.nome} className="ind-ticket-l" title={l.dica ?? `${l.nome}: ${l.rot}`}>
          <span className="ind-ticket-n">{l.nome}</span>
          <span className="ind-ticket-b"><span className={l.ruim ? 'baixo' : 'ok'} style={{ width: `${(100 * l.v) / max}%`, ...(cor && !l.ruim ? { background: cor } : {}) }} /></span>
          <span className="ind-ticket-v"><b>{l.rot}</b></span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Operação
const ETAPAS: [EtapaQuadro, string][] = [['agendada', 'Agendadas'], ['no_app', 'Em andamento no app'], ['enviando', 'Enviando fotos'], ['em_revisao', 'Em correção'], ['refazer', 'Voltou para refazer'], ['contestacao', 'Em contestação'], ['liberada', 'Liberadas']];
export function AbaOperacao({ de, ate }: { de: string; ate: string }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const p = useCarregar(async () => {
    const [quadro, dia, imobs, alertas] = await Promise.all([operacao.quadro(), operacao.resumoDiario(hoje), operacao.rankingImobiliarias(de, ate, null), operacao.alertas()]);
    return { quadro, dia, imobs, alertas };
  }, [de, ate], [de, ate], { aoVivo: 60000 });
  const d = p.dados;
  if (p.erro && !d) return <Erro erro={p.erro} tentar={p.recarregar} />;
  if (!d) return <Carregando texto="Lendo a operação…" />;
  const n = d.dia.numeros, cs = d.quadro.cartoes;
  const porEtapa = ETAPAS.map(([k, nome]) => ({ k, nome, n: cs.filter((c) => c.etapa === k).length, al: cs.filter((c) => c.etapa === k && c.alerta).length }));
  const parados = cs.filter((c) => c.alerta && c.etapa !== 'liberada' && c.etapa !== 'encerrada').sort((a, b) => (b.horas ?? 0) - (a.horas ?? 0));
  const gargalo = [...porEtapa].filter((e) => e.k !== 'agendada' && e.k !== 'liberada').sort((a, b) => b.al - a.al || b.n - a.n)[0];
  const imobs = d.imobs.filter((i) => i.agendadas > 0).sort((a, b) => b.agendadas - a.agendadas).slice(0, 15);
  const comPrazo = d.imobs.filter((i) => i.agendamento_liberacao_h != null && i.liberadas > 0);
  const prazo = comPrazo.length ? comPrazo.reduce((a, i) => a + (i.agendamento_liberacao_h as number) * i.liberadas, 0) / comPrazo.reduce((a, i) => a + i.liberadas, 0) : null;
  const abertos = d.alertas.filter((a) => !a.visto);
  const fundo = (v: number | null, max: number) => { if (v == null) return undefined; const t = Math.max(0, Math.min(1, v / max)); return `rgb(${Math.round(238 - 214 * t)},${Math.round(242 - 195 * t)},${Math.round(247 - 167 * t)})`; };
  const maxPrazo = Math.max(24, ...imobs.map((i) => i.agendamento_liberacao_h ?? 0));
  const destaques = [
    `Hoje: ${n.agendadas} agendadas, ${n.concluidas} concluídas, ${n.em_andamento} em andamento${n.sem_registro ? ` e ${n.sem_registro} sem registro no app` : ''}.`,
    gargalo && gargalo.n ? `Maior gargalo: "${gargalo.nome}", com ${gargalo.n} vistorias${gargalo.al ? ` (${gargalo.al} paradas além do prazo)` : ''}.` : 'Nenhuma vistoria parada na esteira agora.',
    prazo != null ? `Do agendamento ao laudo liberado: ${horas(prazo)} em média no período. ${abertos.length ? `${abertos.length} alertas abertos para ver.` : 'Nenhum alerta aberto.'}` : `${abertos.length ? `${abertos.length} alertas abertos para ver.` : 'Sem alertas abertos.'}`,
  ];
  return (
    <div className="pilha intel-corpo">
      <div className="intel-destaques">{destaques.map((t, i) => <div key={i}><b>Destaque {i + 1}</b>{t}</div>)}</div>
      <div className="intel-kpis">
        <Kpi r="Agendadas hoje" n={n.agendadas} s={`${n.concluidas} concluídas · ${n.em_andamento} em andamento`} />
        <Kpi r="Sem registro no app" n={n.sem_registro} s="agendadas hoje que ainda não começaram" farol={n.sem_registro ? 'amarelo' : 'verde'} />
        <Kpi r="Em correção" n={porEtapa.find((e) => e.k === 'em_revisao')?.n ?? 0} s={`${porEtapa.find((e) => e.k === 'em_revisao')?.al ?? 0} além do prazo`} farol={(porEtapa.find((e) => e.k === 'em_revisao')?.al ?? 0) ? 'vermelho' : 'verde'} />
        <Kpi r="Paradas além do prazo" n={parados.length} s="em qualquer etapa da esteira" farol={parados.length ? 'vermelho' : 'verde'} />
        <Kpi r="Prazo até liberar" n={horas(prazo)} s="do agendamento ao laudo liberado" />
      </div>
      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>A esteira agora</h2><span className="suave pequeno">quantas vistorias em cada etapa · vermelho = tem vistoria parada além do prazo</span></div>
          <Barras linhas={porEtapa.map((e) => ({ nome: e.nome, v: e.n, rot: `${e.n}${e.al ? ` · ${e.al} paradas` : ''}`, ruim: e.al > 0 }))} />
          <Link className="btn btn-fantasma" to="/operacao?aba=quadro">Abrir o quadro da operação</Link>
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Paradas há mais tempo</h2><span className="suave pequeno">o que precisa de ação primeiro</span></div>
          {!parados.length ? <div className="suave">Nada parado além do prazo.</div> : (
            <div className="card-tabela"><table className="tabela intel-top">
              <thead><tr><th>Vistoria</th><th>Etapa</th><th>Parada há</th><th>Quem</th></tr></thead>
              <tbody>{parados.slice(0, 10).map((c, i) => (
                <tr key={i}><td><span className="intel-farol vermelho" />{c.vistoria_id ? <Link className="forte" to={`/vistorias/${c.vistoria_id}`}>{c.codigo_rv ?? 'Abrir'}</Link> : <b>{c.codigo_rv ?? c.endereco ?? '—'}</b>}<div className="suave pequeno">{c.imobiliaria}</div></td>
                  <td>{ETAPAS.find(([k]) => k === c.etapa)?.[1] ?? c.etapa}</td><td><b>{horas(c.horas)}</b></td><td>{c.vistoriador ?? '—'}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </div>
      <section className="card pilha">
        <div className="intel-h"><h2>Por imobiliária</h2><span className="suave pequeno">as de maior volume no período · quanto mais escuro, pior (mais frustradas, mais prazo, mais contestação)</span></div>
        <div className="intel-calor-rolo"><table className="intel-calor">
          <thead><tr><th className="l">Imobiliária</th><th>Agendadas</th><th>Frustradas</th><th>Prazo até liberar</th><th>Contestadas</th><th>Saídas com reparo</th></tr></thead>
          <tbody>{imobs.map((i) => (
            <tr key={i.imob_id} style={{ cursor: 'default' }}>
              <td className="l"><b>{i.nome}</b>{i.cidade ? <span className="suave"> · {i.cidade}</span> : null}</td>
              <td className="n">{i.agendadas}</td>
              <td className="v" style={{ background: fundo(i.pct_frustradas, 25), color: (i.pct_frustradas ?? 0) > 13 ? '#fff' : undefined }}>{i.pct_frustradas == null ? '—' : `${Math.round(i.pct_frustradas)}%`}</td>
              <td className="v" style={{ background: fundo(i.agendamento_liberacao_h, maxPrazo), color: (i.agendamento_liberacao_h ?? 0) > maxPrazo * 0.52 ? '#fff' : undefined }}>{horas(i.agendamento_liberacao_h)}</td>
              <td className="v" style={{ background: fundo(i.pct_contestadas, 30), color: (i.pct_contestadas ?? 0) > 16 ? '#fff' : undefined }}>{i.pct_contestadas == null ? '—' : `${Math.round(i.pct_contestadas)}%`}</td>
              <td className="v" style={{ background: fundo(i.pct_saidas_reparo, 100), color: (i.pct_saidas_reparo ?? 0) > 52 ? '#fff' : undefined }}>{i.pct_saidas_reparo == null ? '—' : `${Math.round(i.pct_saidas_reparo)}%`}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
      {abertos.length > 0 && (
        <section className="card pilha">
          <div className="intel-h"><h2>Alertas abertos</h2><span className="suave pequeno">{abertos.length} para ver</span></div>
          {abertos.slice(0, 8).map((a) => <div key={a.chave} className="intel-sug"><span className={`intel-farol ${a.gravidade === 'alta' ? 'vermelho' : a.gravidade === 'media' ? 'amarelo' : 'cinza'}`} /><div className="cresce"><b>{a.titulo}</b><div className="suave pequeno">{a.texto}</div></div></div>)}
          <Link className="btn btn-fantasma" to="/operacao?aba=alertas">Ver todos os alertas</Link>
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Financeiro
export function AbaFinanceiro() {
  const p = useCarregar(() => indFinanceiro(), []);
  const d = p.dados;
  if (p.erro && !d) return <Erro erro={p.erro} tentar={p.recarregar} />;
  if (!d) return <Carregando texto="Somando contas a pagar e a receber…" />;
  const r = d.resumo, cobrar = d.devedores.filter((x) => x.vencido > 0);
  const saldo8 = d.semanas.reduce((a, s) => a + s.entra - s.sai, 0);
  return <Fin d={d} r={r} cobrar={cobrar} saldo8={saldo8} />;
}
function Fin({ d, r, cobrar, saldo8 }: { d: Financeiro; r: Financeiro['resumo']; cobrar: Financeiro['devedores']; saldo8: number }) {
  const maxSem = Math.max(1, ...d.semanas.flatMap((s) => [s.entra, s.sai]));
  const destaques = [
    `A receber: ${brl(r.a_receber)} em ${r.titulos} fechamentos — ${brl(r.vencido)} já venceram (${pct(r.vencido, r.a_receber)}%).`,
    cobrar.length ? `Quem cobrar primeiro: ${cobrar.slice(0, 3).map((x) => `${x.nome} (${brl(x.vencido)}, ${x.atraso} dias)`).join('; ')}.` : 'Ninguém com fechamento vencido.',
    r.lancamentos_pagar === 0 ? 'Contas a pagar: nenhum lançamento ainda. Lance aluguel, folha e demais gastos no Financeiro do portal para ver o que sai e o resultado do mês.'
      : `A pagar: ${brl(r.a_pagar)} em ${r.contas} contas${r.pagar_vencido ? ` — ${brl(r.pagar_vencido)} vencidas` : ''}. Nas próximas 8 semanas o saldo previsto é ${brl(saldo8)}.`,
  ];
  return (
    <div className="pilha intel-corpo">
      <div className="intel-destaques">{destaques.map((t, i) => <div key={i}><b>Destaque {i + 1}</b>{t}</div>)}</div>
      <div className="intel-kpis">
        <Kpi r="A receber" n={brl(r.a_receber)} s={`${r.titulos} fechamentos em aberto`} />
        <Kpi r="Vencido" n={brl(r.vencido)} s={`${r.titulos_vencidos} fechamentos · cobrar`} farol={r.vencido ? 'vermelho' : 'verde'} />
        <Kpi r="A pagar" n={brl(r.a_pagar)} s={r.lancamentos_pagar === 0 ? 'sem lançamentos ainda' : `${r.contas} contas em aberto`} farol={r.pagar_vencido ? 'vermelho' : undefined} />
        <Kpi r="A faturar" n={brl(r.a_faturar)} s="vistorias feitas, fechamento ainda aberto" />
        <Kpi r="Recebido no mês" n={brl(r.recebido_mes)} s={`pago no mês: ${brl(r.pago_mes)}`} />
      </div>
      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>A receber por atraso</h2><span className="suave pequeno">vermelho = já venceu</span></div>
          <Barras linhas={d.faixas.map((f, i) => ({ nome: f.faixa, v: f.valor, rot: `${brl(f.valor)} · ${f.n}`, ruim: i > 0 && f.valor > 0 }))} />
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Próximas 8 semanas</h2><span className="suave pequeno">o que deve entrar e sair, pelo vencimento (vencidos contam na semana atual)</span></div>
          <div className="intel-legenda pequeno"><span><i style={{ background: 'var(--marinho)' }} />Entra</span><span><i style={{ background: '#D92D20' }} />Sai</span></div>
          <div className="ind-sem">{d.semanas.map((s) => (
            <div key={s.inicio} title={`Semana de ${dataBr(s.inicio)}: entra ${brl(s.entra)}, sai ${brl(s.sai)}`}>
              <div className="ind-sem-b"><span style={{ height: `${(100 * s.entra) / maxSem}%`, background: 'var(--marinho)' }} /><span style={{ height: `${(100 * s.sai) / maxSem}%`, background: '#D92D20' }} /></div>
              <div className="pequeno suave">{dataBr(s.inicio).slice(0, 5)}</div>
            </div>
          ))}</div>
        </section>
      </div>
      <section className="card pilha">
        <div className="intel-h"><h2>Quem deve e quem cobrar</h2><span className="suave pequeno">fechamentos fechados e ainda não marcados como recebidos · do maior vencido para o menor</span></div>
        {!d.devedores.length ? <div className="suave">Nenhum fechamento em aberto.</div> : (
          <div className="card-tabela"><table className="tabela intel-top">
            <thead><tr><th>Imobiliária</th><th>Em aberto</th><th>Vencido</th><th>Maior atraso</th><th>Meses</th><th>Situação</th></tr></thead>
            <tbody>{d.devedores.slice(0, 30).map((x) => (
              <tr key={x.imob_id}><td><span className={`intel-farol ${x.atraso > 30 ? 'vermelho' : x.atraso > 0 ? 'amarelo' : 'verde'}`} /><b>{x.nome}</b></td>
                <td>{brl(x.aberto)}</td><td><b>{x.vencido ? brl(x.vencido) : '—'}</b></td><td>{x.atraso ? `${x.atraso} dias` : 'em dia'}</td>
                <td className="suave pequeno">{x.meses.split(', ').map(rotMes).join(', ')}</td>
                <td className="suave pequeno">{x.sem_cobranca ? `${x.sem_cobranca} sem cobrança emitida` : x.atraso > 0 ? 'cobrança emitida: cobrar' : 'aguardando o vencimento'}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="suave pequeno">Um fechamento sai desta lista quando é marcado como recebido no portal. Se algum já foi pago, marque lá para o número ficar certo.</div>
      </section>
      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>Contas a pagar</h2><span className="suave pequeno">em aberto, pela data de vencimento</span></div>
          {!d.pagar.length ? <div className="suave">Nenhuma conta em aberto{r.lancamentos_pagar === 0 ? ': ainda não há lançamentos de contas a pagar no portal' : ''}.</div> : (
            <div className="card-tabela"><table className="tabela intel-top">
              <thead><tr><th>Conta</th><th>Valor</th><th>Vencimento</th></tr></thead>
              <tbody>{d.pagar.slice(0, 15).map((x, i) => (
                <tr key={i}><td><span className={`intel-farol ${x.atraso ? 'vermelho' : x.venc ? 'verde' : 'cinza'}`} /><b>{x.descricao}</b><div className="suave pequeno">{x.categoria}{x.fornecedor ? ` · ${x.fornecedor}` : ''}</div></td>
                  <td>{brl(x.valor)}</td><td>{x.venc ? dataBr(x.venc) : 'sem data'}{x.atraso ? <span className="intel-mini pior"> {x.atraso} dias</span> : null}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Para onde vai o dinheiro</h2><span className="suave pequeno">gastos dos últimos 6 meses por categoria</span></div>
          {!d.gastos.length ? <div className="suave">Sem gastos lançados nos últimos 6 meses.</div> : <Barras linhas={d.gastos.slice(0, 10).map((g) => ({ nome: g.categoria, v: g.valor, rot: brl(g.valor) }))} />}
        </section>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Comercial
export function AbaComercial({ de, ate }: { de: string; ate: string }) {
  const p = useCarregar(() => indComercial(de, ate), [de, ate]);
  const d = p.dados;
  if (p.erro && !d) return <Erro erro={p.erro} tentar={p.recarregar} />;
  if (!d) return <Carregando texto="Lendo o comercial…" />;
  return <Com d={d} />;
}
function Com({ d }: { d: Comercial }) {
  const r = d.resumo, topo = d.funil[0]?.n || 0;
  const melhor = [...d.vendedores].sort((a, b) => b.ganhos - a.ganhos || b.propostas - a.propostas)[0];
  const destaques = [
    d.crm_vazio ? 'O CRM ainda não tem nenhuma conta cadastrada: visitas, propostas e contratos aparecem aqui assim que o comercial começar a registrar no portal.'
      : `No período: ${r.visitas} visitas/reuniões, ${r.propostas} propostas enviadas e ${r.contratos} contratos assinados${r.propostas ? ` — ${pct(r.contratos, r.propostas)}% das propostas viraram contrato` : ''}.`,
    d.crm_vazio ? `Pelas vistorias: ${d.ativos} imobiliárias ativas nos últimos 3 meses e ${d.novos.length} clientes novos no período.`
      : melhor ? `Melhor desempenho: ${melhor.nome}, com ${melhor.ganhos} clientes fechados e ${brl(melhor.receita)} por mês em contratos novos.` : 'Sem vendedores com atividade no período.',
    d.parados.length ? `${d.parados.length} ${d.parados.length === 1 ? 'cliente parou' : 'clientes pararam'} de pedir vistoria nos últimos 3 meses: ${d.parados.slice(0, 3).map((x) => x.nome).join(', ')}. Vale uma visita.` : 'Nenhum cliente com volume parou de pedir vistoria nos últimos 3 meses.',
  ];
  return (
    <div className="pilha intel-corpo">
      <div className="intel-destaques">{destaques.map((t, i) => <div key={i}><b>Destaque {i + 1}</b>{t}</div>)}</div>
      <div className="intel-kpis">
        <Kpi r="Visitas e reuniões" n={r.visitas} s={`${r.contatos} ligações, WhatsApp e e-mails`} />
        <Kpi r="Propostas enviadas" n={r.propostas} s={`${r.em_aberto} negociações em aberto`} />
        <Kpi r="Contratos assinados" n={r.contratos} s={r.dias_fechar != null ? `${Math.round(r.dias_fechar)} dias em média para fechar` : `${r.ganhos} clientes fechados`} />
        <Kpi r="Receita nova por mês" n={brl(r.receita_nova)} s={`${brl(r.valor_aberto)} ainda em negociação`} />
        <Kpi r="Clientes ativos" n={d.ativos} s="pediram vistoria nos últimos 3 meses" />
      </div>
      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>Funil de vendas</h2><span className="suave pequeno">onde estão as contas hoje · % sobre a primeira etapa</span></div>
          {d.crm_vazio ? <div className="suave">Sem contas no CRM ainda.</div> : <Barras linhas={d.funil.map((f) => ({ nome: f.nome, v: f.n, rot: `${f.n}${topo ? ` · ${pct(f.n, topo)}%` : ''}`, dica: `${f.nome}: ${f.n} contas · ${brl(f.valor)} por mês` }))} cor={undefined} />}
          {r.sem_proxima_acao > 0 && <div className="pequeno"><span className="intel-farol amarelo" />{r.sem_proxima_acao} negociações sem próxima ação marcada (ou com a data vencida).</div>}
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Por que perdemos · de onde vêm</h2><span className="suave pequeno">motivos de perda e origem das contas novas no período</span></div>
          {!d.perdas.length && !d.origens.length ? <div className="suave">Sem dados no período.</div> : (
            <>
              {d.perdas.length > 0 && <Barras linhas={d.perdas.map((x) => ({ nome: x.motivo, v: x.n, rot: String(x.n), ruim: true }))} />}
              {d.origens.length > 0 && <Barras linhas={d.origens.map((x) => ({ nome: x.origem, v: x.n, rot: `${x.n} · ${x.ganhos} fechadas` }))} />}
            </>
          )}
        </section>
      </div>
      <section className="card pilha">
        <div className="intel-h"><h2>Desempenho do comercial</h2><span className="suave pequeno">por vendedor, no período · semáforo contra a meta de clientes</span></div>
        {!d.vendedores.length ? <div className="suave">Sem atividade do comercial registrada no período.</div> : (
          <div className="card-tabela"><table className="tabela intel-top">
            <thead><tr><th>Vendedor</th><th>Visitas</th><th>Contatos</th><th>Propostas</th><th>Contratos</th><th>Clientes fechados</th><th>Receita nova / mês</th><th>Carteira aberta</th></tr></thead>
            <tbody>{[...d.vendedores].sort((a, b) => b.ganhos - a.ganhos || b.propostas - a.propostas).map((v) => (
              <tr key={v.email}><td><span className={`intel-farol ${!v.meta_clientes ? 'cinza' : v.ganhos >= v.meta_clientes ? 'verde' : v.ganhos >= v.meta_clientes * 0.6 ? 'amarelo' : 'vermelho'}`} /><b>{v.nome}</b></td>
                <td>{v.visitas}</td><td>{v.contatos}</td><td>{v.propostas}</td><td>{v.contratos}</td>
                <td><b>{v.ganhos}</b>{v.meta_clientes ? <span className="suave pequeno"> de {v.meta_clientes}</span> : null}</td>
                <td>{brl(v.receita)}{v.meta_receita ? <span className="suave pequeno"> de {brl(v.meta_receita)}</span> : null}</td><td>{v.carteira}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <div className="intel-grade2">
        <section className="card pilha">
          <div className="intel-h"><h2>Clientes novos</h2><span className="suave pequeno">primeira vistoria no período</span></div>
          {!d.novos.length ? <div className="suave">Nenhum cliente novo no período.</div> : d.novos.slice(0, 10).map((x) => <div key={x.nome} className="intel-sug"><span className="intel-farol verde" /><div className="cresce"><b>{x.nome}</b><div className="suave pequeno">desde {rotMes(x.desde)} · {x.vistorias} vistorias nos últimos 3 meses</div></div></div>)}
        </section>
        <section className="card pilha">
          <div className="intel-h"><h2>Clientes que pararam</h2><span className="suave pequeno">pediam vistoria e não pedem há 3 meses</span></div>
          {!d.parados.length ? <div className="suave">Nenhum cliente com volume parou.</div> : d.parados.slice(0, 10).map((x) => <div key={x.nome} className="intel-sug"><span className="intel-farol vermelho" /><div className="cresce"><b>{x.nome}</b><div className="suave pequeno">última vistoria em {rotMes(x.ultimo)} · fazia {x.antes} vistorias no semestre anterior</div></div></div>)}
        </section>
      </div>
    </div>
  );
}
