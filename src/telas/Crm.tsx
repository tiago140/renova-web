// CRM comercial (Tiago, 05/12/2026): funil Lead → Contato feito → Reunião agendada → Reunião realizada → Proposta enviada →
// Negociação → Fechado ganho / perdido. Cada mudança de etapa fica datada (crm_etapas_hist). Ao ganhar, a oportunidade é
// ligada ao cadastro da imobiliária (existente ou novo) e o volume real da agenda passa a ser comparado com o estimado.
// Indicadores semanais contra a meta mensal (50 e-mails, 15 reuniões, 4 clientes) e alerta de concentração acima de 25%.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConta } from '../conta';
import { DEMO } from '../config';
import {
  crm, ETAPAS, ETAPAS_ABERTAS, MOTIVOS_PERDA, ORIGENS, ROTULO_ETAPA, TIPOS_CLIENTE, reais,
  type Etapa, type Oportunidade, type OportunidadeEdit,
} from '../dados/crm';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, hojeIso, inicioSemana, mensagemErro, somarDias } from '../util';
import './crm.css';

const ROT_TIPO = Object.fromEntries(TIPOS_CLIENTE);
const ROT_ORIGEM = Object.fromEntries(ORIGENS);
const ABAS = [['funil', 'Funil'], ['indicadores', 'Indicadores da semana'], ['clientes', 'Estimado x realizado']] as const;
type Aba = (typeof ABAS)[number][0];

export default function Crm() {
  const [params, setParams] = useSearchParams();
  const aba = (ABAS.some(([k]) => k === params.get('aba')) ? params.get('aba') : 'funil') as Aba;
  if (DEMO) return <Vazio texto="O CRM usa os dados reais do portal; não há demonstração." />;
  return (
    <div className="pilha" style={{ gap: 14 }}>
      <Topo titulo="CRM comercial" sub="Funil de vendas, metas e volume real dos clientes fechados" />
      <div className="abas" role="tablist" aria-label="CRM">
        {ABAS.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => setParams(k === 'funil' ? {} : { aba: k })}>{t}</button>
        ))}
      </div>
      {aba === 'funil' && <Funil />}
      {aba === 'indicadores' && <IndicadoresSemana />}
      {aba === 'clientes' && <EstimadoRealizadoTela />}
    </div>
  );
}

/* ---------------- Funil ---------------- */

function Funil() {
  const conta = useConta();
  const eu = conta.perfil.email.toLowerCase();
  const r = useCarregar(() => crm.listar(), [], [], { aoVivo: 60000 });
  const [busca, setBusca] = useState('');
  const [quem, setQuem] = useState<'todos' | 'meus'>('todos');
  const [tipo, setTipo] = useState('');
  const [aberta, setAberta] = useState<Oportunidade | 'nova' | null>(null);
  const [fechar, setFechar] = useState<{ o: Oportunidade; como: 'ganho' | 'perdido' } | null>(null);
  const aviso = useAviso();

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (r.dados ?? []).filter((o) => {
      if (quem === 'meus' && (o.dono_email ?? '') !== eu) return false;
      if (tipo && o.tipo_cliente !== tipo) return false;
      return !q || [o.nome, o.contato_nome, o.cidade, o.regiao, o.prox_acao].some((x) => (x ?? '').toLowerCase().includes(q));
    });
  }, [r.dados, busca, quem, tipo, eu]);

  async function mover(o: Oportunidade, para: Etapa) {
    if (para === 'ganho' || para === 'perdido') return setFechar({ o, como: para });
    try {
      await crm.salvar(o.id, { etapa: para });
      r.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  async function email(o: Oportunidade) {
    try {
      await crm.registrar(o.id, 'email', 'E-mail enviado', eu);
      aviso(`E-mail registrado para ${o.nome}.`);
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }

  if (r.erro && !r.dados) return <Erro erro={r.erro} tentar={r.recarregar} />;
  const hoje = hojeIso();
  const fechadas = lista.filter((o) => o.etapa === 'ganho' || o.etapa === 'perdido')
    .sort((a, b) => String(b.ganho_em ?? b.perdido_em).localeCompare(String(a.ganho_em ?? a.perdido_em)));
  const abertas = lista.filter((o) => ETAPAS_ABERTAS.includes(o.etapa));
  const atrasadas = abertas.filter((o) => !o.prox_acao_em || o.prox_acao_em < hoje).length;
  const pipeline = abertas.reduce((s, o) => s + (o.vistorias_mes ?? 0) * (o.ticket_estimado ?? 0), 0);

  return (
    <>
      <FalhaAtualizar erro={r.erro} dados={r.dados} tentar={r.recarregar} />
      <div className="card card-p linha" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <label className="campo" style={{ flex: '2 1 220px', margin: 0 }}>
          <span>Buscar</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Empresa, contato, cidade ou próximo passo" />
        </label>
        <label className="campo" style={{ flex: '1 1 150px', margin: 0 }}>
          <span>Responsável</span>
          <select value={quem} onChange={(e) => setQuem(e.target.value as 'todos' | 'meus')}>
            <option value="todos">Toda a equipe</option>
            <option value="meus">Só as minhas</option>
          </select>
        </label>
        <label className="campo" style={{ flex: '1 1 150px', margin: 0 }}>
          <span>Tipo de cliente</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos</option>
            {TIPOS_CLIENTE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
        <button className="btn btn-primario" onClick={() => setAberta('nova')}><Icone nome="mais" />Nova oportunidade</button>
      </div>

      {!r.dados ? <Carregando texto="Lendo as oportunidades…" /> : (
        <>
          <div className="crm-resumo">
            <div><span>Em aberto</span><b>{abertas.length}</b></div>
            <div className={atrasadas ? 'crm-alerta' : ''}><span>Sem próximo passo ou atrasadas</span><b>{atrasadas}</b></div>
            <div><span>Potencial mensal em aberto</span><b>{reais(pipeline)}</b></div>
          </div>
          <div className="crm-quadro">
            {ETAPAS_ABERTAS.map((e) => {
              const col = abertas.filter((o) => o.etapa === e);
              const pot = col.reduce((s, o) => s + (o.vistorias_mes ?? 0) * (o.ticket_estimado ?? 0), 0);
              return (
                <section key={e} className="crm-coluna" aria-label={ROTULO_ETAPA[e]}>
                  <header>
                    <b>{ROTULO_ETAPA[e]}</b>
                    <span className="selo">{col.length}</span>
                  </header>
                  {pot > 0 && <div className="suave pequeno">{reais(pot)}/mês</div>}
                  {col.length === 0 && <p className="suave pequeno" style={{ margin: 4 }}>Nenhuma aqui.</p>}
                  {col.map((o) => <Cartao key={o.id} o={o} hoje={hoje} aoAbrir={() => setAberta(o)} aoMover={mover} aoEmail={email} />)}
                </section>
              );
            })}
          </div>
          <div className="card">
            <div className="card-p linha-entre"><b>Fechadas</b><span className="suave pequeno">{fechadas.filter((o) => o.etapa === 'ganho').length} ganhas · {fechadas.filter((o) => o.etapa === 'perdido').length} perdidas</span></div>
            {fechadas.length === 0 ? <p className="suave pequeno card-p" style={{ paddingTop: 0 }}>Nenhuma oportunidade fechada ainda.</p> : (
              <div style={{ overflowX: 'auto' }}>
                <table className="tabela">
                  <thead><tr><th>Empresa</th><th>Resultado</th><th>Quando</th><th>Motivo / cadastro</th><th>Responsável</th></tr></thead>
                  <tbody>
                    {fechadas.slice(0, 60).map((o) => (
                      <tr key={o.id} className="clicavel" onClick={() => setAberta(o)}>
                        <td><b>{o.nome}</b><div className="suave pequeno">{ROT_TIPO[o.tipo_cliente ?? ''] ?? ''}{o.cidade ? ` · ${o.cidade}` : ''}</div></td>
                        <td><span className={`selo ${o.etapa === 'ganho' ? 'selo-verde' : 'selo-vermelho'}`}>{o.etapa === 'ganho' ? 'Ganho' : 'Perdido'}</span></td>
                        <td>{dataBr(o.ganho_em ?? o.perdido_em)}</td>
                        <td>{o.etapa === 'ganho' ? (o.imob_id ?? '—') : (o.motivo_perda ?? '—')}</td>
                        <td className="suave">{o.dono_email ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {aberta && (
        <FichaOportunidade
          o={aberta === 'nova' ? null : aberta}
          eu={eu}
          master={conta.master}
          aoFechar={() => setAberta(null)}
          aoSalvar={() => { setAberta(null); r.recarregar(); }}
          aoFecharNegocio={(o, como) => { setAberta(null); setFechar({ o, como }); }}
        />
      )}
      {fechar?.como === 'ganho' && <FecharGanho o={fechar.o} aoFechar={() => setFechar(null)} aoOk={() => { setFechar(null); r.recarregar(); }} />}
      {fechar?.como === 'perdido' && <FecharPerdido o={fechar.o} aoFechar={() => setFechar(null)} aoOk={() => { setFechar(null); r.recarregar(); }} />}
    </>
  );
}

function Cartao({ o, hoje, aoAbrir, aoMover, aoEmail }: {
  o: Oportunidade; hoje: string; aoAbrir: () => void; aoMover: (o: Oportunidade, e: Etapa) => void; aoEmail: (o: Oportunidade) => void;
}) {
  const i = ETAPAS.findIndex(([k]) => k === o.etapa);
  const prox = ETAPAS[i + 1]?.[0] as Etapa | undefined;
  const atrasado = !o.prox_acao_em || o.prox_acao_em < hoje;
  const pot = (o.vistorias_mes ?? 0) * (o.ticket_estimado ?? 0);
  const dias = Math.max(0, Math.floor((Date.now() - new Date(o.etapa_em).getTime()) / 86400000));
  return (
    <article className="crm-cartao">
      <button className="crm-cartao-abrir" onClick={aoAbrir}>
        <b>{o.nome}</b>
        <span className="suave pequeno">{[ROT_TIPO[o.tipo_cliente ?? ''], o.cidade, ROT_ORIGEM[o.origem ?? '']].filter(Boolean).join(' · ') || 'Sem tipo e cidade'}</span>
        {(o.vistorias_mes || o.ticket_estimado) ? (
          <span className="pequeno">{o.vistorias_mes ?? '?'} vist./mês × {reais(o.ticket_estimado)}{pot ? <> = <b>{reais(pot)}</b></> : null}</span>
        ) : null}
        <span className={`pequeno crm-passo ${atrasado ? 'crm-atrasado' : ''}`}>
          <Icone nome="relogio" tam={13} />
          {o.prox_acao ? `${o.prox_acao}${o.prox_acao_em ? ` · ${dataBr(o.prox_acao_em)}` : ''}` : 'Sem próximo passo'}
        </span>
        <span className="suave pequeno">{dias === 0 ? 'Nesta etapa desde hoje' : `${dias} ${dias === 1 ? 'dia' : 'dias'} nesta etapa`}{o.dono_email ? ` · ${o.dono_email.split('@')[0]}` : ''}</span>
      </button>
      <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
        {prox && <button className="btn btn-p" onClick={() => aoMover(o, prox)} title={`Mover para ${ROTULO_ETAPA[prox]}`}>{ROTULO_ETAPA[prox]} ›</button>}
        <button className="btn btn-p" onClick={() => aoEmail(o)} title="Registrar um e-mail enviado"><Icone nome="email" tam={14} />+1</button>
        <button className="btn btn-p btn-fantasma" onClick={() => aoMover(o, 'perdido')}>Perdido</button>
      </div>
    </article>
  );
}

/* ---------------- Ficha da oportunidade ---------------- */

const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));
const pct = (s: string) => { const n = num(s); return n == null || Number.isNaN(n) ? null : Math.max(0, Math.min(100, Math.round(n))); };

function FichaOportunidade({ o, eu, master, aoFechar, aoSalvar, aoFecharNegocio }: {
  o: Oportunidade | null; eu: string; master: boolean;
  aoFechar: () => void; aoSalvar: () => void; aoFecharNegocio: (o: Oportunidade, como: 'ganho' | 'perdido') => void;
}) {
  const [f, setF] = useState(() => ({
    nome: o?.nome ?? '', contato_nome: o?.contato_nome ?? '', contato_cargo: o?.contato_cargo ?? '', telefone: o?.telefone ?? '', email: o?.email ?? '',
    cidade: o?.cidade ?? '', regiao: o?.regiao ?? '', tipo_cliente: o?.tipo_cliente ?? '', origem: o?.origem ?? '',
    vistorias_mes: o?.vistorias_mes?.toString() ?? '', ticket_estimado: o?.ticket_estimado?.toString() ?? '',
    mix_moveis_pct: o?.mix_moveis_pct?.toString() ?? '', mix_planejados_pct: o?.mix_planejados_pct?.toString() ?? '', mix_galpao_pct: o?.mix_galpao_pct?.toString() ?? '',
    etapa: (o?.etapa ?? 'lead') as Etapa, dono_email: o?.dono_email ?? eu, prox_acao: o?.prox_acao ?? '', prox_acao_em: o?.prox_acao_em ?? '', obs: o?.obs ?? '',
  }));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [inicial] = useState(() => JSON.stringify(f));
  const sujo = JSON.stringify(f) !== inicial;
  const muda = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const podeEditar = !o || master || !o.dono_email || o.dono_email === eu;
  const mixTotal = (pct(f.mix_moveis_pct) ?? 0) + (pct(f.mix_planejados_pct) ?? 0) + (pct(f.mix_galpao_pct) ?? 0);

  async function salvar() {
    setErro('');
    if (!f.nome.trim()) return setErro('Informe a empresa.');
    if (mixTotal > 100) return setErro('O mix (móveis + planejados + galpão) passa de 100%.');
    const vm = num(f.vistorias_mes), tk = num(f.ticket_estimado);
    if ((vm != null && Number.isNaN(vm)) || (tk != null && Number.isNaN(tk))) return setErro('Vistorias/mês e ticket precisam ser números.');
    const fechando = f.etapa === 'ganho' || f.etapa === 'perdido' ? f.etapa : null;
    const dados: OportunidadeEdit = {
      nome: f.nome.trim(), contato_nome: f.contato_nome.trim() || null, contato_cargo: f.contato_cargo.trim() || null,
      telefone: f.telefone.trim() || null, email: f.email.trim() || null, cidade: f.cidade.trim() || null, regiao: f.regiao.trim() || null,
      tipo_cliente: f.tipo_cliente || null, origem: f.origem || null,
      vistorias_mes: vm == null ? null : Math.round(vm), ticket_estimado: tk,
      mix_moveis_pct: pct(f.mix_moveis_pct), mix_planejados_pct: pct(f.mix_planejados_pct), mix_galpao_pct: pct(f.mix_galpao_pct),
      dono_email: f.dono_email.trim().toLowerCase() || null, prox_acao: f.prox_acao.trim() || null, prox_acao_em: f.prox_acao_em || null, obs: f.obs.trim() || null,
      ...(fechando ? {} : { etapa: f.etapa }),
    };
    setSalvando(true);
    try {
      let salvo: Oportunidade;
      if (o) { await crm.salvar(o.id, dados); salvo = { ...o, ...dados } as Oportunidade; } else salvo = await crm.criar(dados);
      if (fechando && salvo.etapa !== fechando) return aoFecharNegocio(salvo, fechando);
      aoSalvar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={o ? o.nome : 'Nova oportunidade'} aoFechar={aoFechar} largura={820} sujo={sujo}
      rodape={<>
        <button className="btn" onClick={aoFechar}>Fechar</button>
        {podeEditar && <button className="btn btn-primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>}
      </>}>
      {!podeEditar && <div className="aviso aviso-info"><Icone nome="cadeado" /><span>Esta oportunidade é de {o?.dono_email}. Você pode ver e registrar atividades, mas só o responsável ou um administrador altera os dados.</span></div>}
      <fieldset disabled={!podeEditar} className="crm-form">
        <label className="campo crm-largo"><span>Empresa *</span><input value={f.nome} onChange={muda('nome')} maxLength={160} /></label>
        <label className="campo"><span>Contato</span><input value={f.contato_nome} onChange={muda('contato_nome')} /></label>
        <label className="campo"><span>Cargo</span><input value={f.contato_cargo} onChange={muda('contato_cargo')} /></label>
        <label className="campo"><span>Telefone</span><input value={f.telefone} onChange={muda('telefone')} inputMode="tel" /></label>
        <label className="campo"><span>E-mail</span><input value={f.email} onChange={muda('email')} type="email" /></label>
        <label className="campo"><span>Cidade</span><input value={f.cidade} onChange={muda('cidade')} /></label>
        <label className="campo"><span>Região</span>
          <select value={f.regiao} onChange={muda('regiao')}>
            <option value="">—</option>{['Campinas', 'Piracicaba', 'Sorocaba', 'Marília', 'Outra'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className="campo"><span>Tipo de cliente</span>
          <select value={f.tipo_cliente} onChange={muda('tipo_cliente')}><option value="">—</option>{TIPOS_CLIENTE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
        <label className="campo"><span>Canal de origem</span>
          <select value={f.origem} onChange={muda('origem')}><option value="">—</option>{ORIGENS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
        <label className="campo"><span>Vistorias/mês estimadas</span><input value={f.vistorias_mes} onChange={muda('vistorias_mes')} inputMode="numeric" /></label>
        <label className="campo"><span>Ticket médio estimado (R$)</span><input value={f.ticket_estimado} onChange={muda('ticket_estimado')} inputMode="decimal" /></label>
        <div className="campo crm-largo">
          <span>Mix do volume (%){mixTotal > 0 ? ` · soma ${mixTotal}%` : ''}</span>
          <div className="crm-mix">
            <label><input value={f.mix_moveis_pct} onChange={muda('mix_moveis_pct')} inputMode="numeric" /> móveis</label>
            <label><input value={f.mix_planejados_pct} onChange={muda('mix_planejados_pct')} inputMode="numeric" /> planejados</label>
            <label><input value={f.mix_galpao_pct} onChange={muda('mix_galpao_pct')} inputMode="numeric" /> galpão</label>
          </div>
        </div>
        <label className="campo"><span>Etapa</span>
          <select value={f.etapa} onChange={(e) => setF((x) => ({ ...x, etapa: e.target.value as Etapa }))}>{ETAPAS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
        <label className="campo"><span>Responsável</span><input value={f.dono_email} onChange={muda('dono_email')} disabled={!master} title={master ? '' : 'Só um administrador troca o responsável'} /></label>
        <label className="campo crm-largo"><span>Próximo passo</span><input value={f.prox_acao} onChange={muda('prox_acao')} placeholder="Ex.: enviar proposta revisada" /></label>
        <label className="campo"><span>Data do próximo passo</span><input type="date" value={f.prox_acao_em} onChange={muda('prox_acao_em')} /></label>
        <label className="campo crm-largo"><span>Observações</span><textarea rows={2} value={f.obs} onChange={muda('obs')} /></label>
        {o?.etapa === 'perdido' && <div className="crm-largo suave">Motivo da perda: <b>{o.motivo_perda}</b></div>}
        {o?.etapa === 'ganho' && <div className="crm-largo suave">Cadastro ligado: <b>{o.imob_id ?? '—'}</b> · ganho em {dataBr(o.ganho_em)}</div>}
      </fieldset>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
      {o && <Linha o={o} eu={eu} />}
    </Modal>
  );
}

function Linha({ o, eu }: { o: Oportunidade; eu: string }) {
  const r = useCarregar(() => Promise.all([crm.atividades(o.id), crm.historico(o.id)]), [o.id]);
  const [tipo, setTipo] = useState<'nota' | 'email' | 'ligacao' | 'reuniao'>('nota');
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  async function registrar() {
    setErro('');
    if (tipo === 'nota' && !texto.trim()) return setErro('Escreva a nota.');
    try { await crm.registrar(o.id, tipo, texto.trim(), eu); setTexto(''); r.recarregar(); } catch (e) { setErro(mensagemErro(e)); }
  }
  const ROT: Record<string, string> = { nota: 'Nota', email: 'E-mail enviado', ligacao: 'Ligação', reuniao: 'Reunião' };
  const itens = r.dados ? [
    ...r.dados[0].map((a) => ({ em: a.em, t: `${ROT[a.tipo] ?? a.tipo}${a.texto && a.texto !== 'E-mail enviado' ? `: ${a.texto}` : ''}`, por: a.autor_email })),
    ...r.dados[1].map((h) => ({ em: h.em, t: h.de ? `Etapa: ${ROTULO_ETAPA[h.de as Etapa] ?? h.de} → ${ROTULO_ETAPA[h.para as Etapa] ?? h.para}` : `Criada em ${ROTULO_ETAPA[h.para as Etapa] ?? h.para}`, por: h.por })),
  ].sort((a, b) => b.em.localeCompare(a.em)) : [];
  return (
    <section className="pilha-p" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <b>Linha do tempo</b>
      <div className="linha" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <label className="campo" style={{ margin: 0, flex: '0 1 160px' }}><span>Registrar</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>{Object.entries(ROT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
        <label className="campo" style={{ margin: 0, flex: '1 1 260px' }}><span>Texto</span><input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && registrar()} /></label>
        <button className="btn" onClick={registrar}>Registrar</button>
      </div>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
      {!r.dados ? <Carregando /> : itens.length === 0 ? <p className="suave pequeno">Nada registrado ainda.</p> : (
        <ul className="crm-tempo">
          {itens.slice(0, 80).map((x, i) => <li key={i}><span className="suave pequeno">{dataHoraBr(x.em)}{x.por ? ` · ${x.por.split('@')[0]}` : ''}</span><span>{x.t}</span></li>)}
        </ul>
      )}
    </section>
  );
}

/* ---------------- Fechamentos ---------------- */

function FecharGanho({ o, aoFechar, aoOk }: { o: Oportunidade; aoFechar: () => void; aoOk: () => void }) {
  const r = useCarregar(() => crm.imobiliarias(), []);
  const [modo, setModo] = useState<'novo' | 'existente'>(o.imob_id ? 'existente' : 'novo');
  const [imob, setImob] = useState(o.imob_id ?? '');
  const [filtro, setFiltro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const opcoes = (r.dados ?? []).filter((i) => !filtro || i.nome.toLowerCase().includes(filtro.toLowerCase())).slice(0, 200);
  async function ok() {
    setErro('');
    if (modo === 'existente' && !imob) return setErro('Escolha a imobiliária.');
    setSalvando(true);
    try { await crm.fecharGanho(o.id, modo === 'existente' ? imob : null); aoOk(); } catch (e) { setErro(mensagemErro(e)); setSalvando(false); }
  }
  return (
    <Modal titulo={`Fechado ganho · ${o.nome}`} aoFechar={aoFechar} largura={560}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-ok" disabled={salvando} onClick={ok}><Icone nome="ok" />{salvando ? 'Fechando…' : 'Fechar como ganho'}</button></>}>
      <p style={{ margin: 0 }}>O cliente fica ligado a um cadastro de imobiliária. A partir daí, o volume real da agenda aparece em <b>Estimado x realizado</b>, comparado com {o.vistorias_mes ?? '?'} vistorias/mês e ticket de {reais(o.ticket_estimado)}.</p>
      <label className="linha" style={{ gap: 8 }}><input type="radio" checked={modo === 'novo'} onChange={() => setModo('novo')} /><span>Criar cadastro novo com o nome “{o.nome}” (completar CNPJ, preços e acessos em Imobiliárias)</span></label>
      <label className="linha" style={{ gap: 8 }}><input type="radio" checked={modo === 'existente'} onChange={() => setModo('existente')} /><span>Ligar a uma imobiliária já cadastrada</span></label>
      {modo === 'existente' && (
        <div className="pilha-p">
          <input placeholder="Filtrar pelo nome" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          {!r.dados ? <Carregando /> : (
            <select size={7} value={imob} onChange={(e) => setImob(e.target.value)}>
              {opcoes.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
          )}
        </div>
      )}
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

function FecharPerdido({ o, aoFechar, aoOk }: { o: Oportunidade; aoFechar: () => void; aoOk: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function ok() {
    if (!motivo) return setErro('Escolha o motivo.');
    if (motivo === 'Outro' && !detalhe.trim()) return setErro('Descreva o motivo.');
    setSalvando(true);
    try {
      await crm.salvar(o.id, { etapa: 'perdido', motivo_perda: motivo === 'Outro' ? detalhe.trim() : motivo, ...(detalhe.trim() && motivo !== 'Outro' ? { obs: [o.obs, `Perda: ${detalhe.trim()}`].filter(Boolean).join('\n') } : {}) });
      aoOk();
    } catch (e) { setErro(mensagemErro(e)); setSalvando(false); }
  }
  return (
    <Modal titulo={`Fechado perdido · ${o.nome}`} aoFechar={aoFechar} largura={500}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-perigo" disabled={salvando} onClick={ok}>{salvando ? 'Salvando…' : 'Marcar como perdido'}</button></>}>
      <label className="campo"><span>Motivo *</span>
        <select value={motivo} onChange={(e) => setMotivo(e.target.value)}><option value="">Escolha</option>{MOTIVOS_PERDA.map((m) => <option key={m}>{m}</option>)}</select>
      </label>
      <label className="campo"><span>{motivo === 'Outro' ? 'Qual? *' : 'Detalhe (opcional)'}</span><input value={detalhe} onChange={(e) => setDetalhe(e.target.value)} /></label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

/* ---------------- Indicadores ---------------- */

function IndicadoresSemana() {
  const conta = useConta();
  const [de, setDe] = useState(() => inicioSemana(hojeIso()));
  const ate = somarDias(de, 6);
  const r = useCarregar(() => crm.indicadores(de, ate), [de]);
  const [metas, setMetas] = useState(false);
  if (r.erro && !r.dados) return <Erro erro={r.erro} tentar={r.recarregar} />;
  const d = r.dados;
  const nav = (
    <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
      <button className="btn" onClick={() => setDe(somarDias(de, -7))} aria-label="Semana anterior">‹</button>
      <b>Semana de {dataBr(de)} a {dataBr(ate)}</b>
      <button className="btn" onClick={() => setDe(somarDias(de, 7))} disabled={de >= inicioSemana(hojeIso())} aria-label="Próxima semana">›</button>
      <span className="cresce" />
      {conta.master && <button className="btn" onClick={() => setMetas(true)}><Icone nome="lapis" />Metas do mês</button>}
    </div>
  );
  if (!d) return <>{nav}<Carregando texto="Calculando os indicadores…" /></>;
  const mes = d.mes_ate_agora, sem = d.semana;
  const etapasFunil = ETAPAS.slice(0, 7).map(([k]) => k) as Exclude<Etapa, 'perdido'>[];
  const mesRot = new Date(`${d.mes}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
  return (
    <>
      {nav}
      <div className="crm-kpis">
        <Kpi rot="E-mails enviados" sem={sem.emails} mes={mes.emails} meta={d.meta.emails} mesRot={mesRot} />
        <Kpi rot="Reuniões realizadas" sem={sem.funil.reuniao_realizada} mes={mes.funil.reuniao_realizada} meta={d.meta.reunioes} mesRot={mesRot} />
        <Kpi rot="Clientes fechados" sem={sem.funil.ganho} mes={mes.funil.ganho} meta={d.meta.clientes} mesRot={mesRot} />
        <div className="card card-p crm-kpi">
          <span className="suave pequeno">Ciclo médio de venda</span>
          <b className="crm-num">{d.ciclo_medio_dias == null ? '—' : `${String(d.ciclo_medio_dias).replace('.', ',')} dias`}</b>
          <span className="suave pequeno">do cadastro ao ganho · {d.ganhos_ciclo} {d.ganhos_ciclo === 1 ? 'ganho' : 'ganhos'} em 180 dias</span>
        </div>
      </div>

      <div className="crm-kpis">
        <div className="card card-p crm-kpi">
          <span className="suave pequeno">Volume ativo de vistorias</span>
          <b className="crm-num">{d.vistorias_30d.toLocaleString('pt-BR')}</b>
          <span className="suave pequeno">agendadas nos últimos 30 dias</span>
        </div>
        <div className="card card-p crm-kpi">
          <span className="suave pequeno">Faturamento mensal recorrente</span>
          <b className="crm-num">{reais(d.faturamento_30d)}</b>
          <span className="suave pequeno">últimos 30 dias pela tabela de cada cliente; sem m² usa a menor faixa</span>
        </div>
        <div className={`card card-p crm-kpi ${d.maior_cliente.alerta ? 'crm-kpi-alerta' : ''}`}>
          <span className="suave pequeno">Concentração do maior cliente</span>
          <b className="crm-num">{d.maior_cliente.pct == null ? '—' : `${String(d.maior_cliente.pct).replace('.', ',')}%`}</b>
          <span className="pequeno">{d.maior_cliente.nome ?? '—'} · {d.maior_cliente.vistorias ?? 0} vistorias</span>
          <span className="pequeno">{d.maior_cliente.alerta ? <b>Acima do limite de 25%: dependência alta de um cliente.</b> : <span className="suave">Limite de alerta: 25% do volume</span>}</span>
        </div>
        <div className="card card-p crm-kpi">
          <span className="suave pequeno">Funil em aberto</span>
          <b className="crm-num">{d.abertas}</b>
          <span className="pequeno">{reais(d.pipeline_mensal)}/mês potencial · <span className={d.atrasadas ? 'crm-atrasado' : 'suave'}>{d.atrasadas} sem passo ou atrasadas</span></span>
        </div>
      </div>

      <div className="card">
        <div className="card-p"><b>Conversão por etapa</b><div className="suave pequeno">Oportunidades que chegaram a cada etapa no período (quem pulou etapas conta nas anteriores). Taxa = desta etapa ÷ etapa anterior.</div></div>
        <div style={{ overflowX: 'auto' }}>
          <table className="tabela">
            <thead><tr><th>Etapa</th><th className="crm-dir">Semana</th><th className="crm-dir">Taxa</th><th className="crm-dir">Mês até agora</th><th className="crm-dir">Taxa</th></tr></thead>
            <tbody>
              {etapasFunil.map((e, i) => {
                const ant = i > 0 ? etapasFunil[i - 1]! : null;
                const tx = (p: typeof sem) => (ant && p.funil[ant] > 0 ? `${Math.round((100 * p.funil[e]) / p.funil[ant])}%` : '—');
                return (
                  <tr key={e}><td>{ROTULO_ETAPA[e]}</td><td className="crm-dir">{sem.funil[e]}</td><td className="crm-dir suave">{tx(sem)}</td><td className="crm-dir">{mes.funil[e]}</td><td className="crm-dir suave">{tx(mes)}</td></tr>
                );
              })}
              <tr><td>Fechado perdido</td><td className="crm-dir">{sem.perdidos}</td><td /><td className="crm-dir">{mes.perdidos}</td><td /></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="crm-duas">
        <div className="card">
          <div className="card-p"><b>Últimas 8 semanas</b></div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tabela">
              <thead><tr><th>Semana</th><th>E-mails</th><th>Reuniões</th><th>Ganhos</th></tr></thead>
              <tbody>
                {d.semanas.map((s) => (
                  <tr key={s.inicio}>
                    <td>{dataBr(s.inicio)}</td>
                    <td><Barra v={s.emails} max={Math.max(...d.semanas.map((x) => x.emails), Math.ceil(d.meta.emails / 4.3))} meta={Math.ceil(d.meta.emails / 4.3)} /></td>
                    <td><Barra v={s.reunioes} max={Math.max(...d.semanas.map((x) => x.reunioes), Math.ceil(d.meta.reunioes / 4.3))} meta={Math.ceil(d.meta.reunioes / 4.3)} /></td>
                    <td><Barra v={s.ganhos} max={Math.max(...d.semanas.map((x) => x.ganhos), 1)} meta={1} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="suave pequeno card-p" style={{ paddingTop: 6 }}>A marca na barra é o ritmo semanal da meta (meta do mês ÷ 4,3).</p>
        </div>
        <div className="card card-p pilha-p">
          <b>Motivos de perda (90 dias)</b>
          {d.perdas_motivos.length === 0 ? <span className="suave pequeno">Nenhuma perda registrada.</span> : d.perdas_motivos.map((m) => (
            <div key={m.motivo} className="linha-entre"><span>{m.motivo}</span><b>{m.n}</b></div>
          ))}
        </div>
      </div>
      {metas && <EditarMetas mes={d.mes} atual={d.meta} aoFechar={() => setMetas(false)} aoOk={() => { setMetas(false); r.recarregar(); }} />}
    </>
  );
}

function Kpi({ rot, sem, mes, meta, mesRot }: { rot: string; sem: number; mes: number; meta: number; mesRot: string }) {
  const p = meta > 0 ? Math.min(100, Math.round((100 * mes) / meta)) : 0;
  return (
    <div className="card card-p crm-kpi">
      <span className="suave pequeno">{rot}</span>
      <b className="crm-num">{sem} <small className="suave">na semana</small></b>
      <div className="crm-meta" role="progressbar" aria-valuenow={mes} aria-valuemax={meta} aria-label={`${rot} no mês`}><div style={{ width: `${p}%` }} /></div>
      <span className="pequeno">{mes} de {meta} em {mesRot} ({p}%)</span>
    </div>
  );
}

function Barra({ v, max, meta }: { v: number; max: number; meta: number }) {
  const w = max > 0 ? (100 * v) / max : 0;
  const m = max > 0 ? Math.min(100, (100 * meta) / max) : 0;
  return (
    <div className="crm-barra" title={`${v} (ritmo da meta: ${meta})`}>
      <div className="crm-barra-v" style={{ width: `${w}%` }} />
      <div className="crm-barra-m" style={{ left: `${m}%` }} />
      <span>{v}</span>
    </div>
  );
}

function EditarMetas({ mes, atual, aoFechar, aoOk }: { mes: string; atual: { emails: number; reunioes: number; clientes: number }; aoFechar: () => void; aoOk: () => void }) {
  const [m, setM] = useState({ emails: String(atual.emails), reunioes: String(atual.reunioes), clientes: String(atual.clientes) });
  const [erro, setErro] = useState('');
  async function ok() {
    const v = { emails: Number(m.emails), reunioes: Number(m.reunioes), clientes: Number(m.clientes) };
    if (Object.values(v).some((x) => !Number.isInteger(x) || x < 0)) return setErro('Use números inteiros.');
    try { await crm.salvarMetas(mes, v); aoOk(); } catch (e) { setErro(mensagemErro(e)); }
  }
  return (
    <Modal titulo={`Metas de ${mes.split('-').reverse().join('/')}`} aoFechar={aoFechar} largura={420}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-primario" onClick={ok}>Salvar</button></>}>
      <label className="campo"><span>E-mails no mês</span><input inputMode="numeric" value={m.emails} onChange={(e) => setM({ ...m, emails: e.target.value })} /></label>
      <label className="campo"><span>Reuniões realizadas no mês</span><input inputMode="numeric" value={m.reunioes} onChange={(e) => setM({ ...m, reunioes: e.target.value })} /></label>
      <label className="campo"><span>Clientes fechados no mês</span><input inputMode="numeric" value={m.clientes} onChange={(e) => setM({ ...m, clientes: e.target.value })} /></label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

/* ---------------- Estimado x realizado ---------------- */

function EstimadoRealizadoTela() {
  const r = useCarregar(() => crm.estimadoRealizado(), []);
  if (r.erro && !r.dados) return <Erro erro={r.erro} tentar={r.recarregar} />;
  if (!r.dados) return <Carregando texto="Comparando com a agenda…" />;
  if (r.dados.length === 0) return <Vazio texto="Nenhum cliente fechado pelo CRM ainda. Ao marcar uma oportunidade como ganha, ela aparece aqui com o volume real da agenda." />;
  const tot = r.dados.reduce((s, x) => ({ est: s.est + x.fat_estimado, real: s.real + x.fat_30d }), { est: 0, real: 0 });
  return (
    <div className="card">
      <div className="card-p linha-entre" style={{ flexWrap: 'wrap', gap: 8 }}>
        <b>Clientes fechados: estimado x realizado</b>
        <span className="pequeno">Estimado {reais(tot.est)}/mês · Realizado (30 dias) {reais(tot.real)}</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="tabela">
          <thead><tr><th>Cliente</th><th>Ganho em</th><th className="crm-dir">Vist./mês est.</th><th className="crm-dir">Real 30 dias</th><th className="crm-dir">Média/mês 90 dias</th><th className="crm-dir">Aderência</th><th className="crm-dir">Ticket est.</th><th className="crm-dir">Ticket real</th><th className="crm-dir">Fat. est.</th><th className="crm-dir">Fat. 30 dias</th></tr></thead>
          <tbody>
            {r.dados.map((x) => (
              <tr key={x.conta_id}>
                <td><b>{x.nome}</b><div className="suave pequeno">{x.imob_id ?? 'sem cadastro'}</div></td>
                <td>{dataBr(x.ganho_em)}</td>
                <td className="crm-dir">{x.vist_estimadas ?? '—'}</td>
                <td className="crm-dir">{x.vist_30d}</td>
                <td className="crm-dir">{String(x.vist_mes_90d).replace('.', ',')}</td>
                <td className="crm-dir"><span className={`selo ${x.aderencia_pct == null ? '' : x.aderencia_pct >= 80 ? 'selo-verde' : x.aderencia_pct >= 50 ? 'selo-aviso' : 'selo-vermelho'}`}>{x.aderencia_pct == null ? '—' : `${x.aderencia_pct}%`}</span></td>
                <td className="crm-dir">{reais(x.ticket_estimado)}</td>
                <td className="crm-dir">{reais(x.ticket_real)}</td>
                <td className="crm-dir">{reais(x.fat_estimado)}</td>
                <td className="crm-dir">{reais(x.fat_30d)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="suave pequeno card-p" style={{ paddingTop: 6 }}>Volume real: agenda dos últimos 30 e 90 dias desse cadastro (inclui agendamentos com o nome da imobiliária). Aderência = real 30 dias ÷ estimado.</p>
    </div>
  );
}
