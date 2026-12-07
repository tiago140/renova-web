// Ficha da rescisão (Tiago, 05/12/2026): Andamento (saúde, etapas com responsável, participantes, linha do tempo),
// Ocorrências, Cálculo (extrato editável e PDF no papel timbrado da imobiliária), Documentos e Dados (contrato e garantia).
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useConta } from '../../conta';
import { sb } from '../../dados/supabase';
import { Topo } from '../../ui/Layout';
import { Icone } from '../../ui/Icone';
import { Carregando, Erro, Modal, Vazio, copiar, useAviso, useCarregar } from '../../ui/comum';
import { mensagemErro } from '../../util';
import { FiadorDaRescisao } from '../Rescisoes';
import { AcoesEtapa, Contas, Encerrar, EnviarDocumento, Mensagem, NotaClientesCard, SituacaoRescisao } from './Operacao';
import type { Rescisao } from '../../dados/tipos';
import {
  FAIXA, faixaVista, motivoFaixa, GARANTIA, ORIGEM, PAPEL, RESPONSAVEL, TIPOS_OCORRENCIA, abordagem, brl, carregarFicha, ddmm, difDias, estadoEtapa,
  etapaAtual, frasePrazo, totalCalculo, type Ficha as TFicha, type ItemCalculo, type Ocorrencia,
} from './dados';
import { Semaforo } from './Semaforo';
import './rescisoes.css';

const ABAS = [['andamento', 'Andamento'], ['ocorrencias', 'Ocorrências'], ['calculo', 'Cálculo'], ['documentos', 'Documentos'], ['dados', 'Dados']] as const;
type Aba = (typeof ABAS)[number][0];

export default function Ficha() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const aba = (ABAS.some(([k]) => k === params.get('aba')) ? params.get('aba') : 'andamento') as Aba;
  const f = useCarregar(() => carregarFicha(id), [id]);
  if (f.erro && !f.dados) return <Erro erro={f.erro} tentar={f.recarregar} />;
  if (!f.dados) return <Carregando />;
  const d = f.dados;
  const r = d.r;
  const abertas = d.ocorrencias.filter((o) => o.situacao !== 'resolvida').length;
  return (
    <>
      <Topo titulo={r.imovel} voltar={{ para: '/rescisoes', texto: 'Rescisões' }}
        sub={`Rescisão nº ${r.numero}${d.imob ? ' · ' + d.imob.nome : ''}${r.inq_nome ? ' · locatário ' + r.inq_nome : ''}`} />
      <div className="rs pilha">
        <SituacaoRescisao d={d} recarregar={f.recarregar} />
        <Resumo d={d} />
        <div className="linha" style={{ gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {r.status !== 'ativa' && <span className="selo">rescisão encerrada</span>}
          <Encerrar d={d} recarregar={f.recarregar} />
        </div>
        <div className="abas" role="tablist" aria-label="Rescisão">
          {ABAS.map(([k, t]) => (
            <button key={k} role="tab" aria-selected={aba === k} onClick={() => setParams(k === 'andamento' ? {} : { aba: k })}>
              {t}{k === 'ocorrencias' && abertas ? ` (${abertas})` : ''}
            </button>
          ))}
        </div>
        {aba === 'andamento' && <Andamento d={d} recarregar={f.recarregar} />}
        {aba === 'ocorrencias' && <Ocorrencias d={d} recarregar={f.recarregar} />}
        {aba === 'calculo' && <CalculoAba d={d} recarregar={f.recarregar} />}
        {aba === 'documentos' && <Documentos d={d} recarregar={f.recarregar} />}
        {aba === 'dados' && <Dados d={d} recarregar={f.recarregar} />}
      </div>
    </>
  );
}

function Resumo({ d }: { d: TFicha }) {
  const r = d.r;
  const faixa = faixaVista(d.saude, d.situacao); const puxou = motivoFaixa(d.saude, d.situacao);
  const [fx, cor] = FAIXA[faixa];
  const at = etapaAtual(d.etapas);
  const p = frasePrazo({ ...r, etapas: d.etapas });
  return (
    <div className="rs-resumo">
      <section className={`card rs-saude-card faixa-${faixa}`}>
        <div className="linha-entre">
          <h2>Saúde da rescisão</h2>
          <span className={`selo ${cor}`}>{fx}</span>
        </div>
        <div className="rs-farol">
          <Semaforo faixa={faixa} tam={132} />
          <div>
            <div className={`rs-farol-fx faixa-${faixa}`}>{fx}</div>
            {puxou && <div className="rs-farol-pq">{puxou}: pesa mais que a nota.</div>}
            <div className="rs-nota"><b>{d.saude.nota}</b><span>de 100 · quanto maior, mais chance de virar problema</span></div>
          </div>
        </div>
        <div className="rs-medidor" aria-hidden><span style={{ width: `${d.saude.nota}%` }} /><i style={{ left: '30%' }} /><i style={{ left: '60%' }} /></div>
        {d.saude.fatores.length ? (
          <ul className="rs-fatores">{d.saude.fatores.map((f) => <li key={f.fator}><span>{f.fator}</span><b>+{f.pontos}</b></li>)}</ul>
        ) : <p className="suave pequeno" style={{ margin: 0 }}>Nada pesando agora.</p>}
        <div className="rs-abordagem"><b>Melhor abordagem</b><p>{abordagem(d.saude, d.ocorrencias)}</p></div>
      </section>
      <section className="card rs-agora">
        <h2>Agora</h2>
        <div className="rs-agora-et">{at.e ? <>Etapa {at.i + 1} de {at.total}: <b>{at.e.nome}</b></> : <b>Todas as etapas concluídas</b>}</div>
        {at.e && <div className="suave pequeno">Responsável: {RESPONSAVEL[at.e.k] ?? '—'}</div>}
        <div className={`rs-prazo ${p.tom}`}>{p.texto}</div>
        <dl className="rs-dl">
          <dt>Aviso</dt><dd>{ddmm(r.data_aviso)}</dd>
          <dt>Desocupação prevista</dt><dd>{ddmm(r.data_limite)}</dd>
          <dt>Chaves</dt><dd>{r.chaves_em ? `entregues em ${ddmm(r.chaves_em)}` : 'com o locatário'}</dd>
          <dt>Vistoria de saída</dt><dd>{r.vistoria_em ? ddmm(r.vistoria_em) : r.agenda_id ? 'agendada' : 'não agendada'}</dd>
          <dt>Garantia</dt><dd>{r.garantia ? (GARANTIA as Record<string, string>)[r.garantia] ?? r.garantia : 'não informada'}</dd>
        </dl>
        {r.status === 'ativa' && !r.agenda_id && <Link className="btn btn-primario btn-p" to={`/rescisoes/${r.id}/agendar`}><Icone nome="agenda" tam={16} />Agendar vistoria de saída</Link>}
      </section>
    </div>
  );
}

const PAPEIS = [['inquilino', 'Locatário'], ['locador', 'Proprietário'], ['fiador', 'Fiador']] as const;

function Andamento({ d, recarregar }: { d: TFicha; recarregar: () => void }) {
  const aviso = useAviso();
  const [tudo, setTudo] = useState(false);
  const eventos = d.eventos.filter((e) => tudo || e.tipo !== 'acesso');
  return (
    <div className="rs-andamento">
      <section className="card">
        <h2>Etapas</h2>
        <ol className="rs-etapas">
          {d.etapas.map((e, i) => {
            const st = estadoEtapa(d.etapas, i);
            const dd = e.prazo ? difDias(e.prazo) : null;
            return (
              <li key={e.k} className={st}>
                <span className="rs-et-bola">{st === 'feita' ? '✓' : i + 1}</span>
                <div>
                  <div className="forte">{e.nome}</div>
                  <div className="suave pequeno">
                    {RESPONSAVEL[e.k] ?? '—'}
                    {e.feita_em ? (e.feita_em.startsWith('-') ? ' · feita' : ` · feita em ${ddmm(e.feita_em)}`) : e.prazo ? ` · até ${ddmm(e.prazo)}${st === 'atrasada' && dd != null ? ` · ${-dd} ${-dd === 1 ? 'dia' : 'dias'} de atraso` : ''}` : ''}
                  </div>
                  <AcoesEtapa d={d} e={e} idx={i} recarregar={recarregar} />
                </div>
              </li>
            );
          })}
        </ol>
      </section>
      <div className="pilha">
        <Mensagem d={d} recarregar={recarregar} />
        <section className="card">
          <h2>Participantes</h2>
          <table className="tabela rs-part">
            <thead><tr><th>Quem</th><th>Último acesso</th><th /></tr></thead>
            <tbody>
              {PAPEIS.filter(([k]) => k !== 'fiador' || d.r.fiador).map(([k, nome]) => {
                const u = d.acessos?.[k];
                const link = d.links?.[k as 'inquilino' | 'locador' | 'fiador'];
                const nomeP = k === 'inquilino' ? d.r.inq_nome : k === 'locador' ? d.r.loc_nome : d.r.fiador?.nome;
                return (
                  <tr key={k}>
                    <td><b>{nome}</b><div className="suave mini">{nomeP ?? '—'}</div></td>
                    <td className={!u || -difDias(u) > 5 ? 'rs-txt-aviso' : ''}>{u ? `${ddmm(u)} (${-difDias(u) === 0 ? 'hoje' : `há ${-difDias(u)} dias`})` : 'nunca abriu'}</td>
                    <td style={{ textAlign: 'right' }}>{link && <button className="btn btn-p" onClick={async () => { await copiar(link); aviso(`Link do ${nome.toLowerCase()} copiado.`); }}><Icone nome="copiar" tam={14} />Link</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="ajuda" style={{ marginBottom: 0 }}>Cada parte entra no link com o próprio CPF. Os avisos de cada etapa saem por e-mail sozinhos.</p>
        </section>
        <Contas d={d} recarregar={recarregar} />
        <NotaClientesCard d={d} />
        <section className="card">
          <div className="linha-entre"><h2>Linha do tempo</h2>
            <label className="pequeno"><input type="checkbox" checked={tudo} onChange={(e) => setTudo(e.target.checked)} /> mostrar acessos</label></div>
          {!eventos.length ? <p className="suave">Nada registrado ainda.</p> : (
            <ul className="rs-tempo">
              {eventos.slice(0, 80).map((e) => (
                <li key={e.id} className={`ev-${e.tipo}`}>
                  <span className="rs-tempo-quando">{new Date(e.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                  <div>
                    <b>{PAPEL[e.autor_tipo] ?? e.autor_tipo}</b>{e.interno && <span className="selo" style={{ marginLeft: 6 }}>interno</span>}
                    <div className="rs-tempo-tx">{e.tipo === 'acesso' ? 'Abriu o link' : e.texto ?? e.tipo}{e.anexos ? ` · ${e.anexos} anexo(s)` : ''}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Ocorrencias({ d, recarregar }: { d: TFicha; recarregar: () => void }) {
  const [nova, setNova] = useState(false);
  const [resp, setResp] = useState<Ocorrencia | null>(null);
  return (
    <div className="pilha">
      <div className="linha-entre">
        <p className="ajuda" style={{ margin: 0 }}>Registre aqui toda reclamação ou problema da rescisão. O tipo define a gravidade, quem responde e o prazo; ocorrência aberta pesa na nota de saúde.</p>
        <button className="btn btn-primario" onClick={() => setNova(true)}><Icone nome="mais" tam={16} />Abrir ocorrência</button>
      </div>
      {!d.ocorrencias.length ? <div className="card"><Vazio texto="Nenhuma ocorrência nesta rescisão." icone="ok" /></div> : d.ocorrencias.map((o) => {
        const t = TIPOS_OCORRENCIA[o.tipo] ?? TIPOS_OCORRENCIA.outro;
        const horas = Math.round((new Date(o.prazo).getTime() - Date.now()) / 3600000);
        return (
          <section key={o.id} className={`card rs-oc g-${o.gravidade} ${o.situacao}`}>
            <div className="linha-entre">
              <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className={`selo ${o.gravidade === 'alta' ? 'selo-vermelho' : o.gravidade === 'media' ? 'selo-laranja' : ''}`}>{o.gravidade === 'media' ? 'média' : o.gravidade}</span>
                <b>{t.nome}</b><span className="suave pequeno">· de {ORIGEM[o.origem] ?? o.origem} · {ddmm(o.criada_em)}</span>
                {o.visivel_partes && <span className="selo selo-azul">visível às partes</span>}
              </div>
              <span className={`selo ${o.situacao === 'resolvida' ? 'selo-verde' : o.situacao === 'respondida' ? 'selo-azul' : ''}`}>{o.situacao}</span>
            </div>
            {o.item_laudo && <div className="pequeno"><b>Item:</b> {o.item_laudo}</div>}
            <p style={{ margin: '6px 0' }}>{o.descricao}</p>
            <div className="suave pequeno">Responde: {o.responsavel === 'renova' ? 'Renova' : o.responsavel === 'imobiliaria' ? 'Imobiliária' : 'Renova e imobiliária'}
              {o.situacao !== 'resolvida' && <> · <span className={horas < 0 ? 'rs-txt-ruim' : ''}>{horas < 0 ? `prazo vencido há ${-horas}h` : `prazo em ${horas}h (${ddmm(o.prazo)})`}</span></>}</div>
            {o.respostas?.length > 0 && <ul className="rs-resps">{o.respostas.map((x, i) => <li key={i}><b>{x.quem === 'renova' ? 'Renova' : 'Imobiliária'}</b> · {ddmm(x.em)}: {x.texto}</li>)}</ul>}
            {o.situacao !== 'resolvida' && (
              <>
                <div className="rs-abordagem"><b>Como abordar</b><p>{t.abordagem}</p></div>
                <div className="linha" style={{ gap: 6 }}><button className="btn btn-p" onClick={() => setResp(o)}>Responder ou resolver</button></div>
              </>
            )}
          </section>
        );
      })}
      {nova && <NovaOcorrencia rid={d.r.id} aoFechar={(ok) => { setNova(false); if (ok) recarregar(); }} />}
      {resp && <ResponderOcorrencia o={resp} aoFechar={(ok) => { setResp(null); if (ok) recarregar(); }} />}
    </div>
  );
}

function NovaOcorrencia({ rid, aoFechar }: { rid: string; aoFechar: (ok: boolean) => void }) {
  const aviso = useAviso();
  const [tipo, setTipo] = useState('vistoria');
  const [origem, setOrigem] = useState('locatario');
  const [item, setItem] = useState('');
  const [desc, setDesc] = useState('');
  const [vis, setVis] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const t = TIPOS_OCORRENCIA[tipo];
  async function salvar() {
    if (!desc.trim()) return setErro('Descreva o que aconteceu.');
    setSalvando(true); setErro('');
    const x = await sb().rpc('rv_resc_ocorrencia_abrir', { p_rid: rid, p_tipo: tipo, p_origem: origem, p_descricao: desc.trim(), p_item: item.trim() || null, p_visivel: vis });
    setSalvando(false);
    if (x.error) return setErro(mensagemErro(x.error));
    aviso('Ocorrência aberta.'); aoFechar(true);
  }
  return (
    <Modal titulo="Abrir ocorrência" aoFechar={() => aoFechar(false)} largura={560} sujo={!!desc}
      rodape={<><span className="cresce" /><button className="btn" onClick={() => aoFechar(false)}>Cancelar</button><button className="btn btn-primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Abrir ocorrência'}</button></>}>
      <div className="pilha">
        <label className="campo"><span>Tipo</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>{Object.entries(TIPOS_OCORRENCIA).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></label>
        <div className="aviso aviso-info"><Icone nome="info" /><span>Gravidade <b>{t.gravidade === 'media' ? 'média' : t.gravidade}</b> · responde <b>{t.resp}</b> · prazo de <b>{t.horas}h</b>.</span></div>
        <label className="campo"><span>Quem reclamou</span>
          <select value={origem} onChange={(e) => setOrigem(e.target.value)}>{Object.entries(ORIGEM).filter(([k]) => k !== 'sistema').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {(tipo === 'vistoria' || tipo === 'dano') && <label className="campo"><span>Item da vistoria (opcional)</span><input value={item} onChange={(e) => setItem(e.target.value)} placeholder="Ex.: Sala · Paredes" /></label>}
        <label className="campo"><span>O que aconteceu</span><textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <label className="pequeno"><input type="checkbox" checked={vis} onChange={(e) => setVis(e.target.checked)} /> As partes veem esta ocorrência no link</label>
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
      </div>
    </Modal>
  );
}

function ResponderOcorrencia({ o, aoFechar }: { o: Ocorrencia; aoFechar: (ok: boolean) => void }) {
  const aviso = useAviso();
  const [txt, setTxt] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar(resolver: boolean) {
    if (!txt.trim() && !resolver) return setErro('Escreva a resposta.');
    setSalvando(true); setErro('');
    const x = await sb().rpc('rv_resc_ocorrencia_responder', { p_id: o.id, p_texto: txt.trim(), p_resolver: resolver });
    setSalvando(false);
    if (x.error) return setErro(mensagemErro(x.error));
    aviso(resolver ? 'Ocorrência resolvida.' : 'Resposta registrada.'); aoFechar(true);
  }
  return (
    <Modal titulo="Responder ocorrência" aoFechar={() => aoFechar(false)} largura={520} sujo={!!txt}
      rodape={<><span className="cresce" /><button className="btn" disabled={salvando} onClick={() => salvar(false)}>Só responder</button><button className="btn btn-primario" disabled={salvando} onClick={() => salvar(true)}>Responder e resolver</button></>}>
      <div className="pilha">
        <p className="suave" style={{ margin: 0 }}>{o.descricao}</p>
        <label className="campo"><span>Resposta</span><textarea rows={4} value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
      </div>
    </Modal>
  );
}

function CalculoAba({ d, recarregar }: { d: TFicha; recarregar: () => void }) {
  const aviso = useAviso();
  const conta = useConta();
  const calc = d.r.calculo ?? {};
  const [itens, setItens] = useState<ItemCalculo[]>(calc.itens ?? []);
  const [obs, setObs] = useState(calc.obs ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => { setItens(d.r.calculo?.itens ?? []); setObs(d.r.calculo?.obs ?? ''); }, [d.r.calculo]);
  const t = totalCalculo(itens);
  const mudou = JSON.stringify(itens) !== JSON.stringify(calc.itens ?? []) || obs !== (calc.obs ?? '');
  const set = (i: number, p: Partial<ItemCalculo>) => setItens(itens.map((x, j) => (j === i ? { ...x, ...p } : x)));

  async function salvar(publicar?: boolean) {
    setSalvando(true); setErro('');
    try {
      const eu = (await sb().auth.getUser()).data.user?.email ?? (conta.gestor ? 'renova' : 'imobiliaria');
      const limpos = itens.filter((i) => i.desc.trim()).map((i) => ({ desc: i.desc.trim(), tipo: i.tipo, valor: Math.round((Number(i.valor) || 0) * 100) / 100 }));
      const versoes = [...(calc.versoes ?? []), ...(calc.itens?.length ? [{ em: new Date().toISOString(), por: eu, itens: calc.itens }] : [])].slice(-10);
      const novo = { ...calc, itens: limpos, obs, versoes,
        ...(publicar === true ? { publicado: true, publicado_em: new Date().toISOString() } : publicar === false ? { publicado: false } : {}) };
      const x = await sb().from('portal_rescisoes').update({ calculo: novo }).eq('id', d.r.id);
      if (x.error) throw x.error;
      aviso(publicar === true ? 'Cálculo publicado no link das partes.' : publicar === false ? 'Cálculo tirado do link.' : 'Cálculo salvo.');
      recarregar();
    } catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }

  return (
    <div className="rs-calc">
      <section className="card pilha">
        <div className="linha-entre">
          <h2>Extrato do acerto</h2>
          {calc.publicado ? <span className="selo selo-verde">publicado em {ddmm(calc.publicado_em)}</span> : <span className="selo">rascunho</span>}
        </div>
        <div className="tabela-rolagem">
          <table className="tabela rs-extrato">
            <thead><tr><th>Descrição</th><th>Locatário</th><th style={{ textAlign: 'right' }}>Valor</th><th /></tr></thead>
            <tbody>
              {itens.map((it, i) => (
                <tr key={i}>
                  <td><input value={it.desc} onChange={(e) => set(i, { desc: e.target.value })} placeholder="Ex.: Aluguel proporcional (12 dias)" /></td>
                  <td><select value={it.tipo} onChange={(e) => set(i, { tipo: e.target.value as ItemCalculo['tipo'] })}><option value="debito">Paga</option><option value="credito">Recebe</option></select></td>
                  <td><input className="rs-valor" type="number" step="0.01" min="0" value={Number.isFinite(it.valor) ? it.valor : ''} onChange={(e) => set(i, { valor: e.target.value === '' ? 0 : Number(e.target.value) })} /></td>
                  <td><button className="btn btn-p btn-fantasma" aria-label="Remover linha" onClick={() => setItens(itens.filter((_, j) => j !== i))}><Icone nome="lixo" tam={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-p" onClick={() => setItens([...itens, { desc: '', tipo: 'debito', valor: 0 }])}><Icone nome="mais" tam={14} />Linha</button>
          {['Aluguel proporcional', 'Condomínio proporcional', 'IPTU proporcional', 'Multa rescisória proporcional', 'Reparos (orçamento)', 'Contas em aberto'].filter((s) => !itens.some((i) => i.desc === s)).map((s) => (
            <button key={s} className="btn btn-p btn-fantasma" onClick={() => setItens([...itens, { desc: s, tipo: 'debito', valor: 0 }])}>+ {s}</button>
          ))}
          {d.r.garantia === 'caucao' && !itens.some((i) => /cau[cç][aã]o/i.test(i.desc)) && <button className="btn btn-p btn-fantasma" onClick={() => setItens([...itens, { desc: 'Caução (devolução)', tipo: 'credito', valor: 0 }])}>+ Caução (devolução)</button>}
        </div>
        <label className="campo"><span>Observação para as partes</span><textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-primario" disabled={salvando || !mudou} onClick={() => salvar()}>Salvar</button>
          {calc.publicado
            ? <button className="btn" disabled={salvando} onClick={() => salvar(false)}>Tirar do link</button>
            : <button className="btn" disabled={salvando || !itens.length} onClick={() => salvar(true)}>Salvar e publicar no link</button>}
          <Link className="btn" to={`/rescisoes/${d.r.id}/calculo`} target="_blank"><Icone nome="imprimir" tam={16} />PDF no papel timbrado</Link>
        </div>
        <p className="ajuda" style={{ margin: 0 }}>O acerto mostra só o saldo. Nenhum boleto ou cobrança é emitido por aqui. Ao publicar, as partes recebem o aviso por e-mail.</p>
      </section>
      <aside className="pilha">
        <section className="card rs-saldo">
          <div className="suave pequeno">Locatário paga</div><div>{brl(t.deb)}</div>
          <div className="suave pequeno">Locatário recebe</div><div>{brl(t.cre)}</div>
          <div className="rs-saldo-final"><span>{t.saldo >= 0 ? 'Saldo a pagar pelo locatário' : 'Saldo a devolver ao locatário'}</span><b>{brl(Math.abs(t.saldo))}</b></div>
        </section>
        <section className="card">
          <h2>Base do contrato</h2>
          <dl className="rs-dl">
            <dt>Aluguel</dt><dd>{brl(d.r.aluguel)}</dd>
            <dt>Condomínio</dt><dd>{brl(d.r.condominio)}</dd>
            <dt>IPTU anual</dt><dd>{brl(d.r.iptu_anual)}</dd>
            <dt>Início</dt><dd>{d.r.contrato_inicio ? ddmm(d.r.contrato_inicio) + '/' + d.r.contrato_inicio.slice(0, 4) : '—'}</dd>
            <dt>Prazo</dt><dd>{d.r.contrato_meses ? `${d.r.contrato_meses} meses` : '—'}</dd>
            <dt>Multa</dt><dd>{d.r.multa_alugueis != null ? `${d.r.multa_alugueis} aluguéis` : '—'}</dd>
            <dt>Contas</dt><dd>{d.r.contas?.length ? `${d.r.contas.filter((c) => c.status === 'ok').length} de ${d.r.contas.length} quitadas` : '—'}</dd>
          </dl>
          {!d.r.aluguel && <p className="ajuda">Preencha o contrato na aba Dados. O cálculo automático (proporcionais e multa) entra depois que as regras forem aprovadas.</p>}
        </section>
        {(calc.versoes?.length ?? 0) > 0 && (
          <section className="card"><h2>Versões anteriores</h2>
            <ul className="rs-versoes">{[...(calc.versoes ?? [])].reverse().map((v, i) => <li key={i}>{ddmm(v.em)} · {v.por} · {brl(totalCalculo(v.itens).saldo)}</li>)}</ul></section>
        )}
      </aside>
    </div>
  );
}

const CAT_DOC: Record<string, string> = { vist_entrada: 'Vistoria de entrada', vist_saida: 'Vistoria de saída', apolice: 'Apólice do seguro', contrato: 'Contrato', termo: 'Termo', comprovante: 'Comprovante', orcamento: 'Orçamento', outro: 'Outro' };

function Documentos({ d, recarregar }: { d: TFicha; recarregar: () => void }) {
  const [erro, setErro] = useState('');
  const esperados = useMemo(() => ['vist_entrada', 'contrato', ...(d.r.garantia === 'fianca' ? ['apolice'] : [])], [d.r.garantia]);
  async function abrir(id: string) {
    setErro('');
    const x = await sb().from('portal_resc_docs').select('path').eq('id', id).single();
    if (x.error || !x.data?.path) return setErro('Não foi possível abrir o documento.');
    const u = await sb().storage.from('rescisoes').createSignedUrl(x.data.path as string, 300);
    if (u.error) return setErro(mensagemErro(u.error));
    window.open(u.data.signedUrl, '_blank', 'noopener');
  }
  return (
    <div className="pilha">
      <section className="card">
        <h2>O que precisa estar aqui</h2>
        <ul className="rs-check">{esperados.map((k) => { const tem = d.docs.some((x) => x.categoria === k); return <li key={k} className={tem ? 'ok' : ''}><span>{tem ? '✓' : '!'}</span>{CAT_DOC[k] ?? k}{!tem && <span className="suave"> · falta</span>}</li>; })}</ul>
      </section>
      <section className="card">
        <div className="linha-entre" style={{ flexWrap: 'wrap', gap: 8 }}><h2>Documentos ({d.docs.length})</h2>{d.r.status === 'ativa' && <EnviarDocumento rid={d.r.id} aoEnviar={recarregar} />}</div>
        {!d.docs.length ? <p className="suave">Nenhum documento anexado.</p> : (
          <table className="tabela"><thead><tr><th>Documento</th><th>Tipo</th><th>Enviado</th><th>Partes veem</th><th /></tr></thead>
            <tbody>{d.docs.map((x) => (
              <tr key={x.id}><td>{x.nome}</td><td>{CAT_DOC[x.categoria] ?? x.categoria}</td><td>{ddmm(x.criado_em)}</td><td>{x.partes_veem ? 'sim' : 'não'}</td>
                <td style={{ textAlign: 'right' }}><button className="btn btn-p" onClick={() => abrir(x.id)}>Abrir</button></td></tr>
            ))}</tbody></table>
        )}
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
        <p className="ajuda" style={{ marginBottom: 0 }}>Termos assinados: {d.termos.filter((t) => t.assinado_em).length} de {d.termos.length}.</p>
      </section>
    </div>
  );
}

function Dados({ d, recarregar }: { d: TFicha; recarregar: () => void }) {
  const aviso = useAviso();
  const r = d.r;
  const [f, setF] = useState({
    contrato_inicio: r.contrato_inicio ?? '', contrato_meses: r.contrato_meses?.toString() ?? '', aluguel: r.aluguel?.toString() ?? '',
    condominio: r.condominio?.toString() ?? '', iptu_anual: r.iptu_anual?.toString() ?? '', vencimento_dia: r.vencimento_dia?.toString() ?? '',
    multa_alugueis: r.multa_alugueis?.toString() ?? '3', garantia: r.garantia ?? '',
  });
  const [gd, setGd] = useState<Record<string, string>>(r.garantia_dados ?? {});
  const [fiador, setFiador] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true); setErro('');
    const x = await sb().rpc('rv_resc_contrato_salvar', { p_rid: r.id, p_dados: { ...f, garantia_dados: gd } });
    setSalvando(false);
    if (x.error) return setErro(mensagemErro(x.error));
    aviso('Contrato e garantia salvos.'); recarregar();
  }
  const c = (k: keyof typeof f, rot: string, tipo = 'text', extra?: Record<string, string>) => (
    <label className="campo"><span>{rot}</span><input type={tipo} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></label>
  );
  const prontos = [f.contrato_inicio, f.aluguel, f.garantia, f.multa_alugueis].filter(Boolean).length;
  return (
    <div className="pilha">
      <section className="card pilha">
        <div className="linha-entre"><h2>Contrato</h2><span className={`selo ${prontos === 4 ? 'selo-verde' : 'selo-laranja'}`}>{prontos === 4 ? 'pronto para o cálculo' : `${prontos} de 4 para o cálculo`}</span></div>
        <div className="rs-grade">
          {c('contrato_inicio', 'Início do contrato', 'date')}
          {c('contrato_meses', 'Prazo (meses)', 'number', { min: '1' })}
          {c('aluguel', 'Aluguel (R$)', 'number', { step: '0.01' })}
          {c('condominio', 'Condomínio (R$)', 'number', { step: '0.01' })}
          {c('iptu_anual', 'IPTU anual (R$)', 'number', { step: '0.01' })}
          {c('vencimento_dia', 'Dia do vencimento', 'number', { min: '1', max: '31' })}
          {c('multa_alugueis', 'Multa (nº de aluguéis)', 'number', { step: '0.5', min: '0' })}
        </div>
      </section>
      <section className="card pilha">
        <h2>Garantia</h2>
        <div className="rs-garantias">{Object.entries(GARANTIA as Record<string, string>).map(([k, v]) => <button key={k} aria-pressed={f.garantia === k} className="btn btn-p" onClick={() => setF({ ...f, garantia: k })}>{v}</button>)}</div>
        {f.garantia === 'fianca' && <div className="rs-grade">
          <label className="campo"><span>Seguradora</span><input value={gd.seguradora ?? ''} onChange={(e) => setGd({ ...gd, seguradora: e.target.value })} /></label>
          <label className="campo"><span>Nº da apólice</span><input value={gd.apolice ?? ''} onChange={(e) => setGd({ ...gd, apolice: e.target.value })} /></label>
          <label className="campo"><span>Corretora</span><input value={gd.corretora ?? ''} onChange={(e) => setGd({ ...gd, corretora: e.target.value })} /></label></div>}
        {f.garantia === 'caucao' && <div className="rs-grade"><label className="campo"><span>Valor da caução (R$)</span><input type="number" step="0.01" value={gd.valor ?? ''} onChange={(e) => setGd({ ...gd, valor: e.target.value })} /></label></div>}
        {(f.garantia === 'titulo' || f.garantia === 'garantidora') && <div className="rs-grade"><label className="campo"><span>{f.garantia === 'titulo' ? 'Emissor do título' : 'Garantidora'}</span><input value={gd.empresa ?? ''} onChange={(e) => setGd({ ...gd, empresa: e.target.value })} /></label></div>}
        {f.garantia === 'fiador' && <div className="linha" style={{ gap: 8 }}><span>{r.fiador?.nome ? <>Fiador: <b>{r.fiador.nome}</b></> : 'Nenhum fiador cadastrado.'}</span><button className="btn btn-p" onClick={() => setFiador(true)}>{r.fiador?.nome ? 'Editar fiador' : 'Cadastrar fiador'}</button></div>}
      </section>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
      <div><button className="btn btn-primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar contrato e garantia'}</button></div>
      {r.fiador?.nome && f.garantia !== 'fiador' && <p className="ajuda">Fiador cadastrado: {r.fiador.nome}. <button className="btn btn-p btn-fantasma" onClick={() => setFiador(true)}>Editar</button></p>}
      {fiador && <FiadorDaRescisao r={r as unknown as Rescisao} aoFechar={() => { setFiador(false); recarregar(); }} />}
    </div>
  );
}
