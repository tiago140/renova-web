// Operação da rescisão no painel (Tiago, 06/12/2026): as mesmas ações da tela do portal, na mesma ordem das etapas.
// Concluir/reabrir etapa, resultado da contestação (com ou sem pendências), contas, mensagem às partes, documentos e encerrar.
import { useRef, useState } from 'react';
import { sb } from '../../dados/supabase';
import { Icone } from '../../ui/Icone';
import { Modal, useAviso } from '../../ui/comum';
import { mensagemErro } from '../../util';
import { ORIGEM_SIT, SITUACAO, ddmm, estadoEtapa, type Etapa, type Ficha, type Situacao } from './dados';

const rpc = async (nome: string, args: Record<string, unknown>) => {
  const x = await sb().rpc(nome, args);
  if (x.error) throw x.error;
  return x.data;
};

/** Botões de cada etapa na lista de etapas. */
export function AcoesEtapa({ d, e, idx, recarregar }: { d: Ficha; e: Etapa; idx: number; recarregar: () => void }) {
  const aviso = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const st = estadoEtapa(d.etapas, idx);
  if (d.r.status !== 'ativa') return null;
  const marcada = !!(d.r.etapas as unknown as Record<string, { feito_em?: string }>)?.[e.k]?.feito_em;
  async function fazer(fn: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    try { await fn(); aviso(ok); recarregar(); } catch (err) { aviso(mensagemErro(err), true); } finally { setOcupado(false); }
  }
  if (e.k === 'contestacao' && st !== 'feita' && st !== 'futura') {
    return (
      <div className="rs-et-acoes">
        <button className="btn btn-p btn-primario" disabled={ocupado} onClick={() => fazer(() => rpc('rv_resc_caminho', { p_rid: d.r.id, p_caminho: 'ok' }), 'Vistoria sem pendências: segue para contas e cálculo.')}>Sem pendências</button>
        <button className="btn btn-p" disabled={ocupado} onClick={() => fazer(() => rpc('rv_resc_caminho', { p_rid: d.r.id, p_caminho: 'pend' }), 'Com pendências: a rescisão foi para negociação.')}>Com pendências</button>
      </div>
    );
  }
  if (st === 'atual' || st === 'atrasada') {
    return <div className="rs-et-acoes"><button className="btn btn-p btn-primario" disabled={ocupado} onClick={() => fazer(() => rpc('rv_resc_etapa_marcar', { p_rid: d.r.id, p_k: e.k }), `${e.nome}: concluída.`)}>Concluir etapa</button></div>;
  }
  if (st === 'futura') {
    return <div className="rs-et-acoes"><button className="btn btn-p btn-fantasma" disabled={ocupado} onClick={() => fazer(() => rpc('rv_resc_etapa_marcar', { p_rid: d.r.id, p_k: e.k }), `${e.nome}: concluída antes da hora.`)}>Já foi feita</button></div>;
  }
  if (marcada) {
    return <div className="rs-et-acoes"><button className="btn btn-p btn-fantasma" disabled={ocupado} onClick={() => fazer(() => rpc('rv_resc_etapa_marcar', { p_rid: d.r.id, p_k: e.k, p_desfazer: true }), `${e.nome}: reaberta.`)}>Reabrir</button></div>;
  }
  return null;
}

const ST_CONTA: [string, string][] = [['pendente', 'Pendente'], ['ok', 'Quitada'], ['nao_aplica', 'Não tem']];

export function Contas({ d, recarregar }: { d: Ficha; recarregar: () => void }) {
  const aviso = useAviso();
  const [salvando, setSalvando] = useState('');
  const contas = d.r.contas ?? [];
  async function mudar(id: string, status: string) {
    setSalvando(id);
    const novas = contas.map((c) => (c.id === id ? { ...c, status } : c));
    const x = await sb().from('portal_rescisoes').update({ contas: novas }).eq('id', d.r.id);
    setSalvando('');
    if (x.error) return aviso(mensagemErro(x.error), true);
    recarregar();
  }
  if (!contas.length) return null;
  const ok = contas.filter((c) => c.status !== 'pendente').length;
  return (
    <section className="card">
      <div className="linha-entre"><h2>Contas de consumo</h2><span className={`selo ${ok === contas.length ? 'selo-verde' : 'selo-laranja'}`}>{ok} de {contas.length}</span></div>
      <ul className="rs-contas">
        {contas.map((c) => (
          <li key={c.id}>
            <span>{c.nome}</span>
            <div className="segmento rs-seg-mini">
              {ST_CONTA.map(([k, t]) => <button key={k} aria-pressed={c.status === k} disabled={salvando === c.id || d.r.status !== 'ativa'} onClick={() => c.status !== k && mudar(c.id, k)}>{t}</button>)}
            </div>
          </li>
        ))}
      </ul>
      <p className="ajuda" style={{ marginBottom: 0 }}>O locatário também marca pelo link quando paga ou transfere.</p>
    </section>
  );
}

export function Mensagem({ d, recarregar }: { d: Ficha; recarregar: () => void }) {
  const aviso = useAviso();
  const [txt, setTxt] = useState('');
  const [interno, setInterno] = useState(false);
  const [enviando, setEnviando] = useState(false);
  async function enviar() {
    if (!txt.trim()) return;
    setEnviando(true);
    try {
      const eu = (await sb().auth.getUser()).data.user?.email ?? null;
      const gestor = await sb().rpc('app_eh_gestor');
      const x = await sb().from('portal_rescisao_eventos').insert({ rescisao_id: d.r.id, tipo: interno ? 'nota' : 'mensagem', autor_tipo: gestor.data ? 'renova' : 'imobiliaria', autor_nome: eu, texto: txt.trim(), interno });
      if (x.error) throw x.error;
      setTxt(''); aviso(interno ? 'Nota interna registrada.' : 'Mensagem enviada. As partes recebem o aviso para abrir o link.'); recarregar();
    } catch (e) { aviso(mensagemErro(e), true); } finally { setEnviando(false); }
  }
  return (
    <section className="card pilha">
      <h2>{interno ? 'Nota interna' : 'Mensagem para as partes'}</h2>
      <textarea rows={3} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={interno ? 'Só a equipe e a imobiliária veem.' : 'Aparece no link do locatário, do proprietário e do fiador.'} />
      <div className="linha-entre">
        <label className="pequeno"><input type="checkbox" checked={interno} onChange={(e) => setInterno(e.target.checked)} /> Só interno (as partes não veem)</label>
        <button className="btn btn-primario btn-p" disabled={enviando || !txt.trim() || d.r.status !== 'ativa'} onClick={enviar}><Icone nome="email" tam={14} />{interno ? 'Registrar' : 'Enviar'}</button>
      </div>
    </section>
  );
}

export const CATEGORIAS_DOC: [string, string][] = [
  ['vist_entrada', 'Vistoria de entrada'], ['contrato', 'Contrato'], ['apolice', 'Apólice do seguro'], ['comprovante', 'Comprovante'],
  ['orcamento', 'Orçamento'], ['termo', 'Termo'], ['outro', 'Outro'],
];

export async function enviarDocumento(rid: string, arq: File, categoria: string, partesVeem: boolean) {
  const limpo = arq.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${rid}/docs/${Date.now()}-${limpo}`;
  const up = await sb().storage.from('rescisoes').upload(path, arq, { contentType: arq.type || 'application/octet-stream' });
  if (up.error) throw up.error;
  const eu = (await sb().auth.getUser()).data.user?.email ?? null;
  const gestor = await sb().rpc('app_eh_gestor');
  const x = await sb().from('portal_resc_docs').insert({ rescisao_id: rid, categoria, nome: arq.name, path, tipo: arq.type || null, bytes: arq.size, partes_veem: partesVeem, enviado_tipo: gestor.data ? 'renova' : 'imobiliaria', enviado_por: eu });
  if (x.error) throw x.error;
}

export function EnviarDocumento({ rid, aoEnviar, categoriaInicial = 'outro' }: { rid: string; aoEnviar: () => void; categoriaInicial?: string }) {
  const aviso = useAviso();
  const ref = useRef<HTMLInputElement>(null);
  const [cat, setCat] = useState(categoriaInicial);
  const [veem, setVeem] = useState(true);
  const [enviando, setEnviando] = useState(false);
  async function escolher(fs: FileList | null) {
    if (!fs?.length) return;
    setEnviando(true);
    try { for (const f of Array.from(fs)) await enviarDocumento(rid, f, cat, veem); aviso(fs.length > 1 ? `${fs.length} documentos enviados.` : 'Documento enviado.'); aoEnviar(); }
    catch (e) { aviso(mensagemErro(e), true); } finally { setEnviando(false); if (ref.current) ref.current.value = ''; }
  }
  return (
    <div className="rs-enviar-doc">
      <select value={cat} onChange={(e) => setCat(e.target.value)}>{CATEGORIAS_DOC.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <label className="pequeno"><input type="checkbox" checked={veem} onChange={(e) => setVeem(e.target.checked)} /> As partes veem</label>
      <input ref={ref} type="file" multiple hidden onChange={(e) => escolher(e.target.files)} />
      <button className="btn btn-p btn-primario" disabled={enviando} onClick={() => ref.current?.click()}><Icone nome="link" tam={14} />{enviando ? 'Enviando…' : 'Anexar arquivo'}</button>
    </div>
  );
}

export function Encerrar({ d, recarregar }: { d: Ficha; recarregar: () => void }) {
  const aviso = useAviso();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const ativa = d.r.status === 'ativa';
  async function fazer() {
    setOcupado(true);
    try { await rpc('rv_resc_encerrar', { p_rid: d.r.id, p_motivo: motivo, p_reabrir: !ativa }); aviso(ativa ? 'Rescisão encerrada.' : 'Rescisão reaberta.'); setAberto(false); recarregar(); }
    catch (e) { aviso(mensagemErro(e), true); } finally { setOcupado(false); }
  }
  return (
    <>
      <button className="btn btn-p btn-fantasma" onClick={() => setAberto(true)}>{ativa ? 'Encerrar rescisão' : 'Reabrir rescisão'}</button>
      {aberto && (
        <Modal titulo={ativa ? 'Encerrar rescisão' : 'Reabrir rescisão'} aoFechar={() => setAberto(false)} largura={460}
          rodape={<><span className="cresce" /><button className="btn" onClick={() => setAberto(false)}>Cancelar</button><button className="btn btn-primario" disabled={ocupado} onClick={fazer}>{ativa ? 'Encerrar' : 'Reabrir'}</button></>}>
          {ativa ? (
            <div className="pilha">
              <p style={{ margin: 0 }}>A rescisão sai da lista de andamento e o link das partes deixa de mandar avisos. Dá para reabrir depois.</p>
              <label className="campo"><span>Motivo (opcional)</span>
                <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
                  <option value="">Concluída</option><option value="Aberta em duplicidade">Aberta em duplicidade</option><option value="Locatário desistiu da saída">Locatário desistiu da saída</option><option value="Outro">Outro</option>
                </select></label>
            </div>
          ) : <p style={{ margin: 0 }}>A rescisão volta para a lista de andamento.</p>}
        </Modal>
      )}
    </>
  );
}

/** Configurador da situação: a equipe define (Tranquila, Risco iminente, Com conflito, Sinistro, Resultado satisfatório)
 *  ou deixa automática (Nova/IA e regras). "Pedir análise agora" chama a Nova na hora. */
export function SituacaoRescisao({ d, recarregar }: { d: Ficha; recarregar: () => void }) {
  const aviso = useAviso();
  const s = d.situacao;
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState<Situacao>(s.valor);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState('');
  async function salvar(v: Situacao | null) {
    setOcupado('salvar');
    try { await rpc('rv_resc_situacao_definir', { p_rid: d.r.id, p_valor: v, p_motivo: motivo }); aviso(v ? 'Situação definida.' : 'Situação volta a ser automática.'); setEditando(false); setMotivo(''); recarregar(); }
    catch (e) { aviso(mensagemErro(e), true); } finally { setOcupado(''); }
  }
  async function analisar() {
    setOcupado('ia');
    try {
      const x = await sb().functions.invoke('rescisao', { body: { acao: 'ia_analisar', id: d.r.id } });
      if (x.error || !x.data?.ok) throw x.error ?? new Error(x.data?.motivo ?? 'A Nova não respondeu.');
      aviso('A Nova analisou a rescisão.'); recarregar();
    } catch (e) { aviso(mensagemErro(e), true); } finally { setOcupado(''); }
  }
  const lista: Situacao[] = d.r.status === 'ativa' ? ['tranquila', 'risco', 'conflito', 'sinistro', 'satisfatorio'] : ['satisfatorio', 'conflito', 'sinistro'];
  return (
    <section className={`card rs-sit-card ${SITUACAO[s.valor].cls}`}>
      <div className="rs-sit-topo">
        <div>
          <div className="suave mini">SITUAÇÃO {d.r.status === 'ativa' ? '' : 'FINAL'}</div>
          <div className="rs-sit-nome">{SITUACAO[s.valor].nome}</div>
          <div className="pequeno">{s.motivo}</div>
          <div className="suave mini">{ORIGEM_SIT[s.origem]}{s.origem === 'equipe' && s.por ? ` · ${s.por} · ${ddmm(s.em)}` : ''}{s.origem === 'ia' && s.ia ? ` · ${ddmm(s.ia.em)} ${s.ia.em.slice(11, 16)}` : ''}</div>
          {s.origem === 'equipe' && s.ia && s.ia.valor !== s.valor && <div className="pequeno rs-ia-sugere"><span className="rs-ia">IA</span> A Nova sugere <b>{SITUACAO[s.ia.valor].nome}</b>: {s.ia.motivo}</div>}
        </div>
        <div className="rs-sit-acoes">
          <button className="btn btn-p" onClick={() => { setValor(s.valor); setEditando(!editando); }}>Alterar situação</button>
          {d.r.status === 'ativa' && <button className="btn btn-p btn-fantasma" disabled={ocupado === 'ia'} onClick={analisar}>{ocupado === 'ia' ? 'A Nova está lendo…' : 'Pedir análise da Nova agora'}</button>}
        </div>
      </div>
      {editando && (
        <div className="pilha rs-sit-edit">
          <div className="rs-sits-trilho">
            {lista.map((k) => <button key={k} className={`rs-sit-btn ${SITUACAO[k].cls}${valor === k ? ' sel' : ''}`} title={SITUACAO[k].ajuda} onClick={() => setValor(k)}><span>{SITUACAO[k].nome}</span></button>)}
          </div>
          <label className="campo"><span>Por quê (fica na linha do tempo interna)</span><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: locatário ameaçou não pagar os reparos" /></label>
          <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primario btn-p" disabled={!!ocupado} onClick={() => salvar(valor)}>Salvar situação</button>
            {s.origem === 'equipe' && <button className="btn btn-p" disabled={!!ocupado} onClick={() => salvar(null)}>Voltar ao automático</button>}
          </div>
        </div>
      )}
    </section>
  );
}

const PAPEL_NOTA: Record<string, string> = { inquilino: 'Locatário', locador: 'Proprietário', fiador: 'Fiador' };
const PARA_NOTA: Record<string, string> = { imobiliaria: 'imobiliária', renova: 'Renova', vistoriador: 'vistoriador' };

export function NotaClientesCard({ d }: { d: Ficha }) {
  const n = d.nota_clientes;
  return (
    <section className="card">
      <div className="linha-entre"><h2>Nota dos clientes</h2>{n && <span className="rs-nota-cli grande">★ {String(n.media).replace('.', ',')}</span>}</div>
      {!n ? <p className="suave pequeno" style={{ margin: 0 }}>Ninguém avaliou ainda. O link pede a nota no fim da rescisão.</p> : (
        <ul className="rs-notas">
          {n.itens.map((i, k) => (
            <li key={k}><span><b>{PAPEL_NOTA[i.de] ?? i.de}</b> avaliou {PARA_NOTA[i.para] ?? i.para}</span><b className={i.nota >= 9 ? 'ok' : i.nota >= 7 ? 'aviso' : 'ruim'}>{i.nota}</b>
              {i.comentario && <p>"{i.comentario}"</p>}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
