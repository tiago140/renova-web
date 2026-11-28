// Ajustes → Custo da IA (gestor): quanto a Nova gastou no mês e hoje × orçamento, por origem/modelo/rota, média por
// vistoria, as 10 vistorias mais caras, taxa de acerto do cache e os controles (modo, modelos por rota, orçamento,
// liberação temporária, câmbio). Dados em ../dados/custoIa.ts; regras em painel/CUSTO_IA.md.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type ConfigIa, type CustoPainel, custoIaPainel, inteiro, milhares, type ModoIa, type Modelo, MODELOS, nomeModelo, type Politica,
  type PorQue, porQueGastou, reais, ROTAS, ROTULO_ORIGEM, ROTULO_ROTA, salvarConfigIa,
} from '../dados/custoIa';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, mensagemErro, rotuloTipo } from '../util';

const MODOS: { v: ModoIa; titulo: string; texto: string }[] = [
  { v: 'economico', titulo: 'Econômico', texto: 'Haiku no texto e nas fotos; Sonnet só onde precisa (descrever, comparar, itens críticos, laudo). Padrão.' },
  { v: 'completo', titulo: 'Completo', texto: 'Sonnet no texto e Opus nas fotos, na comparação e no laudo; todo item crítico passa pela segunda opinião. Até 10× mais caro.' },
];

export default function AjustesCustoIa() {
  const aviso = useAviso();
  const [dias, setDias] = useState(30);
  const c = useCarregar(() => custoIaPainel(dias), [dias]);
  const [salvando, setSalvando] = useState(false);
  const [mostrarModelos, setMostrarModelos] = useState(false);

  async function salvar(p: ConfigIa, msg: string) {
    setSalvando(true);
    try {
      const pol = await salvarConfigIa(p);
      aviso(pol.modo_efetivo === 'minimo' ? `${msg} A IA segue no modo mínimo: ${pol.motivo ?? 'orçamento atingido.'}` : msg);
      c.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="card pilha" style={{ maxWidth: 980 }}>
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="ia" /></span>
        <div className="cresce">
          <h2>Custo da IA</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Quanto a Nova gasta no app, na revisão do painel e na API, com o orçamento que trava o gasto sozinho.
            Ao chegar a <b>{c.dados?.politica.orcamento.alerta_pct ?? 80}%</b> do mês a equipe é avisada com as maiores causas; o gasto de cada dia
            segue uma cota (o que sobra ÷ dias que faltam); aos <b>90%</b> as revisões automáticas param e a IA vai ao modo mínimo; aos
            <b> 100%</b> a IA desliga até o dia 1º — sem liberação.
            Os achados da IA nunca travam o vistoriador no app: eles só orientam a revisão no painel.
          </p>
        </div>
      </div>

      {c.erro ? <Erro erro={c.erro} tentar={c.recarregar} /> : !c.dados ? <Carregando /> : (
        <>
          <Situacao d={c.dados} salvando={salvando} salvar={salvar} />
          <Resumo d={c.dados} />
          <PorQueGastou />

          <div className="linha-entre">
            <h3 style={{ margin: 0 }}>Últimos {c.dados.dias} dias</h3>
            <div className="segmento" role="group" aria-label="Período">
              {[7, 30, 90].map((n) => <button key={n} aria-pressed={dias === n} onClick={() => setDias(n)}>{n} dias</button>)}
            </div>
          </div>
          <SerieDiaria d={c.dados} />
          <Tabelas d={c.dados} />

          <h3 style={{ margin: '6px 0 0' }}>Modo da IA</h3>
          <div className="segmento" role="group" aria-label="Modo da IA">
            {MODOS.map((m) => (
              <button key={m.v} aria-pressed={c.dados!.politica.modo === m.v} disabled={salvando}
                onClick={() => salvar({ modo: m.v }, `Modo ${m.titulo.toLowerCase()} ligado.`)}>{m.titulo}</button>
            ))}
          </div>
          <div className="suave pequeno">{MODOS.find((m) => m.v === c.dados!.politica.modo)?.texto}</div>
          <button className="btn btn-p btn-fantasma" style={{ alignSelf: 'flex-start' }} onClick={() => setMostrarModelos((v) => !v)}>
            <Icone nome="engrenagem" tam={14} />{mostrarModelos ? 'Esconder modelos por rota' : 'Modelos por rota'}
          </button>
          {mostrarModelos && <ModelosPorRota d={c.dados} salvando={salvando} salvar={salvar} />}

          <h3 style={{ margin: '6px 0 0' }}>Revisão em lote (50% mais barata)</h3>
          <LoteForm d={c.dados} salvando={salvando} salvar={salvar} />

          <h3 style={{ margin: '6px 0 0' }}>Orçamento</h3>
          <OrcamentoForm pol={c.dados.politica} usdBrl={c.dados.precos.usd_brl} salvando={salvando} salvar={salvar} />
        </>
      )}
    </section>
  );
}

function Situacao({ d }: { d: CustoPainel; salvando: boolean; salvar: (p: ConfigIa, msg: string) => void }) {
  const o = d.politica.orcamento;
  const bloqueado = d.politica.bloqueado === true || o.estourou === 'mensal';
  const pausado = d.politica.automatico_pausado === true;
  const alerta = (o.pct_mes ?? 0) >= o.alerta_pct;
  const classe = bloqueado || o.estourou === 'reserva' ? 'aviso-erro' : pausado || alerta ? '' : 'aviso-ok';
  return (
    <div className={`aviso ${classe}`}>
      <Icone nome={bloqueado || o.estourou === 'reserva' ? 'alerta' : pausado || alerta ? 'info' : 'ok'} />
      <div className="cresce">
        {d.politica.motivo ? <><b>{bloqueado ? 'IA desligada até o dia 1º.' : pausado ? 'Gasto controlado.' : ''}</b> {d.politica.motivo}</>
          : alerta ? <><b>Atenção:</b> o gasto passou de {o.alerta_pct}% do mês. Aos {o.reserva_pct ?? 90}% param as revisões automáticas; aos 100% a IA desliga até o dia 1º.</>
          : <>Dentro do orçamento. Modo <b>{d.politica.modo === 'economico' ? 'econômico' : 'completo'}</b>.</>}
        {o.cota_dia_brl != null && !bloqueado && (
          <div className="pequeno" style={{ marginTop: 6 }}>
            Cota de hoje: <b>{reais(o.cota_dia_brl)}</b> (o que sobra do mês ÷ {o.dias_restantes ?? '—'} dia(s) que faltam) · gasto hoje {reais(o.dia_brl)}.
          </div>
        )}
        <div className="pequeno suave" style={{ marginTop: 4 }}>O teto do mês não pode ser liberado: para gastar mais, só aumentando o valor mensal abaixo.</div>
      </div>
    </div>
  );
}

function PorQueGastou() {
  const c = useCarregar(() => porQueGastou(), []);
  const p = c.dados;
  if (c.erro || !p) return null;
  const nomeCausa = (x: PorQue['causas'][number]) =>
    `${ROTULO_ORIGEM[x.origem] ?? x.origem} · ${ROTULO_ROTA[x.rota] ?? x.rota} · ${nomeModelo(x.modelo)}`;
  return (
    <div className="pilha" style={{ gap: 8 }}>
      <h3 style={{ margin: '6px 0 0' }}>Por que gastou neste mês</h3>
      <p className="suave pequeno" style={{ margin: 0 }}>
        {reais(p.total_brl)} em {inteiro(p.vistorias)} vistorias{p.brl_por_vistoria != null ? ` (${reais(p.brl_por_vistoria)} por vistoria)` : ''}. As maiores causas:
      </p>
      <div className="card-tabela" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="tabela">
          <thead><tr><th>Uso</th><th className="num">Chamadas</th><th className="num">Gasto</th><th className="num">% do mês</th></tr></thead>
          <tbody>
            {p.causas.map((x, k) => (
              <tr key={k}><td>{nomeCausa(x)}</td><td className="num">{inteiro(x.chamadas)}</td><td className="num">{reais(x.brl)}</td><td className="num">{x.pct == null ? '—' : `${x.pct.toLocaleString('pt-BR')}%`}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.dias.length > 0 && (
        <p className="suave pequeno" style={{ margin: 0 }}>
          Dias que mais gastaram: {p.dias.map((x) => `${dataBr(x.dia)} (${reais(x.brl)})`).join(' · ')}.
        </p>
      )}
    </div>
  );
}

function Barra({ pct, cor }: { pct: number | null; cor: string }) {
  return (
    <div style={{ height: 8, background: 'var(--soft)', borderRadius: 4, overflow: 'hidden' }} aria-hidden>
      <div style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%`, height: '100%', background: cor, borderRadius: 4, transition: 'width .3s' }} />
    </div>
  );
}

function corPct(pct: number | null, alerta: number) {
  if (pct == null) return 'var(--azul)';
  return pct >= 100 ? 'var(--pendente)' : pct >= alerta ? 'var(--warn)' : 'var(--ok)';
}

function Resumo({ d }: { d: CustoPainel }) {
  const o = d.politica.orcamento;
  const Tile = ({ titulo, valor, sub, pct }: { titulo: string; valor: string; sub?: string; pct?: number | null }) => (
    <div className="card" style={{ padding: '12px 14px', flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="suave pequeno">{titulo}</span>
      <b style={{ fontSize: '1.35rem' }}>{valor}</b>
      {sub && <span className="suave" style={{ fontSize: '0.8rem' }}>{sub}</span>}
      {pct !== undefined && <Barra pct={pct} cor={corPct(pct, o.alerta_pct)} />}
    </div>
  );
  return (
    <div className="linha" style={{ gap: 12, alignItems: 'stretch' }}>
      <Tile titulo="Este mês" valor={reais(o.mes_brl)} sub={o.mensal_brl ? `de ${reais(o.mensal_brl, 0)} (${inteiro(o.pct_mes)}%) · ${inteiro(d.mes.chamadas)} chamadas` : `${inteiro(d.mes.chamadas)} chamadas · sem limite mensal`} pct={o.pct_mes} />
      <Tile titulo="Hoje" valor={reais(o.dia_brl)} sub={o.diario_brl ? `de ${reais(o.diario_brl, 0)} (${inteiro(o.pct_dia)}%)` : 'sem limite diário'} pct={o.pct_dia} />
      <Tile titulo={`Por vistoria (${d.dias} dias)`} valor={reais(d.por_vistoria.brl_medio)} sub={`${inteiro(d.por_vistoria.vistorias)} vistorias com IA`} />
      <Tile titulo="Cache de prompt" valor={d.cache.taxa_acerto == null ? '—' : `${d.cache.taxa_acerto.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}
        sub={`${milhares(d.cache.leitura)} tokens lidos do cache · ${inteiro(d.fotos_cache.reaproveitados)} fotos sem pagar de novo`} />
    </div>
  );
}

function SerieDiaria({ d }: { d: CustoPainel }) {
  if (!d.por_dia.length) return <p className="suave" style={{ margin: 0 }}>Nenhuma chamada paga neste período.</p>;
  const maior = Math.max(0.01, ...d.por_dia.map((x) => x.brl));
  const lim = d.politica.orcamento.diario_brl;
  return (
    <div className="pilha" style={{ gap: 4 }}>
      <div role="img" aria-label={`Gasto por dia nos últimos ${d.dias} dias`}
        style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 90, padding: '4px 0', borderBottom: '1px solid var(--borda)' }}>
        {d.por_dia.map((x) => (
          <div key={x.dia} title={`${dataBr(x.dia)}: ${reais(x.brl)} em ${inteiro(x.chamadas)} chamadas`}
            style={{ flex: 1, minWidth: 3, height: `${Math.max(x.brl ? 4 : 0, (x.brl / maior) * 100)}%`, borderRadius: '3px 3px 0 0',
              background: lim && x.brl >= lim ? 'var(--pendente)' : lim && x.brl >= lim * d.politica.orcamento.alerta_pct / 100 ? 'var(--warn)' : 'var(--azul)' }} />
        ))}
      </div>
      <div className="linha-entre suave" style={{ fontSize: '0.78rem' }}><span>{dataBr(d.por_dia[0].dia)}</span><span>hoje</span></div>
    </div>
  );
}

function Tabelas({ d }: { d: CustoPainel }) {
  const totalMes = d.mes.brl || 1;
  return (
    <div className="pilha">
      <div className="linha" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="card-tabela" style={{ padding: 0, flex: '1 1 260px' }}>
          <table className="tabela">
            <thead><tr><th>Origem (mês)</th><th>Gasto</th><th>Chamadas</th></tr></thead>
            <tbody>
              {d.por_origem.map((x) => (
                <tr key={x.origem}><td>{ROTULO_ORIGEM[x.origem] ?? x.origem}</td><td>{reais(x.brl)} <span className="suave">({Math.round(x.brl / totalMes * 100)}%)</span></td><td>{inteiro(x.chamadas)}</td></tr>
              ))}
              {!d.por_origem.length && <tr><td colSpan={3} className="suave">Nada gasto neste mês.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card-tabela" style={{ padding: 0, flex: '1 1 300px' }}>
          <table className="tabela">
            <thead><tr><th>Modelo (mês)</th><th>Gasto</th><th>Chamadas</th><th>Tokens (entrada / saída)</th></tr></thead>
            <tbody>
              {d.por_modelo.map((x) => (
                <tr key={x.modelo}><td>{nomeModelo(x.modelo)}</td><td>{reais(x.brl)}</td><td>{inteiro(x.chamadas)}</td><td>{milhares(x.tokens_entrada)} / {milhares(x.tokens_saida)}</td></tr>
              ))}
              {!d.por_modelo.length && <tr><td colSpan={4} className="suave">Nada gasto neste mês.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {d.por_rota.length > 0 && (
        <div className="card-tabela" style={{ padding: 0 }}>
          <table className="tabela">
            <thead><tr><th>Rota (mês)</th><th>Origem</th><th>Gasto</th><th>Chamadas</th><th>Por chamada</th></tr></thead>
            <tbody>
              {d.por_rota.map((x) => (
                <tr key={`${x.origem}-${x.rota}-${x.nivel}`}>
                  <td>{ROTULO_ROTA[x.rota] ?? x.rota}{x.nivel ? <span className="suave"> · nível {x.nivel}</span> : null}</td>
                  <td>{ROTULO_ORIGEM[x.origem] ?? x.origem}</td>
                  <td>{reais(x.brl)}</td><td>{inteiro(x.chamadas)}</td><td>{reais(x.brl_medio, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.top_vistorias.length > 0 && (
        <>
          <h3 style={{ margin: '6px 0 0' }}>Vistorias que mais gastaram ({d.dias} dias)</h3>
          <div className="card-tabela" style={{ padding: 0 }}>
            <table className="tabela">
              <thead><tr><th>Vistoria</th><th>Tipo</th><th>Gasto</th><th>Chamadas</th><th>Última chamada</th></tr></thead>
              <tbody>
                {d.top_vistorias.map((v) => (
                  <tr key={v.vistoria_id}>
                    <td><Link to={`/vistorias/${v.vistoria_id}`}><b>{v.codigo_rv ?? v.vistoria_id.slice(0, 8)}</b></Link><div className="suave" style={{ fontSize: '0.8rem' }}>{v.endereco ?? ''}</div></td>
                    <td>{rotuloTipo(v.tipo)}</td><td>{reais(v.brl)}</td><td>{inteiro(v.chamadas)}</td><td style={{ fontSize: '0.84rem' }}>{dataHoraBr(v.ultimo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function ModelosPorRota({ d, salvando, salvar }: { d: CustoPainel; salvando: boolean; salvar: (p: ConfigIa, msg: string) => void }) {
  const [modo, setModo] = useState<ModoIa>(d.politica.modo);
  const atual = d.modelos_config[modo] ?? {};
  const precos = d.precos.modelos;
  return (
    <div className="pilha" style={{ gap: 8 }}>
      <div className="linha" style={{ gap: 10 }}>
        <span className="pequeno suave">Editando o modo</span>
        <div className="segmento" role="group" aria-label="Modo a editar">
          {MODOS.map((m) => <button key={m.v} aria-pressed={modo === m.v} onClick={() => setModo(m.v)}>{m.titulo}</button>)}
        </div>
      </div>
      <div className="card-tabela" style={{ padding: 0 }}>
        <table className="tabela">
          <thead><tr><th>Rota</th><th>Modelo</th><th>Preço (US$ por milhão de tokens: entrada / saída)</th></tr></thead>
          <tbody>
            {ROTAS.map((r) => {
              const m = atual[r.id] ?? '';
              const p = m ? precos[m] : null;
              return (
                <tr key={r.id}>
                  <td><b>{r.rotulo}</b><div className="suave" style={{ fontSize: '0.8rem' }}>{ROTULO_ORIGEM[r.origem]} · {r.ajuda}</div></td>
                  <td>
                    <select className="entrada" value={m} disabled={salvando} aria-label={`Modelo de ${r.rotulo}`}
                      onChange={(e) => salvar({ modelos: { [modo]: { [r.id]: e.target.value as Modelo } } }, `${r.rotulo}: ${nomeModelo(e.target.value)} no modo ${modo}.`)}>
                      {MODELOS.map((x) => <option key={x.id} value={x.id}>{x.rotulo} — {x.ajuda}</option>)}
                    </select>
                  </td>
                  <td className="suave pequeno">{p ? `${p.entrada.toLocaleString('pt-BR')} / ${p.saida.toLocaleString('pt-BR')} · cache ${p.cache_leitura.toLocaleString('pt-BR')}` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="suave" style={{ margin: 0, fontSize: '0.8rem' }}>
        O modo mínimo (orçamento estourado) ignora esta tabela: Haiku em tudo e nenhuma foto vai para a IA. {d.precos.fonte}; câmbio US$ 1 = {reais(d.precos.usd_brl)}.
      </p>
    </div>
  );
}

function LoteForm({ d, salvando, salvar }: { d: CustoPainel; salvando: boolean; salvar: (p: ConfigIa, msg: string) => void }) {
  const ativo = d.politica.lote?.ativo ?? false;
  const l = d.lote;
  return (
    <div className="pilha" style={{ gap: 8 }}>
      <div className="segmento" role="group" aria-label="Revisão em lote">
        <button aria-pressed={ativo} disabled={salvando} onClick={() => salvar({ lote_ativo: true }, 'Revisão em lote ligada.')}>Em lote</button>
        <button aria-pressed={!ativo} disabled={salvando} onClick={() => salvar({ lote_ativo: false }, 'Revisão em lote desligada: a revisão volta a abrir sozinha na vistoria.')}>Na hora</button>
      </div>
      <p className="suave" style={{ margin: 0, fontSize: '0.85rem' }}>
        {ativo
          ? 'A revisão da Nova das vistorias recém-concluídas vai para uma fila e é enviada a cada ~10 min pela API de lotes da Anthropic (metade do preço; leva de minutos a ~1 h). Na vistoria aparece "Revisão da Nova em andamento (lote)" e o botão "Revisar agora" faz a revisão na hora, pelo preço normal. A liberação da vistoria segue as mesmas regras.'
          : 'A revisão abre sozinha quando o gestor entra na vistoria (preço normal). Ligue o lote para economizar.'}
      </p>
      {l && (
        <p className="suave" style={{ margin: 0, fontSize: '0.85rem' }}>
          Últimos {d.dias} dias: {inteiro(l.chamadas)} chamadas em lote, {reais(l.brl)} pagos (economia de ~{reais(l.economia_brl)}).
          Agora: {inteiro(l.fila)} na fila, {inteiro(l.enviado)} enviados{l.erros_6h ? `, ${inteiro(l.erros_6h)} com erro nas últimas 6 h (use "Revisar agora" na vistoria)` : ''}.
          {d.comparar_cache ? ` Cache da comparação do app: ${inteiro(d.comparar_cache.reaproveitadas)} respostas reaproveitadas.` : ''}
        </p>
      )}
    </div>
  );
}

function OrcamentoForm({ pol, usdBrl, salvando, salvar }: { pol: Politica; usdBrl: number; salvando: boolean; salvar: (p: ConfigIa, msg: string) => void }) {
  const o = pol.orcamento;
  const campo = (rotulo: string, chave: 'mensal_brl' | 'diario_brl' | 'alerta_pct' | 'usd_brl', valor: number | null, min: number, max: number, passo: number, ajuda: string) => (
    <label className="campo" style={{ flex: '1 1 160px' }}>
      <span>{rotulo}</span>
      <input className="entrada" type="number" min={min} max={max} step={passo} defaultValue={valor ?? ''} disabled={salvando}
        onBlur={(e) => {
          const n = e.target.value === '' ? 0 : Number(e.target.value);
          if (!Number.isFinite(n) || n === (valor ?? 0)) return;
          salvar({ [chave]: n }, 'Orçamento salvo.');
        }} />
      <span className="ajuda">{ajuda}</span>
    </label>
  );
  return (
    <div className="pilha">
      <div className="linha" style={{ gap: 12, alignItems: 'flex-start' }}>
        {campo('Mensal (R$)', 'mensal_brl', o.mensal_brl, 0, 1000000, 10, '0 = sem limite. Padrão R$ 500.')}
        {campo('Diário (R$)', 'diario_brl', o.diario_brl, 0, 100000, 5, '0 = sem limite. Padrão R$ 40.')}
        {campo('Alerta (%)', 'alerta_pct', o.alerta_pct, 10, 100, 5, 'A equipe é avisada em Operação. Padrão 80%.')}
        {campo('Câmbio (R$ por US$)', 'usd_brl', usdBrl, 1, 50, 0.05, 'Os preços da API são em dólar.')}
      </div>
      <p className="suave" style={{ margin: 0, fontSize: '0.8rem' }}>
        Período do mês desde {dataBr(o.inicio_mes)}; o dia vira à meia-noite de Brasília. O diário é um limite extra: a cota de cada dia
        já é calculada sozinha pelo mensal. Aos 100% do mensal a IA desliga até o dia 1º; não há liberação.
      </p>
    </div>
  );
}
