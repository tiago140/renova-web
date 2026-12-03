// Imobiliária pede uma vistoria (a única coisa que ela cria no painel) e, enquanto a Renova não define o vistoriador,
// edita o próprio agendamento (/agenda/:id — Tiago, 25/11/2026).
import { useCallback, useEffect, useState } from 'react';
import { ReplicarEntrada } from '../ui/ReplicarEntrada';
import { VistoriaInicial, enviarPdfInicial, erroInicial, ligarOrigem, temVistoriaInicial, type ValorInicial } from '../ui/VistoriaInicial';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Agendado } from '../dados';
import { EscolhaHorario, horarioParaSalvar, type ValorHorario } from '../ui/Horario';
import { Confirmacao } from './Agendamento';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { AgendamentoImob, ChavesLocal, ExtraAgenda, Garantia, Imovel, Mobilia, Parte, TipoAgenda } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { useVoltar } from '../ui/navegacao';
import { Icone } from '../ui/Icone';
import { DadosImovelNaVistoria, EscolherImovel, FormImovel, ResumoImovel, faltasImovel, textoFaltas } from '../ui/Imovel';
import { EscolhaExtras, EscolhaGarantia } from '../ui/Garantia';
import { EditorPartes, erroPartes, partesParaSalvar } from '../ui/Partes';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { CodigoRV } from '../ui/Ciclo';
import { HORARIOS, ROTULO_CHAVES, diaLongo, hojeIso, horaDe, mensagemErro, periodoDe, quandoTexto, rotuloTipo, somarDias } from '../util';
import { CaixaCoresPintura, salvarCores, useCoresDoAgendamento } from '../ui/CoresPintura';
import { CamposContato, erroContato, juntarContato, separarContato } from '../ui/ContatoChaves';

const TIPOS: TipoAgenda[] = ['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'];

type Existente = { a: AgendamentoImob; imovel: Imovel | null };

export default function PedidoImob() {
  const loc = useLocation();
  const { id } = useParams();
  const conta = useConta();
  const imobId = conta.imob?.id ?? null;
  const carga = useCarregar(async (): Promise<Existente | null> => {
    if (!id || !imobId) return null;
    const a = await dados.imobAgendamento(imobId, id);
    if (!a) throw new Error('Agendamento não encontrado.');
    const imovel = a.imovel_id ? await dados.imovel(a.imovel_id).catch(() => null) : null;
    return { a, imovel };
  }, [id, imobId]);
  if (!id) return <Pedido key={loc.key} existente={null} />;
  if (carga.erro) return <Erro erro={carga.erro} tentar={carga.recarregar} />;
  if (carga.carregando || !carga.dados) return <Carregando />;
  if (!carga.dados.a.editavel) return <Bloqueado a={carga.dados.a} />;
  return <Pedido key={id} existente={carga.dados} />;
}

/** Já foi para o vistoriador (ou a data passou): a imobiliária só consulta. */
function Bloqueado({ a }: { a: AgendamentoImob }) {
  return (
    <>
      <Topo titulo="Agendamento" sub={[rotuloTipo(a.tipo), `${diaLongo(a.dia)} · ${quandoTexto(a)}`].join(' · ')} voltar={{ para: `/agenda?d=${a.dia}`, texto: 'Agenda' }} />
      <div className="pilha" style={{ maxWidth: 880 }}>
        <section className="card pilha">
          {a.codigo_rv && <div><div className="suave pequeno">Código</div><CodigoRV c={a.codigo_rv} grande /></div>}
          <div><div className="suave pequeno">Imóvel</div><div>{[a.imovel, a.bairro, a.cidade].filter(Boolean).join(' · ') || 'Sem endereço'}</div></div>
          <div className="aviso aviso-info" role="status"><Icone nome="info" />{a.bloqueio ?? 'Este agendamento não pode mais ser alterado por aqui. Fale com a Renova.'}</div>
          <div className="linha"><Link className="btn btn-g" to={`/agenda?d=${a.dia}`}>Voltar para a agenda</Link></div>
        </section>
      </div>
    </>
  );
}

function Pedido({ existente }: { existente: Existente | null }) {
  const conta = useConta();
  const razoesImob = useCarregar(() => dados.razoesImobiliaria({ imobId: conta.imob?.id }).catch(() => []), [conta.imob?.id]);
  const a = existente?.a ?? null;
  const im0 = existente?.imovel ?? null;
  /** Pedido feito pela própria imobiliária no painel: muda também imóvel, tipo e observações. */
  const proprio = !a || a.proprio;
  const voltar = useVoltar(a ? `/agenda?d=${a.dia}` : '/agenda');
  const navegar = useNavigate();
  const aviso = useAviso();
  const [qs] = useSearchParams();
  const [imovel, setImovel] = useState<Imovel | null>(im0);
  const [trocandoImovel, setTrocandoImovel] = useState(false);
  /** Edição: escolheu outro imóvel ou completou o cadastro → o banco recebe o imóvel de novo. */
  const [mexeuImovel, setMexeuImovel] = useState(false);
  const [novoEndereco, setNovoEndereco] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoAgenda>(() => (a ? (a.tipo.toUpperCase() as TipoAgenda) : TIPOS.find((t) => t === (qs.get('tipo') ?? '').toUpperCase()) ?? 'ENTRADA'));
  // Trava (Tiago, 28/11/2026): a imobiliária agenda a partir de amanhã; no mesmo dia, só o time Renova (o banco confere).
  const diaMinimo = conta.gestor ? hojeIso() : somarDias(hojeIso(), 1);
  const [dia, setDia] = useState(a?.dia ?? somarDias(hojeIso(), 1));
  const [horario, setHorarioEstado] = useState<ValorHorario>(() => {
    if (!a) return { acompanhada: true, hora: null, periodo: null };
    // portal_agenda.inicio: "AAAA-MM-DDTHH:MM" (acompanhada) ou "Manhã"/"Tarde" (não acompanhada).
    const periodo = periodoDe(a.inicio);
    return { acompanhada: !periodo && a.acompanhada !== false, hora: !periodo && HORARIOS.includes(horaDe(a.inicio)) ? horaDe(a.inicio) : null, periodo };
  });
  /** Edição: só manda data e horário novos se a imobiliária mexeu neles (senão o banco mantém exatamente como está). */
  const [mexeuQuando, setMexeuQuando] = useState(false);
  const setHorario: typeof setHorarioEstado = (v) => { setMexeuQuando(true); setHorarioEstado(v); };
  const [feito, setFeito] = useState<(Agendado & { dia: string; quando: string; leitura?: string }) | null>(null);
  const [m2, setM2] = useState<number | null>(a?.m2 ?? im0?.m2 ?? null);
  const [mobilia, setMobilia] = useState<Mobilia | null>(a?.mobilia ?? im0?.mobilia ?? (a?.mobiliado ? 'mobiliado' : null));
  const [planejados, setPlanejados] = useState<boolean | null>(a?.planejados ?? im0?.planejados ?? null);
  const [completando, setCompletando] = useState(false);
  const [chaves, setChaves] = useState<ChavesLocal | null>(a ? a.chaves_local ?? null : 'imobiliaria');
  const contato0 = separarContato(a?.chaves_contato);
  const [contatoNome, setContatoNome] = useState(contato0.nome);
  const [contatoTel, setContatoTel] = useState(contato0.tel);
  const chavesContato = juntarContato(contatoNome, contatoTel);
  const [partes, setPartes] = useState<Parte[]>(a?.partes ?? []);
  const [garantia, setGarantia] = useState<Garantia | null>(a?.garantia ?? null);
  // Vistoria base (Tiago, 26/11/2026): saída exige o PDF da entrada (ou a nossa entrada); revistoria exige a nossa saída.
  const [inicial, setInicialBruto] = useState<ValorInicial | null>(null);
  const setInicial = useCallback((v: ValorInicial) => setInicialBruto(v), []);
  const origemAtualImob = a?.origem_id && /^[0-9a-f-]{36}$/i.test(a.origem_id) ? a.origem_id : null;
  const [replicar, setReplicar] = useState<string | null>(a && a.tipo.toUpperCase().startsWith('ENT') ? origemAtualImob : null);
  const [extras, setExtras] = useState<ExtraAgenda[]>(a?.extras ?? []);
  const [obs, setObs] = useState(a ? a.obs_usuario ?? '' : '');
  const [cores, setCores] = useCoresDoAgendamento(a?.id);
  const comCores = !/^(SAI|REV)/.test(tipo);
  // Código do contrato (o da imobiliária, ex.: CA0028): o do agendamento ou, sem ele, o do cadastro do imóvel.
  const cod0 = a?.codigo_cliente ?? im0?.codigo_imobiliaria ?? '';
  const [codCliente, setCodCliente] = useState(cod0);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  function usar(i: Imovel) {
    setImovel(i);
    setNovoEndereco(null);
    setCompletando(false);
    setTrocandoImovel(false);
    if (a) setMexeuImovel(true);
    if (i.m2) setM2(i.m2);
    if (i.mobilia) setMobilia(i.mobilia);
    if (i.planejados != null) setPlanejados(!!i.planejados);
    if (!a && i.codigo_imobiliaria) setCodCliente((c) => c || i.codigo_imobiliaria || '');
  }

  // Veio da ficha do imóvel (?imovel=<id>): já abre com ele escolhido.
  const imovelPedido = a ? null : qs.get('imovel');
  useEffect(() => {
    if (!imovelPedido) return;
    let vivo = true;
    dados.imovel(imovelPedido).then((i) => vivo && i && usar(i), () => {});
    return () => {
      vivo = false;
    };
  }, [imovelPedido]);

  /** Edição: grava as mudanças (rv_imob_editar_agendamento). A equipe Renova recebe o aviso do que mudou. */
  async function salvarEdicao() {
    setErro('');
    if (!conta.imob || !a) return;
    if (trocandoImovel && !imovel) return setErro('Escolha o novo imóvel ou toque em "Manter o imóvel atual".');
    if (mexeuImovel) {
      if (!imovel) return setErro('Escolha o imóvel ou informe o endereço.');
      const faltas = faltasImovel({ ...imovel, m2, mobilia, planejados });
      if (faltas.length) return setErro(`Complete o cadastro do imóvel antes de salvar. ${textoFaltas(faltas)}`);
    }
    const manter = !mexeuQuando && tipo === a.tipo.toUpperCase();
    let h: ReturnType<typeof horarioParaSalvar> = { hora: '', acompanhada: a.acompanhada !== false, periodo: null };
    if (!manter) {
      if (dia < diaMinimo && dia !== a?.dia) return setErro(conta.gestor ? 'Escolha uma data a partir de hoje.' : 'O agendamento é a partir de amanhã. Para vistoria no mesmo dia, fale com a Renova.');
      h = horarioParaSalvar(tipo, horario);
      if (h.erro) return setErro(mexeuQuando ? h.erro : `Com a mudança do tipo, escolha de novo o horário. ${h.erro}`);
    }
    if (tipo === 'ENTRADA' && !garantia) return setErro('Na vistoria de entrada a garantia locatícia é obrigatória. Escolha uma opção (ou "Sem garantia").');
    const ec = erroContato(contatoNome, contatoTel);
    if (ec) return setErro(ec);
    const ep = erroPartes(partes, garantia);
    if (ep) return setErro(ep);
    // Tiago, 01/12/2026: a vistoria base é pedida, mas não trava o agendamento.
    const ei = erroInicial(tipo, inicial, a?.entrada_pdf_path ?? null, origemAtualImob, false);
    if (ei && !confirm(`Falta a vistoria base: ${ei.replace(' Sem ele a saída não pode ser agendada.', '')}\n\nAgendar mesmo assim? Dá para anexar depois; o vistoriador começa sem ela.`)) return;
    setEnviando(true);
    try {
      await dados.imobEditarAgendamento({
        id: a.id, imob_id: conta.imob.id, tipo, dia, hora: h.hora, acompanhada: h.acompanhada, manter_quando: manter,
        trocar_imovel: mexeuImovel, imovel_id: imovel?.id || null, imovel: mexeuImovel ? imovel : null,
        m2, mobilia, planejados, chaves_local: chaves, chaves_contato: chavesContato, garantia, obs, partes: partesParaSalvar(partes),
        codigo_cliente: codCliente, codigo_mudou: codCliente.trim().toUpperCase() !== cod0.trim().toUpperCase(), extras,
      });
      if (tipo === 'ENTRADA' && replicar && replicar !== origemAtualImob) {
        const m0 = await ligarOrigem(a.id, { modo: 'sistema', id: replicar });
        if (m0) aviso(m0, true);
      }
      if (temVistoriaInicial(tipo)) {
        const m1 = inicial?.modo === 'sistema' && inicial.id !== origemAtualImob ? await ligarOrigem(a.id, inicial) : '';
        const m2b = inicial?.modo === 'pdf' && inicial.arquivo ? await enviarPdfInicial(a.id, tipo, inicial.arquivo) : '';
        if (m1) aviso(m1, true);
        if (m2b && /Não foi possível|não foi anexado/.test(m2b)) aviso(m2b, true);
      }
      const avisoCores = comCores ? await salvarCores(a.id, cores) : '';
      if (avisoCores) aviso(avisoCores, true);
      aviso('Agendamento atualizado. A Renova foi avisada da mudança.');
      navegar(`/agenda?d=${manter ? a.dia : dia}`);
    } catch (e) {
      setErro(mensagemErro(e));
      setEnviando(false);
    }
  }

  async function enviar() {
    if (a) return salvarEdicao();
    setErro('');
    if (!conta.imob) return;
    if (!imovel) return setErro('Escolha o imóvel ou informe o endereço.');
    const faltas = faltasImovel({ ...imovel, m2, mobilia, planejados });
    if (faltas.length) return setErro(`Complete o cadastro do imóvel antes de pedir a vistoria. ${textoFaltas(faltas)}`);
    if (dia < diaMinimo) return setErro(conta.gestor ? 'Escolha uma data a partir de hoje.' : 'O agendamento é a partir de amanhã. Para vistoria no mesmo dia, fale com a Renova.');
    const h = horarioParaSalvar(tipo, horario);
    if (h.erro) return setErro(h.erro);
    if (tipo === 'ENTRADA' && !garantia) return setErro('Na vistoria de entrada a garantia locatícia é obrigatória. Escolha uma opção (ou "Sem garantia").');
    const ec = erroContato(contatoNome, contatoTel);
    if (ec) return setErro(ec);
    const ep = erroPartes(partes, garantia);
    if (ep) return setErro(ep);
    const ei = erroInicial(tipo, inicial, null, null, false);
    if (ei && !confirm(`Falta a vistoria base: ${ei.replace(' Sem ele a saída não pode ser agendada.', '')}\n\nAgendar mesmo assim? Dá para anexar depois; o vistoriador começa sem ela.`)) return;
    setEnviando(true);
    try {
      const r = await dados.imobAgendar({
        imob_id: conta.imob.id, tipo, dia, hora: h.hora, acompanhada: h.acompanhada, imovel_id: imovel.id || null, imovel, // com imóvel já cadastrado, o banco só preenche o que estava vazio
        m2, mobilia, planejados, chaves_local: chaves, chaves_contato: chavesContato, garantia, obs, partes: partesParaSalvar(partes),
        codigo_cliente: codCliente, extras,
      });
      let leitura = '';
      if (tipo === 'ENTRADA' && replicar) leitura = await ligarOrigem(r.id, { modo: 'sistema', id: replicar });
      if (temVistoriaInicial(tipo)) {
        leitura = [await ligarOrigem(r.id, inicial),
          inicial?.modo === 'pdf' && inicial.arquivo ? await enviarPdfInicial(r.id, tipo, inicial.arquivo) : ''].filter(Boolean).join(' ');
      }
      const avisoCores = comCores ? await salvarCores(r.id, cores) : '';
      if (avisoCores) aviso(avisoCores, true);
      aviso('Pedido enviado.');
      setFeito({ ...r, dia, quando: quandoTexto({ inicio: h.periodo ? h.hora : `${dia}T${h.hora}` }), leitura });
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }

  if (feito) return <Confirmacao f={feito} endereco={imovel?.logradouro} texto={`A Renova vai definir o vistoriador.${feito.leitura ? ` ${feito.leitura}` : ''}`} />;

  return (
    <>
      <Topo titulo={a ? 'Editar agendamento' : 'Pedir vistoria'} sub={a ? [a.codigo_rv, `Pela ${conta.imob?.nome}`].filter(Boolean).join(' · ') : `Pela ${conta.imob?.nome}`}
        voltar={{ para: a ? `/agenda?d=${a.dia}` : '/agenda', texto: 'Agenda' }} />
      <div className="pilha" style={{ maxWidth: 880 }}>
        {a && (
          <div className="aviso aviso-info" role="status">
            <Icone nome="info" />
            <span>
              Você pode alterar este agendamento enquanto a Renova não define o vistoriador. Depois disso, só a Renova muda.
              {' '}Hoje ele está marcado para <b>{diaLongo(a.dia)} · {quandoTexto(a)}</b>.
              {!proprio && ' Como ele foi criado pela Renova, o imóvel, o tipo e as observações continuam com a Renova.'}
            </span>
          </div>
        )}
        <section className="card pilha">
          <h2>1. Imóvel</h2>
          {a && (!proprio || (!imovel && !trocandoImovel)) ? (
            <div className="linha-entre" style={{ alignItems: 'flex-start' }}>
              {imovel ? <ResumoImovel i={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} />
                : <div><div style={{ fontWeight: 600 }}>{a.imovel || 'Sem endereço'}</div><div className="suave pequeno">{[a.bairro, a.cidade].filter(Boolean).join(' · ')}</div></div>}
              {proprio && <button className="btn btn-p" onClick={() => setTrocandoImovel(true)}>Trocar</button>}
            </div>
          ) : imovel && completando ? (
            <FormImovel salvarLocal inicial={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} textoSalvar="Usar estes dados" aoCancelar={() => setCompletando(false)} aoSalvar={usar} />
          ) : imovel ? (
            <>
              <div className="linha-entre" style={{ alignItems: 'flex-start' }}>
                <ResumoImovel i={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} />
                <div className="linha" style={{ gap: 6 }}>
                  <button className="btn btn-p" onClick={() => setCompletando(true)}>Completar cadastro</button>
                  <button className="btn btn-p" onClick={() => { setImovel(null); setTrocandoImovel(true); }}>Trocar</button>
                </div>
              </div>
              {(() => {
                const f = faltasImovel({ ...imovel, m2, mobilia, planejados });
                return f.length ? <div className="aviso aviso-info pequeno"><Icone nome="alerta" />Cadastro do imóvel incompleto. {textoFaltas(f)}</div> : null;
              })()}
            </>
          ) : novoEndereco != null ? (
            <FormImovel salvarLocal inicial={{ logradouro: novoEndereco }} textoSalvar="Usar este endereço" aoCancelar={() => setNovoEndereco(null)} aoSalvar={usar} />
          ) : (
            <>
              <EscolherImovel escopo={conta.escopo} aoEscolher={usar} aoPedirNovo={(b) => setNovoEndereco(b)} />
              {a && (
                <div className="linha">
                  <button className="btn btn-p" onClick={() => { setImovel(im0); setTrocandoImovel(false); setMexeuImovel(false); }}>Manter o imóvel atual</button>
                  <span className="suave pequeno">{a.imovel}</span>
                </div>
              )}
            </>
          )}
        </section>

        <section className="card pilha">
          <h2>2. Vistoria</h2>
          <div className="opcoes">
            {TIPOS.map((t) => <button key={t} type="button" className="opcao" aria-pressed={tipo === t} disabled={!proprio && tipo !== t} onClick={() => setTipo(t)}>{rotuloTipo(t)}</button>)}
          </div>
          <div className="grade-form">
            <label className="campo"><span>{a ? 'Data' : 'Data desejada'}</span><input type="date" min={diaMinimo} value={dia} onChange={(e) => { setDia(e.target.value); setHorario((x) => ({ ...x, hora: null })); }} />{!conta.gestor && <span className="ajuda">Sempre a partir de amanhã e com pelo menos 12 horas de antecedência.</span>}</label>
          </div>
          <EscolhaHorario tipo={tipo} dia={dia} regiao={conta.imob?.regiao ?? null} valor={horario} aoMudar={setHorario} atual={a ? { dia: a.dia, inicio: a.inicio, grupo: a.grupo } : null} />
          {imovel && <DadosImovelNaVistoria m2={m2} mobilia={mobilia} planejados={planejados}
            aoMudar={(x) => { if ('m2' in x) setM2(x.m2 ?? null); if ('mobilia' in x) setMobilia(x.mobilia ?? null); if ('planejados' in x) setPlanejados(x.planejados ?? null); }} />}
          <EscolhaExtras valor={extras} aoMudar={setExtras} />
        </section>

        {tipo === 'ENTRADA' && (
          <ReplicarEntrada imovelId={imovel?.id || null} codigoContrato={codCliente} valor={replicar} aoMudar={(id) => setReplicar(id)} gestor={false} />
        )}
        {temVistoriaInicial(tipo) && (
          <VistoriaInicial key={`${tipo}-${imovel?.id ?? ''}`} tipo={tipo} imovelId={imovel?.id || null} codigoContrato={codCliente} origemAtual={origemAtualImob}
            pdfAtual={a?.entrada_pdf_path ?? null} valor={inicial} aoMudar={setInicial} gestor={false} />
        )}

        <section className="card pilha">
          <h2>3. Chaves e contrato</h2>
          <div className="opcoes">
            {(Object.keys(ROTULO_CHAVES) as ChavesLocal[]).map((c) => (
              <button key={c} type="button" className="opcao" aria-pressed={chaves === c} onClick={() => setChaves(c)}><Icone nome="chave" tam={16} />{ROTULO_CHAVES[c]}</button>
            ))}
          </div>
          <CamposContato nome={contatoNome} tel={contatoTel} aoMudar={(n, t) => { setContatoNome(n); setContatoTel(t); }} />
          <EscolhaGarantia valor={garantia} aoMudar={setGarantia} obrigatoria={tipo === 'ENTRADA'} />
          <label className="campo">
            <span>Código do contrato <span className="suave" style={{ fontWeight: 500 }}>(opcional)</span></span>
            <input value={codCliente} onChange={(e) => setCodCliente(e.target.value.toUpperCase())} placeholder="Ex.: CA0028" maxLength={30} style={{ maxWidth: 260 }} />
            <span className="ajuda">O código que a sua imobiliária usa para este contrato. Ele sai no cartão do laudo e ajuda a achar a vistoria na lista.</span>
          </label>
          {proprio ? <label className="campo"><span>Observações</span><textarea value={obs} onChange={(e) => setObs(e.target.value)} /></label>
            : a?.obs ? <div><div className="suave pequeno">Observações (da Renova)</div><div>{a.obs}</div></div> : null}
          {comCores && <CaixaCoresPintura cores={cores} aoMudar={setCores} obs={proprio ? obs : a?.obs ?? ''} />}
        </section>

        <section className="card pilha">
          <div>
            <h2>4. Partes do contrato <span className="suave" style={{ fontWeight: 500 }}>(opcional)</span></h2>
            <p className="suave pequeno" style={{ margin: '4px 0 0' }}>Locadores, locatários, fiador, procurador… Só o nome é obrigatório. Os dados ficam só neste pedido e no laudo (não há cadastro de pessoas) e saem na folha de assinaturas. Dá para informar depois, na hora de imprimir.</p>
          </div>
          <EditorPartes valor={partes} aoMudar={setPartes} garantia={garantia} razoes={razoesImob.dados ?? undefined} />
        </section>

        {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        <div className="linha">
          <button className="btn btn-primario btn-g" onClick={enviar} disabled={enviando}>{a ? (enviando ? 'Salvando…' : 'Salvar alterações') : enviando ? 'Enviando…' : 'Enviar pedido'}</button>
          <button className="btn btn-g" onClick={voltar.voltar}>Cancelar</button>
        </div>
      </div>
    </>
  );
}
