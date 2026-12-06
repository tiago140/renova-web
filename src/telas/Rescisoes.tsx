// Rescisões vindas do portal: agendar a vistoria de saída a partir delas.
import { useEffect, useMemo, useState } from 'react';
import { enviarZipInicial } from '../ui/VistoriaInicial';
import { sb } from '../dados/supabase';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados, type Agendado } from '../dados';
import type { Rescisao } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { CodigoRV } from '../ui/Ciclo';
import { EscolhaGarantia } from '../ui/Garantia';
import type { Garantia } from '../dados/tipos';
import { EscolhaHorario, horarioParaSalvar, type ValorHorario } from '../ui/Horario';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, diaLongo, hojeIso, somarDias, mensagemErro, situacaoRescisao } from '../util';
import { Confirmacao } from './Agendamento';

// Situação derivada de rv_listar_rescisoes (status, agenda_id, laudo_liberado_em) — ver situacaoRescisao().
const SITUACAO: Record<string, [string, string]> = {
  aberta: ['Aguardando agendamento', 'selo-laranja'],
  agendada: ['Saída agendada', 'selo-azul'],
  laudo_liberado: ['Laudo liberado ao portal', 'selo-verde'],
  cancelada: ['Cancelada', ''],
};

export default function Rescisoes() {
  const conta = useConta();
  const navegar = useNavigate();
  const { dados: lista, erro, carregando, recarregar } = useCarregar(() => dados.rescisoes(conta.escopo), [conta.escopo.imobId]);
  const [filtro, setFiltro] = useState('aberta');
  const [fiadorDe, setFiadorDe] = useState<Rescisao | null>(null);
  const filtradas = useMemo(() => (lista ?? []).filter((r) => !filtro || (filtro === 'aberta' ? situacaoRescisao(r) === 'aberta' : situacaoRescisao(r) !== 'aberta')), [lista, filtro]);
  const abertas = (lista ?? []).filter((r) => situacaoRescisao(r) === 'aberta').length;

  // vistoria_em = início da saída agendada (timestamptz).
  const quando = (r: Rescisao) => (r.agenda_id && r.vistoria_em ? dataHoraBr(r.vistoria_em) : null);
  const acao = (r: Rescisao) => situacaoRescisao(r) === 'aberta'
    ? <button className="btn btn-primario btn-p" onClick={(e) => { e.stopPropagation(); navegar(`/rescisoes/${r.id}/agendar`); }}><Icone nome="agenda" tam={16} />Agendar vistoria de saída</button>
    : r.agenda_id && conta.gestor ? <Link className="btn btn-p" to={`/agenda/${encodeURIComponent(r.agenda_id)}`} onClick={(e) => e.stopPropagation()}>Ver agendamento</Link>
    : r.agenda_id && r.vistoria_em ? <Link className="btn btn-p" to={`/agenda?d=${r.vistoria_em.slice(0, 10)}`} onClick={(e) => e.stopPropagation()}>Ver na agenda</Link> : null;

  return (
    <>
      <Topo titulo="Rescisões" sub="Imóveis que vão ser desocupados: agende a vistoria de saída" />
      <div className="segmento" style={{ marginBottom: 14 }}>
        <button aria-pressed={filtro === 'aberta'} onClick={() => setFiltro('aberta')}>Para agendar{abertas ? ` (${abertas})` : ''}</button>
        <button aria-pressed={filtro === 'outras'} onClick={() => setFiltro('outras')}>Agendadas e concluídas</button>
        <button aria-pressed={filtro === ''} onClick={() => setFiltro('')}>Todas</button>
      </div>
      <FalhaAtualizar erro={erro} dados={lista} tentar={recarregar} />
      {erro && !lista ? <Erro erro={erro} tentar={recarregar} /> : carregando && !lista ? <Carregando /> : !filtradas.length ? (
        <div className="card"><Vazio texto={filtro === 'aberta' ? 'Nenhuma rescisão esperando agendamento.' : 'Nada por aqui.'} icone="chave" /></div>
      ) : (
        <>
          <div className="card card-tabela tabela-desk">
            <table className="tabela">
              <thead><tr><th>Código</th><th>Imóvel</th><th>Inquilino</th><th>Desocupação</th><th>Situação</th><th>Saída</th><th /></tr></thead>
              <tbody>
                {filtradas.map((r) => {
                  const [rot, cor] = SITUACAO[situacaoRescisao(r)];
                  return (
                    <tr key={r.id}>
                      <td>{r.codigo_rv ? <CodigoRV c={r.codigo_rv} /> : <span className="suave">—</span>}</td>
                      <td><div className="forte">{r.imovel}</div><div className="suave mini">Rescisão nº {r.numero ?? '—'}{conta.gestor && r.imobiliaria ? ` · ${r.imobiliaria}` : ''}</div></td>
                      <td>{r.inq_nome ?? '—'}</td>
                      <td>{dataBr(r.data_desocupacao)}</td>
                      <td><span className={`selo ${cor}`}>{rot}</span>{r.laudo_liberado_em && <div className="suave mini">em {dataHoraBr(r.laudo_liberado_em)}</div>}</td>
                      <td className="pequeno">{quando(r) ?? <span className="suave">não agendada</span>}</td>
                      <td style={{ textAlign: 'right' }}><div className="linha" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>{r.status === 'ativa' && <button className="btn btn-p" onClick={() => setFiadorDe(r)}>Fiador</button>}{acao(r)}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="lista-cards">
            {filtradas.map((r) => {
              const [rot, cor] = SITUACAO[situacaoRescisao(r)];
              return (
                <div key={r.id} className="item-lista" style={{ flexDirection: 'column', alignItems: 'stretch', borderLeftColor: situacaoRescisao(r) === 'aberta' ? 'var(--laranja)' : undefined }}>
                  <div className="linha" style={{ gap: 6 }}><span className={`selo ${cor}`}>{rot}</span><CodigoRV c={r.codigo_rv} /></div>
                  <div className="forte" style={{ fontFamily: 'var(--titulo)' }}>{r.imovel}</div>
                  <div className="suave pequeno">Inquilino: {r.inq_nome ?? '—'} · desocupa em {dataBr(r.data_desocupacao)}</div>
                  {quando(r) && <div className="pequeno"><Icone nome="agenda" tam={14} /> Saída: {quando(r)}</div>}
                  <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>{acao(r)}{r.status === 'ativa' && <button className="btn btn-p" onClick={() => setFiadorDe(r)}>Fiador</button>}</div>
                </div>
              );
            })}
          </div>
        </>
      )}
      {fiadorDe && <FiadorDaRescisao r={fiadorDe} aoFechar={() => setFiadorDe(null)} />}
    </>
  );
}

/** Fiador (Tiago, 05/12/2026): link próprio da rescisão, com a mesma visão do locatário. Nome fica na rescisão; CPF,
 *  WhatsApp e e-mail vão para o cofre (LGPD). Ao incluir, o fiador recebe o link por e-mail. */
export function FiadorDaRescisao({ r, aoFechar }: { r: Rescisao; aoFechar: () => void }) {
  const atual = useCarregar(async () => (await sb().rpc('rv_resc_fiador_ver', { p_rid: r.id })).data as
    { nome: string | null; cpf: string | null; whats: string | null; email: string | null; link: string | null } | null, [r.id]);
  const [f, setF] = useState({ nome: '', cpf: '', whats: '', email: '' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const aviso = useAviso();
  const tem = !!atual.dados?.nome;
  useEffect(() => { if (atual.dados?.nome) setF((x) => ({ ...x, nome: atual.dados?.nome ?? '' })); }, [atual.dados?.nome]);
  async function salvar(remover = false) {
    setErro('');
    if (!remover && f.nome.trim().split(/\s+/).length < 2) return setErro('Informe o nome completo do fiador.');
    setSalvando(true);
    try {
      const x = await sb().rpc('rv_resc_fiador_salvar', remover ? { p_rid: r.id, p_nome: '' } : {
        p_rid: r.id, p_nome: f.nome.trim(), p_cpf: f.cpf.trim() || null, p_whats: f.whats.trim() || null, p_email: f.email.trim() || null });
      if (x.error) throw x.error;
      aviso(remover ? 'Fiador removido da rescisão.' : tem ? 'Dados do fiador atualizados.' : 'Fiador incluído. O link foi enviado por e-mail.');
      aoFechar();
    } catch (e) { setErro(mensagemErro(e)); setSalvando(false); }
  }
  async function copiar() {
    const l = atual.dados?.link; if (!l) return;
    try { await navigator.clipboard.writeText(l); aviso('Link do fiador copiado.'); } catch { setErro('Não deu para copiar. Link: ' + l); }
  }
  return (
    <Modal titulo={`Fiador · ${r.imovel ?? 'rescisão nº ' + (r.numero ?? '')}`} aoFechar={aoFechar} largura={520}
      rodape={<>
        {tem && <button className="btn btn-fantasma" disabled={salvando} onClick={() => salvar(true)}>Remover fiador</button>}
        <span className="cresce" />
        <button className="btn" onClick={aoFechar}>Fechar</button>
        <button className="btn btn-primario" disabled={salvando} onClick={() => salvar()}>{salvando ? 'Salvando…' : tem ? 'Salvar' : 'Incluir e enviar o link'}</button>
      </>}>
      {!atual.dados && !atual.erro ? <Carregando /> : (
        <div className="pilha">
          <p className="ajuda" style={{ margin: 0 }}>O fiador acompanha a rescisão pelo link dele, com as mesmas etapas e prazos que o locatário vê. Ele só manda mensagens: as ações (contas, termo, orçamento) continuam com o locatário.</p>
          {tem && <div className="aviso aviso-ok"><Icone nome="ok" /><span>Cadastrado: <b>{atual.dados?.nome}</b>{atual.dados?.email ? ` · ${atual.dados.email}` : ''}{atual.dados?.whats ? ` · ${atual.dados.whats}` : ''}</span></div>}
          <label className="campo"><span>Nome completo</span><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
          <label className="campo"><span>CPF {tem && atual.dados?.cpf ? `(atual ${atual.dados.cpf})` : ''}</span><input inputMode="numeric" value={f.cpf} onChange={(e) => setF({ ...f, cpf: e.target.value })} placeholder="o fiador entra no link com ele" /></label>
          <label className="campo"><span>E-mail {tem && atual.dados?.email ? `(atual ${atual.dados.email})` : ''}</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="recebe o link e os avisos" /></label>
          <label className="campo"><span>WhatsApp {tem && atual.dados?.whats ? `(atual ${atual.dados.whats})` : ''}</span><input inputMode="tel" value={f.whats} onChange={(e) => setF({ ...f, whats: e.target.value })} /></label>
          <p className="ajuda" style={{ margin: 0 }}>CPF, e-mail e WhatsApp ficam guardados protegidos (LGPD). Deixe em branco para manter o que já está salvo.</p>
          {tem && atual.dados?.link && <button className="btn" onClick={copiar}>Copiar o link do fiador</button>}
          {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
        </div>
      )}
    </Modal>
  );
}

export function AgendarRescisao() {
  const { id = '' } = useParams();
  const conta = useConta();
  const r = useCarregar(() => dados.rescisao(id, conta.escopo), [id, conta.escopo.imobId]);
  if (r.erro && !r.dados) return <Erro erro={r.erro} tentar={r.recarregar} />;
  if (r.carregando && !r.dados) return <Carregando />;
  if (!r.dados) return <Vazio texto="Rescisão não encontrada." icone="chave" />;
  return <FormRescisao r={r.dados} />;
}

/** O que a tela de agendar precisa e rv_listar_rescisoes não traz (rv_rescisao_extras). */
interface ExtrasRescisao {
  m2: number | null; mobilia: 'sem' | 'semi' | 'mobiliado' | null; planejados: boolean | null;
  partes_extra: { papel: string; nome: string }[];
  entrada: { nome: string; path: string; bytes: number | null } | null;
}
const MOBILIA_LB = { sem: 'Sem mobília', semi: 'Semimobiliado', mobiliado: 'Mobiliado' } as const;

function FormRescisao({ r }: { r: Rescisao }) {
  const conta = useConta();
  const [extras, setExtras] = useState<ExtrasRescisao | null>(null);
  const [enviandoEntrada, setEnviandoEntrada] = useState(false);
  const [leitura, setLeitura] = useState('');
  async function carregarExtras() {
    try {
      const x = await sb().rpc('rv_rescisao_extras', { p_id: r.id });
      if (!x.error) setExtras((x.data as ExtrasRescisao | null) ?? null);
    } catch { /* modo demonstração ou sem a função: segue sem os extras */ }
  }
  useEffect(() => { void carregarExtras(); }, [r.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** "Incluir vistoria de entrada": anexa o PDF na rescisão (mesmo lugar do portal). */
  async function anexarEntrada(arq: File | undefined) {
    if (!arq) return;
    if (!/pdf$/i.test(arq.type) && !/\.pdf$/i.test(arq.name)) return setErro('Anexe o laudo de entrada em PDF.');
    setEnviandoEntrada(true); setErro('');
    try {
      const nome = arq.name.normalize('NFD').replace(/[^\w.\-]+/g, '_').slice(-80);
      const path = `${r.id}/docs/${Date.now()}-${nome}`;
      const up = await sb().storage.from('rescisoes').upload(path, arq, { contentType: 'application/pdf' });
      if (up.error) throw up.error;
      const eu = (await sb().auth.getUser()).data.user?.email ?? null;
      const ins = await sb().from('portal_resc_docs').insert({ rescisao_id: r.id, categoria: 'vist_entrada', nome: arq.name, path, tipo: 'application/pdf',
        bytes: arq.size, partes_veem: true, enviado_tipo: conta.gestor ? 'renova' : 'imobiliaria', enviado_por: eu });
      if (ins.error) throw ins.error;
      await carregarExtras();
    } catch (e) {
      setErro('Não foi possível anexar a entrada: ' + mensagemErro(e));
    } finally {
      setEnviandoEntrada(false);
    }
  }
  const membros = useCarregar(() => (conta.gestor ? dados.membros() : Promise.resolve([])), [conta.gestor]);
  const minimo = conta.gestor ? hojeIso() : somarDias(hojeIso(), 1);   // imobiliária: só a partir de amanhã
  const sugerido = r.data_desocupacao && r.data_desocupacao >= minimo ? r.data_desocupacao : minimo;
  const [dia, setDia] = useState(sugerido);
  const [horario, setHorario] = useState<ValorHorario>({ acompanhada: true, hora: null, periodo: null });
  const [vist, setVist] = useState('');
  const [obs, setObs] = useState('');
  const [garantia, setGarantia] = useState<Garantia | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState<(Agendado & { dia: string; quando: string }) | null>(null);

  const [zip, setZip] = useState<File | null>(null);
  async function salvar() {
    setErro('');
    // Tiago, 01/12/2026: sem o laudo de entrada avisa e pergunta, mas agenda (antes travava).
    if (extras && !extras.entrada && !confirm('Falta o laudo da vistoria de entrada (PDF).\n\nAgendar mesmo assim? Dá para anexar depois; o vistoriador começa sem a entrada.')) return;
    const h = horarioParaSalvar('SAIDA', horario);
    if (h.erro) return setErro(h.erro);
    setSalvando(true);
    try {
      const res = await dados.agendarDaRescisao(r.id, { dia, hora: h.hora, vist_email: conta.gestor ? vist || null : null, obs, garantia });
      // Entrada em PDF: a Nova lê agora no servidor e o app do vistoriador recebe pronta (montar ou abrir o PDF).
      if (extras?.entrada) {
        setLeitura('Lendo a vistoria de entrada (até 1 minuto)…');
        try {
          const l = await sb().functions.invoke('entrada-agenda', { body: { agenda_id: res.id } });
          const d = l.data as { laudo_lido_id?: string; ambientes?: number; itens?: number; aviso_endereco?: string; aviso_tipo?: string } | null;
          setLeitura(d?.laudo_lido_id
            ? `Entrada lida: ${d.ambientes} ambientes e ${d.itens} itens. O vistoriador recebe no app para montar a saída ou abrir o PDF.${d.aviso_endereco ? ' Atenção: ' + d.aviso_endereco : ''}${d.aviso_tipo ? ' Atenção: ' + d.aviso_tipo : ''}`
            : 'A entrada não pôde ser lida agora; o vistoriador ainda pode abrir o PDF no app.');
        } catch {
          setLeitura('A entrada não pôde ser lida agora; o vistoriador ainda pode abrir o PDF no app.');
        }
      }
      const zipMsg = zip && conta.gestor ? await enviarZipInicial(res.id, zip, (f, t) => setLeitura((l) => [String(l ?? '').replace(/\s*Subindo as fotos da entrada \d+\/\d+…$/, ''), `Subindo as fotos da entrada ${f}/${t}…`].filter(Boolean).join(' '))) : '';
      if (zipMsg) setLeitura((l) => [String(l ?? '').replace(/\s*Subindo as fotos da entrada \d+\/\d+…$/, ''), zipMsg].filter(Boolean).join(' '));
      setFeito({ ...res, dia, quando: h.hora });
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  if (feito) return <Confirmacao f={feito} endereco={r.imovel ?? ''} voltar="/agenda" texto={`Vistoria de saída ligada à rescisão (o portal já recebeu a data e o código).${leitura ? ' ' + leitura : extras && !extras.entrada ? ' Falta a vistoria de entrada: anexe na rescisão para o vistoriador receber.' : ''}`} />;

  return (
    <>
      <Topo titulo="Agendar vistoria de saída" voltar={{ para: '/rescisoes', texto: 'Rescisões' }} sub={r.imovel ?? ''} />
      <div className="pilha" style={{ maxWidth: 880 }}>
        <section className="card">
          <div className="grade-form">
            <div><div className="suave pequeno">Imóvel</div><div className="forte">{r.imovel ?? '—'}{r.cidade ? ` · ${r.cidade}` : ''}</div></div>
            <div><div className="suave pequeno">Imobiliária</div><div>{r.imobiliaria ?? '—'}</div></div>
            <div><div className="suave pequeno">Inquilino</div><div>{r.inq_nome ?? '—'}</div></div>
            <div><div className="suave pequeno">Locador</div><div>{r.loc_nome ?? '—'}</div></div>
            <div><div className="suave pequeno">Rescisão</div><div>nº {r.numero ?? '—'}{r.contrato ? ` · contrato ${r.contrato}` : ''}</div></div>
            <div><div className="suave pequeno">Desocupação</div><div>{r.data_desocupacao ? diaLongo(r.data_desocupacao) : '—'}</div></div>
            {extras && (extras.m2 != null || extras.mobilia || extras.planejados != null) && (
              <div><div className="suave pequeno">Imóvel</div><div>{[extras.m2 != null ? `${extras.m2} m²` : null, extras.mobilia ? MOBILIA_LB[extras.mobilia] : null,
                extras.planejados == null ? null : extras.planejados ? 'com planejados' : 'sem planejados'].filter(Boolean).join(' · ')}</div></div>
            )}
            {extras && extras.partes_extra.length > 0 && (
              <div><div className="suave pequeno">Outras partes</div><div>{extras.partes_extra.map((p) => `${p.nome} (${p.papel === 'locador' ? 'locador' : 'locatário'})`).join(', ')}</div></div>
            )}
          </div>
          <p className="ajuda" style={{ marginTop: 8 }}>Imóvel, m², mobília e todas as partes vão juntos para o agendamento e o laudo.</p>
        </section>
        <section className="card pilha">
          <h2>Vistoria de entrada <span className="suave" style={{ fontWeight: 500 }}>(base · recomendada)</span></h2>
          {extras?.entrada ? (
            <div className="aviso aviso-ok"><Icone nome="ok" />Anexada: <b>{extras.entrada.nome}</b>. Ao agendar, a Nova lê o PDF e o vistoriador recebe no app para <b>montar a saída pelo PDF</b> ou <b>abrir o PDF</b>.</div>
          ) : (
            <div className="aviso aviso-info" role="status">
              <Icone nome="alerta" /><div className="cresce"><b>Anexe o laudo da vistoria de entrada (PDF).</b> Sem ele a saída não pode ser agendada.
                <div style={{ marginTop: 8 }}>
                  <label className="btn btn-p">
                    <Icone nome="mais" /> {enviandoEntrada ? 'Anexando…' : 'Anexar o PDF da entrada'}
                    <input type="file" accept="application/pdf,.pdf" hidden disabled={enviandoEntrada} onChange={(e) => void anexarEntrada(e.target.files?.[0])} />
                  </label>
                </div>
              </div>
            </div>
          )}
          {conta.gestor && (
            <label className="campo">
              <span>Fotos da entrada (ZIP) · opcional, só a Renova</span>
              <input type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={(e) => setZip(e.target.files?.[0] ?? null)} />
              <span className="ajuda">Pode anexar depois, no agendamento. Até lá a vistoria fica com o selo "Sem fotos da entrada".</span>
            </label>
          )}
        </section>
        <section className="card pilha">
          <h2>Data e horário</h2>
          <label className="campo" style={{ maxWidth: 260 }}>
            <span>Data</span>
            <input type="date" value={dia} min={minimo} onChange={(e) => { setDia(e.target.value); setHorario({ acompanhada: true, hora: null, periodo: null }); }} />
            {r.data_desocupacao && <span className="ajuda">Sugerida: dia da desocupação ({dataBr(r.data_desocupacao)}).</span>}
          </label>
          <EscolhaHorario tipo="SAIDA" dia={dia} regiao={r.regiao} valor={horario} aoMudar={setHorario} />
          {conta.gestor && (
            <label className="campo" style={{ maxWidth: 320 }}>
              <span>Vistoriador</span>
              <select value={vist} onChange={(e) => setVist(e.target.value)}>
                <option value="">A definir</option>
                {(membros.dados ?? []).filter((m) => !r.regiao || !m.regiao || m.regiao === r.regiao).map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
              </select>
            </label>
          )}
        </section>
        <section className="card pilha">
          <h2>Garantia locatícia</h2>
          <EscolhaGarantia valor={garantia} aoMudar={setGarantia} />
        </section>
        <section className="card pilha">
          <label className="campo"><span>Observações para o vistoriador</span><textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: chaves na imobiliária, falar com…" /></label>
          <span className="ajuda">O banco acrescenta o número da rescisão. Imóvel, inquilino, locador e locação vêm do portal.</span>
        </section>
        {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        <div className="linha">
          <button className="btn btn-primario btn-g" disabled={salvando} onClick={salvar}>{salvando ? (leitura || 'Agendando…') : 'Agendar saída'}</button>
          <Link className="btn btn-g" to="/rescisoes">Voltar</Link>
        </div>
      </div>
    </>
  );
}
