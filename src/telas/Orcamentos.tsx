// Pré-orçamentos (equipe Renova) — Tiago 06/11/2026.
// Três origens: o pedido do inquilino (fotos enviadas com o termo, pelo link da rescisão), a vistoria de saída (itens
// com reparo) e o manual. Preço pela tabela da Fixin (rv_fixin_precos). O master revisa e envia ao inquilino, que vê
// no link dele. Banco: backend/supabase/sql/orcamento_devolucao.sql · fotos: função devolucao (acao "fotos").
// Fixin (07/11/2026): o pedido do inquilino vai sozinho para o App Fixin; o orçamento pronto lá volta como pré-orçamento
// enviado ao inquilino (cron a cada 10 min, ou "Atualizar da Fixin"). SQL: rescisao_whatsapp_fixin.sql.
import { useEffect, useMemo, useState } from 'react';
import { sb } from '../dados/supabase';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, Vazio, useAviso, useCarregar } from '../ui/comum';
import { dataBr, mensagemErro } from '../util';
import { pdfDoLaudo } from '../externo/laudoWebApi';

interface Fixin { id?: string; numero?: string | number; status?: string; status_txt?: string; total?: number | null; pdf_url?: string | null; erro?: string }
interface Pedido { id: string; rescisao_id: string; numero: number; imovel: string; imobiliaria: string | null; nome: string | null; texto: string | null; fotos: number; situacao: string; criado_em: string; termo_aceito_em: string; apagar_em: string; termo_versao?: string; fixin?: Fixin | null }
interface RescisaoAtiva { id: string; numero: number; imovel: string; imobiliaria: string | null; status: string; agenda_id: string | null; vistoria_saida: string | null }
interface Linha { ambiente: string; item: string; descricao?: string | null; entrada?: string | null; servico: string; unidade: string; qtd: number; valor_unit: number | null; total: number | null;
  /** Ligação com o laudo de saída e o parecer (30/11/2026): item, classificação que vale e quem responde. */
  item_id?: string | null; classificacao?: string | null; responsavel?: 'locatario' | 'locador' | 'verificar' | 'nao_cobravel'; cobravel?: boolean }
interface PreOrc { id: string; rescisao_id: string | null; pedido_id: string | null; vistoria_id: string | null; origem: 'pedido' | 'saida' | 'pre_saida' | 'manual'; itens: Linha[]; total: number; obs: string | null; situacao: 'rascunho' | 'enviado'; enviado_em: string | null; criado_em: string }
interface Preco { id: string; servico: string; unidade: string; valor: number | null; obs: string | null; ativo: boolean }
interface Dados { pedidos: Pedido[]; rescisoes: RescisaoAtiva[]; pre_orcamentos: PreOrc[] }

const brl = (v: number | null | undefined) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const totalDe = (ls: Linha[]) => ls.reduce((t, l) => t + (l.total ?? 0), 0);
const ORIGEM = { pedido: 'Pedido do inquilino', saida: 'Vistoria de saída', pre_saida: 'Pré-saída', manual: 'Manual' } as const;

async function carregar(): Promise<Dados> {
  const r = await sb().rpc('rv_orcamentos_painel');
  if (r.error) throw r.error;
  return r.data as Dados;
}

export default function Orcamentos() {
  const d = useCarregar(carregar, []);
  const precos = useCarregar(async () => {
    const r = await sb().from('rv_fixin_precos').select('*').order('servico');
    if (r.error) throw r.error;
    return r.data as Preco[];
  }, []);
  const [aba, setAba] = useState<'pedidos' | 'rescisoes' | 'precos'>('pedidos');
  const [aberto, setAberto] = useState<{ resc: { id: string; numero: number; imovel: string }; pedido?: Pedido; pre?: PreOrc; vistoria?: string | null } | null>(null);
  const [fx, setFx] = useState<string | null>(null);
  const aviso = useAviso();
  // Parecer comparativo da saída desta rescisão (30/11/2026): o mesmo PDF do menu de versões do laudo.
  const [parecerDe, setParecerDe] = useState<string | null>(null);
  async function abrirParecer(rid: string, vistoriaId: string) {
    setParecerDe(rid);
    try {
      const r = await pdfDoLaudo({ vistoriaId }, false, 'parecer');
      window.open(r.url, '_blank', 'noopener');
    } catch (e) { aviso(mensagemErro(e), true); } finally { setParecerDe(null); }
  }
  async function fixin(acao: 'fixin_sincronizar' | 'fixin_pedir', pedido_id?: string) {
    setFx(pedido_id ?? 'todos');
    try {
      const r = await sb().functions.invoke('devolucao', { body: { acao, pedido_id } });
      const j = r.data as { ok?: boolean; motivo?: string; enviados?: number; fixin?: Fixin } | null;
      if (r.error || !j?.ok) throw new Error(j?.motivo ?? r.error?.message ?? 'A Fixin não respondeu.');
      aviso(acao === 'fixin_pedir' ? (j.fixin?.erro ? `Fixin: ${j.fixin.erro}` : `Enviado à Fixin (nº ${j.fixin?.numero ?? '—'}).`)
        : j.enviados ? `${j.enviados} orçamento(s) da Fixin enviado(s) ao inquilino.` : 'Nada novo na Fixin.');
      d.recarregar();
    } catch (e) { aviso(mensagemErro(e)); } finally { setFx(null); }
  }

  if (d.erro && !d.dados) return <Erro erro={d.erro} tentar={d.recarregar} />;
  if (!d.dados) return <Carregando />;
  const { pedidos, rescisoes, pre_orcamentos } = d.dados;
  const preDe = (rid: string) => pre_orcamentos.filter((o) => o.rescisao_id === rid);

  if (aberto) {
    return <Editor dados={aberto} precos={precos.dados ?? []} aoVoltar={() => { setAberto(null); d.recarregar(); }} />;
  }
  const semPreco = (precos.dados ?? []).filter((p) => p.ativo && p.valor == null).length;

  return (
    <>
      <Topo titulo="Pré-orçamentos" sub="Pedidos do inquilino (vão direto para o App Fixin), saídas com reparo e a tabela de preços" />
      <div className="linha" style={{ marginBottom: 8 }}><button className="btn" disabled={fx !== null} onClick={() => void fixin('fixin_sincronizar')}><Icone nome="refazer" tam={14} />{fx === 'todos' ? 'Consultando a Fixin…' : 'Atualizar da Fixin'}</button>
        <span className="suave pequeno">O orçamento feito no App Fixin volta sozinho a cada 10 minutos e vai para o inquilino.</span></div>
      <div className="linha" role="tablist" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        {([['pedidos', `Pedidos do inquilino (${pedidos.filter((p) => p.situacao === 'recebido').length})`], ['rescisoes', 'Rescisões ativas'], ['precos', `Tabela de preços${semPreco ? ` · ${semPreco} sem valor` : ''}`]] as const).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={aba === k} className={`btn${aba === k ? ' btn-primario' : ''}`} onClick={() => setAba(k)}>{t}</button>
        ))}
      </div>

      {aba === 'pedidos' && (pedidos.length === 0 ? <Vazio texto="Nenhum pedido de orçamento do inquilino ainda." icone="foto" /> : (
        <div className="pilha">
          {pedidos.map((p) => (
            <section key={p.id} className="card">
              <div className="linha-entre" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div className="forte">{p.imovel}</div>
                  <div className="suave pequeno">Rescisão nº {p.numero}{p.imobiliaria ? ` · ${p.imobiliaria}` : ''} · {p.nome ?? 'inquilino'} · {dataBr(p.criado_em)} · {p.fotos} foto(s)</div>
                  {p.texto && <p style={{ margin: '6px 0 0' }}>{p.texto}</p>}
                  <div className="suave pequeno" style={{ marginTop: 4 }}><Icone nome="cadeado" tam={12} /> Termo aceito em {dataBr(p.termo_aceito_em)} · só para o orçamento · fotos apagadas em {dataBr(p.apagar_em)}</div>
                  {p.fixin && (p.fixin.erro
                    ? <div className="pequeno" style={{ marginTop: 4, color: 'var(--perigo, #A63A2D)' }}>Não foi para a Fixin: {p.fixin.erro}</div>
                    : <div className="pequeno" style={{ marginTop: 4 }}>Fixin nº {String(p.fixin.numero ?? '—')} · {p.fixin.status_txt ?? 'recebido'}{p.fixin.total != null ? ` · ${brl(p.fixin.total)}` : ''}{p.fixin.pdf_url ? <> · <a href={p.fixin.pdf_url} target="_blank" rel="noopener noreferrer">PDF</a></> : null}</div>)}
                </div>
                <div className="linha">
                  <span className={`selo ${p.situacao === 'enviado' ? 'selo-verde' : p.situacao === 'recebido' ? 'selo-laranja' : 'selo-azul'}`}>{p.situacao === 'recebido' ? (p.fixin?.id ? 'Na Fixin' : 'A orçar') : p.situacao === 'orcado' ? 'Rascunho' : 'Enviado'}</span>
                  {p.situacao !== 'enviado' && (!p.fixin?.id) && (p.termo_versao ?? '') >= 'orcamento-2026-11-07' && (
                    <button className="btn" disabled={fx !== null} onClick={() => void fixin('fixin_pedir', p.id)}>{fx === p.id ? 'Enviando…' : 'Mandar para a Fixin'}</button>)}
                  <button className="btn btn-primario" onClick={() => setAberto({ resc: { id: p.rescisao_id, numero: p.numero, imovel: p.imovel }, pedido: p,
                    pre: pre_orcamentos.find((o) => o.pedido_id === p.id) })}>{p.situacao === 'recebido' ? 'Orçar' : 'Abrir'}</button>
                </div>
              </div>
            </section>
          ))}
        </div>
      ))}

      {aba === 'rescisoes' && (rescisoes.length === 0 ? <Vazio texto="Nenhuma rescisão ativa." icone="chave" /> : (
        <div className="pilha">
          {rescisoes.map((r) => (
            <section key={r.id} className="card linha-entre" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div className="forte">{r.imovel}</div>
                <div className="suave pequeno">Rescisão nº {r.numero}{r.imobiliaria ? ` · ${r.imobiliaria}` : ''} · {r.vistoria_saida ? 'saída feita' : r.agenda_id ? 'saída agendada' : 'saída ainda não agendada'}
                  {preDe(r.id).length ? ` · ${preDe(r.id).length} pré-orçamento(s)` : ''}</div>
              </div>
              <div className="linha">
                {preDe(r.id).map((o) => <button key={o.id} className="btn" onClick={() => setAberto({ resc: r, pre: o, vistoria: r.vistoria_saida })}>{ORIGEM[o.origem]} · {brl(o.total)}</button>)}
                {r.vistoria_saida && <button className="btn" disabled={parecerDe === r.id} onClick={() => void abrirParecer(r.id, r.vistoria_saida as string)}>{parecerDe === r.id ? 'Gerando…' : 'Parecer comparativo'}</button>}
                <button className="btn btn-primario" onClick={() => setAberto({ resc: r, vistoria: r.vistoria_saida })}>Novo pré-orçamento</button>
              </div>
            </section>
          ))}
        </div>
      ))}

      {aba === 'precos' && <TabelaPrecos precos={precos.dados ?? []} recarregar={precos.recarregar} />}
    </>
  );
}

function Editor({ dados, precos, aoVoltar }: { dados: { resc: { id: string; numero: number; imovel: string }; pedido?: Pedido; pre?: PreOrc; vistoria?: string | null }; precos: Preco[]; aoVoltar: () => void }) {
  const aviso = useAviso();
  const [linhas, setLinhas] = useState<Linha[]>(dados.pre?.itens ?? []);
  const [obs, setObs] = useState(dados.pre?.obs ?? '');
  const [preId, setPreId] = useState(dados.pre?.id ?? null);
  const [enviado, setEnviado] = useState(dados.pre?.situacao === 'enviado');
  const [fotos, setFotos] = useState<{ url: string; nome: string | null }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const origem: PreOrc['origem'] = dados.pre?.origem ?? (dados.pedido ? 'pedido' : dados.vistoria ? 'saida' : 'manual');
  const precoDe = useMemo(() => new Map(precos.map((p) => [p.servico.toLowerCase(), p])), [precos]);

  useEffect(() => {
    if (!dados.pedido) return;
    void sb().functions.invoke('devolucao', { body: { acao: 'fotos', pedido_id: dados.pedido.id } }).then((r) => {
      const f = (r.data as { fotos?: { url: string; nome: string | null }[] } | null)?.fotos;
      if (f) setFotos(f);
    });
  }, [dados.pedido]);

  const mudar = (i: number, m: Partial<Linha>) => setLinhas((ls) => ls.map((l, k) => {
    if (k !== i) return l;
    const n = { ...l, ...m };
    if (m.servico !== undefined) { const p = precoDe.get(m.servico.toLowerCase()); n.unidade = p?.unidade ?? n.unidade; n.valor_unit = p?.valor ?? n.valor_unit; }
    n.total = n.valor_unit == null ? null : Math.round(n.valor_unit * (n.qtd || 0) * 100) / 100;
    return n;
  }));

  async function daSaida() {
    if (!dados.vistoria) return;
    setOcupado(true);
    const r = await sb().rpc('rv_pre_orcamento_da_saida', { p_vistoria: dados.vistoria });
    setOcupado(false);
    if (r.error) return aviso(mensagemErro(r.error), true);
    const todas = (r.data as Linha[]) ?? [];
    // Só o que é do locatário entra no pré-orçamento; estrutura, desgaste, "já constava" e alteração ficam de fora
    // (a mesma classificação conferida do laudo e do parecer comparativo).
    const novas = todas.filter((l) => l.cobravel !== false);
    const fora = todas.length - novas.length;
    setLinhas((ls) => [...ls, ...novas]);
    aviso(todas.length
      ? `${novas.length} ${novas.length === 1 ? 'item' : 'itens'} a cargo do locatário.${fora ? ` ${fora} ${fora === 1 ? 'ficou' : 'ficaram'} de fora (locador, alteração a verificar ou não cobrável).` : ''}`
      : 'A saída não tem itens com reparo.');
  }

  async function salvar(enviar: boolean) {
    if (enviar && linhas.some((l) => l.total == null)) return aviso('Há linhas sem valor. Preencha antes de enviar.', true);
    setOcupado(true);
    try {
      const reg = { rescisao_id: dados.resc.id, pedido_id: dados.pedido?.id ?? null, vistoria_id: dados.vistoria ?? null, origem, itens: linhas,
        total: totalDe(linhas), obs: obs.trim() || null, atualizado_em: new Date().toISOString(),
        ...(enviar ? { situacao: 'enviado', enviado_em: new Date().toISOString() } : {}) };
      const eu = (await sb().auth.getUser()).data.user?.email ?? null;
      const r = preId ? await sb().from('rv_pre_orcamentos').update(reg).eq('id', preId).select('id').single()
        : await sb().from('rv_pre_orcamentos').insert({ ...reg, criado_por: eu }).select('id').single();
      if (r.error) throw r.error;
      setPreId((r.data as { id: string }).id);
      if (dados.pedido) await sb().from('rv_orcamento_pedidos').update({ situacao: enviar ? 'enviado' : 'orcado' }).eq('id', dados.pedido.id);
      if (enviar) setEnviado(true);
      aviso(enviar ? 'Enviado: o inquilino vê no link da rescisão.' : 'Rascunho salvo.');
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Topo titulo="Pré-orçamento" sub={`${dados.resc.imovel} · rescisão nº ${dados.resc.numero} · ${ORIGEM[origem]}`}>
        <button className="btn" onClick={aoVoltar}><Icone nome="voltar" />Voltar</button>
      </Topo>
      <div className="pilha" style={{ maxWidth: 1000 }}>
        {dados.pedido && (
          <section className="card pilha">
            <h2>O que o inquilino pediu</h2>
            {dados.pedido.texto && <p style={{ margin: 0 }}>{dados.pedido.texto}</p>}
            <p className="suave pequeno" style={{ margin: 0 }}><Icone nome="cadeado" tam={12} /> Termo aceito: estas fotos servem só para o orçamento. Não use como prova da saída.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
              {fotos.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noopener noreferrer"><img src={f.url} alt={f.nome ?? `Foto ${i + 1}`} style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', borderRadius: 8 }} /></a>)}
              {!fotos.length && dados.pedido.fotos > 0 && <span className="suave">Carregando fotos…</span>}
            </div>
          </section>
        )}
        <section className="card pilha">
          <div className="linha-entre" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h2>Itens</h2>
            <div className="linha">
              {dados.vistoria && <button className="btn" disabled={ocupado || enviado} onClick={() => void daSaida()}>Trazer da vistoria de saída</button>}
              <button className="btn" disabled={enviado} onClick={() => setLinhas((ls) => [...ls, { ambiente: '', item: '', servico: precos[0]?.servico ?? '', unidade: precos[0]?.unidade ?? 'un', qtd: 1, valor_unit: precos[0]?.valor ?? null, total: precos[0]?.valor ?? null }])}>+ Linha</button>
            </div>
          </div>
          {linhas.length === 0 && <p className="suave" style={{ margin: 0 }}>Nenhum item ainda. {dados.vistoria ? 'Traga da vistoria de saída ou ' : ''}adicione linhas.</p>}
          {linhas.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="tabela" style={{ width: '100%', minWidth: 760 }}>
                <thead><tr><th>Ambiente</th><th>Item</th><th>Serviço</th><th>Qtd</th><th>Valor unit.</th><th>Total</th><th /></tr></thead>
                <tbody>
                  {linhas.map((l, i) => (
                    <tr key={i}>
                      <td><input value={l.ambiente} disabled={enviado} onChange={(e) => mudar(i, { ambiente: e.target.value })} style={{ width: 110 }} /></td>
                      <td><input value={l.item} disabled={enviado} onChange={(e) => mudar(i, { item: e.target.value })} style={{ width: 130 }} title={l.descricao ?? ''} />
                        {l.descricao && <div className="suave pequeno" style={{ maxWidth: 220 }}>{l.descricao}</div>}</td>
                      <td><select value={l.servico} disabled={enviado} onChange={(e) => mudar(i, { servico: e.target.value })}>
                        {!precoDe.has(l.servico.toLowerCase()) && <option value={l.servico}>{l.servico || '—'}</option>}
                        {precos.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.servico}>{p.servico} ({p.unidade})</option>)}
                      </select></td>
                      <td><input type="number" min={0} step="0.5" value={l.qtd} disabled={enviado} onChange={(e) => mudar(i, { qtd: Number(e.target.value) })} style={{ width: 70 }} /></td>
                      <td><input type="number" min={0} step="0.01" value={l.valor_unit ?? ''} disabled={enviado} placeholder="sem preço" onChange={(e) => mudar(i, { valor_unit: e.target.value === '' ? null : Number(e.target.value) })} style={{ width: 100 }} /></td>
                      <td className="forte" style={{ whiteSpace: 'nowrap' }}>{l.total == null ? '—' : brl(l.total)}</td>
                      <td>{!enviado && <button className="btn btn-icone" aria-label="Tirar linha" onClick={() => setLinhas((ls) => ls.filter((_, k) => k !== i))}><Icone nome="lixo" /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="linha-entre"><span className="suave">Total estimado</span><b style={{ fontSize: '1.2rem' }}>{brl(totalDe(linhas))}</b></div>
          <label className="campo"><span>Observação para o inquilino</span><textarea value={obs} disabled={enviado} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: valores da tabela Fixin, válidos por 15 dias. Você pode contratar quem preferir." /></label>
        </section>
        <div className="linha">
          {enviado ? <span className="selo selo-verde">Enviado ao inquilino</span> : <>
            <button className="btn" disabled={ocupado} onClick={() => void salvar(false)}>Salvar rascunho</button>
            <button className="btn btn-primario" disabled={ocupado || linhas.length === 0} onClick={() => void salvar(true)}>Enviar ao inquilino</button>
          </>}
          <span className="suave pequeno">O inquilino vê no link da rescisão. A imobiliária não recebe este pré-orçamento.</span>
        </div>
      </div>
    </>
  );
}

function TabelaPrecos({ precos, recarregar }: { precos: Preco[]; recarregar: () => void }) {
  const aviso = useAviso();
  const [rasc, setRasc] = useState<Record<string, Partial<Preco>>>({});
  const [novo, setNovo] = useState('');
  async function gravar(p: Preco) {
    const m = rasc[p.id];
    if (!m) return;
    const r = await sb().from('rv_fixin_precos').update({ ...m, atualizado_em: new Date().toISOString() }).eq('id', p.id);
    if (r.error) return aviso(mensagemErro(r.error), true);
    setRasc((x) => { const y = { ...x }; delete y[p.id]; return y; });
    aviso('Preço salvo.');
    recarregar();
  }
  async function criar() {
    if (!novo.trim()) return;
    const r = await sb().from('rv_fixin_precos').insert({ servico: novo.trim(), unidade: 'un' });
    if (r.error) return aviso(mensagemErro(r.error), true);
    setNovo('');
    recarregar();
  }
  return (
    <section className="card pilha">
      <p className="suave" style={{ margin: 0 }}>Os serviços têm o mesmo nome do reparo do laudo ("Fazer pintura", "Fazer reparo"…), para o pré-orçamento da saída já vir com o preço.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="tabela" style={{ width: '100%', minWidth: 560 }}>
          <thead><tr><th>Serviço</th><th>Unidade</th><th>Valor (R$)</th><th>Ativo</th><th /></tr></thead>
          <tbody>
            {precos.map((p) => {
              const v = { ...p, ...rasc[p.id] };
              const set = (m: Partial<Preco>) => setRasc((x) => ({ ...x, [p.id]: { ...x[p.id], ...m } }));
              return (
                <tr key={p.id}>
                  <td>{p.servico}</td>
                  <td><select value={v.unidade} onChange={(e) => set({ unidade: e.target.value })}>{['un', 'm²', 'm', 'ambiente', 'hora'].map((u) => <option key={u}>{u}</option>)}</select></td>
                  <td><input type="number" min={0} step="0.01" value={v.valor ?? ''} placeholder="sem preço" onChange={(e) => set({ valor: e.target.value === '' ? null : Number(e.target.value) })} style={{ width: 110 }} /></td>
                  <td><input type="checkbox" checked={v.ativo} onChange={(e) => set({ ativo: e.target.checked })} /></td>
                  <td>{rasc[p.id] && <button className="btn btn-p btn-primario" onClick={() => void gravar(p)}>Salvar</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="linha"><input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Novo serviço (ex.: Trocar o espelho da tomada)" style={{ flex: 1, minWidth: 0 }} /><button className="btn" onClick={() => void criar()}>Adicionar</button></div>
    </section>
  );
}
