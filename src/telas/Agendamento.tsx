import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BotaoCancelarVistoria } from '../ui/CancelarVistoria';
import { ReplicarEntrada } from '../ui/ReplicarEntrada';
import type { Agendado } from '../dados';
import { dados } from '../dados';
import type { Agendamento as Ag, ChavesLocal, ExtraAgenda, Garantia, Imovel, Mobilia, Parte, TipoAgenda, VistoriaResumo } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { useVoltar } from '../ui/navegacao';
import { EquipeDoAgendamento } from './EquipeVistoria';
import { VistoriaDoApp } from './VistoriaDoApp';
import { sb } from '../dados/supabase';
import { useConta } from '../conta';
import { Icone } from '../ui/Icone';
import { DadosImovelNaVistoria, EscolherImovel, FormImovel, ResumoImovel, faltasImovel, textoFaltas } from '../ui/Imovel';
import { EditorPartes, assinaturaPartes, erroPartes, partesParaSalvar } from '../ui/Partes';
import { EscolhaExtras, EscolhaGarantia } from '../ui/Garantia';
import { EscolhaHorario, horarioParaSalvar, type ValorHorario } from '../ui/Horario';
import { Ciclo, CodigoRV, etapaDe } from '../ui/Ciclo';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { FrustradaCartao } from '../ui/FrustradaCartao';
import { VistoriaInicial, enviarPdfInicial, enviarZipInicial, erroInicial, origemParaSalvar, temVistoriaInicial, type ValorInicial } from '../ui/VistoriaInicial';
import { HORARIOS, ROTULO_CHAVES, diaLongo, hojeIso, horaDe, mensagemErro, periodoDe, quandoTexto, rotuloTipo } from '../util';
import { CaixaCoresPintura, salvarCores, useCoresDoAgendamento } from '../ui/CoresPintura';
import { CamposContato, erroContato, juntarContato, separarContato } from '../ui/ContatoChaves';

const TIPOS: TipoAgenda[] = ['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'];

export default function Agendamento() {
  const { id } = useParams();
  const [qs] = useSearchParams();
  const loc = useLocation();
  // Novo com contexto: ?imovel=<id> (ficha do imóvel, contestação) e ?tipo=REVISTORIA já vêm preenchidos.
  const imovelPedido = !id ? qs.get('imovel') : null;
  const tipoPedido = TIPOS.find((t) => t === (qs.get('tipo') ?? '').toUpperCase()) ?? null;
  const inicial = useCarregar(() => (imovelPedido ? dados.imovel(imovelPedido).catch(() => null) : Promise.resolve(null)), [imovelPedido]);
  const carga = useCarregar(async () => {
    if (!id) return null;
    const a = await dados.agendamento(id);
    if (!a) throw new Error('Agendamento não encontrado.');
    const [imovel, locacao, vistoria] = await Promise.all([
      a.imovel_id ? dados.imovel(a.imovel_id) : Promise.resolve(null),
      a.locacao_id ? dados.locacao(a.locacao_id) : Promise.resolve(null),
      dados.vistoriaDoAgendamento(a).catch(() => null),
    ]);
    return { a, imovel, locacao, vistoria };
  }, [id]);
  if (carga.erro) return <Erro erro={carga.erro} tentar={carga.recarregar} />;
  if (carga.carregando || inicial.carregando) return <Carregando />;
  return <Formulario key={id ?? `novo-${loc.key}`} existente={carga.dados ?? null} diaInicial={qs.get('d') ?? hojeIso()} imovelInicial={inicial.dados ?? null} tipoInicial={tipoPedido} />;
}

function Formulario({ existente, diaInicial, imovelInicial = null, tipoInicial = null }: { existente: { a: Ag; imovel: Imovel | null; locacao: Awaited<ReturnType<typeof dados.locacao>>; vistoria: VistoriaResumo | null } | null; diaInicial: string; imovelInicial?: Imovel | null; tipoInicial?: TipoAgenda | null }) {
  const aviso = useAviso();
  const conta = useConta();
  const a = existente?.a;
  const navegar = useNavigate();
  const [criandoWeb, setCriandoWeb] = useState(false);
  async function fazerPeloWeb() {
    if (!a) return;
    if (!confirm('Fazer esta vistoria pelo web? A vistoria é criada vazia para você incluir os ambientes, os textos e as fotos pelo painel. Se um vistoriador já estiver fazendo pelo app, combine com ele antes.')) return;
    setCriandoWeb(true);
    try {
      const r = await dados.criarVistoriaWeb(a.id);
      if (!r.nova) aviso('Este agendamento já tinha uma vistoria: abrindo a que existe.');
      navegar(`/vistorias/${r.id}`);
    } catch (e) {
      aviso(mensagemErro(e), true);
      setCriandoWeb(false);
    }
  }
  const im0 = existente?.imovel ?? imovelInicial;
  const [imovel, setImovel] = useState<Imovel | null>(im0);
  const [tipo, setTipo] = useState<TipoAgenda>(((a?.tipo ?? tipoInicial ?? 'ENTRADA').toUpperCase() as TipoAgenda));
  const [dia, setDia] = useState(a?.dia ?? diaInicial);
  const voltar = useVoltar(`/agenda?d=${dia}`);
  const [horario, setHorario] = useState<ValorHorario>(() => {
    // portal_agenda.inicio: "AAAA-MM-DDTHH:MM" (acompanhada) ou "Manhã"/"Tarde" (não acompanhada).
    const periodo = periodoDe(a?.inicio);
    return {
      acompanhada: a ? !periodo && a.acompanhada !== false : true,
      hora: a && !periodo && HORARIOS.includes(horaDe(a.inicio)) ? horaDe(a.inicio) : null,
      periodo,
    };
  });
  const [feito, setFeito] = useState<(Agendado & { dia: string; quando: string; leitura?: string }) | null>(null);
  const [vist, setVist] = useState(a?.vist_email?.toLowerCase() ?? '');
  const [imobId, setImobId] = useState<string | null>(im0?.imob_id ?? null);
  const razoesImob = useCarregar(() => dados.razoesImobiliaria({ imobId }).catch(() => []), [imobId]);
  const [m2, setM2] = useState<number | null>(a?.m2 ?? im0?.m2 ?? null);
  const [mobilia, setMobilia] = useState<Mobilia | null>(a?.mobilia ?? im0?.mobilia ?? (a?.mobiliado ? 'mobiliado' : null));
  const [planejados, setPlanejados] = useState<boolean | null>(a?.planejados ?? im0?.planejados ?? null);
  const [completando, setCompletando] = useState(false);
  const [chaves, setChaves] = useState<ChavesLocal | null>(a?.chaves_local ?? null);
  const contato0 = separarContato(a?.chaves_contato);
  const [contatoNome, setContatoNome] = useState(contato0.nome);
  const [contatoTel, setContatoTel] = useState(contato0.tel);
  const chavesContato = juntarContato(contatoNome, contatoTel);
  // Partes do contrato: as do agendamento; sem elas, as antigas da locação (inquilino/locador) já aparecem preenchidas.
  const partesIniciais = a?.partes ?? [];
  const [partes, setPartes] = useState<Parte[]>(() => {
    if (a?.partes?.length) return a.partes;
    const l = existente?.locacao;
    const de = (p: { nome: string; documento: string | null; email: string | null; whats: string | null } | null | undefined, papel: Parte['papel']): Parte[] =>
      p ? [{ papel, tipo: (p.documento ?? '').replace(/\D/g, '').length === 14 ? 'pj' : 'pf', nome: p.nome, documento: p.documento, email: p.email, whats: p.whats }] : [];
    return [...de(l?.locador, 'locador'), ...de(l?.inquilino, 'locatario')];
  });
  const [garantia, setGarantia] = useState<Garantia | null>(a?.garantia ?? existente?.locacao?.garantia ?? null);
  const [extras, setExtras] = useState<ExtraAgenda[]>(a?.extras ?? []);
  const [obs, setObs] = useState(a?.obs ?? '');
  const [cores, setCores] = useCoresDoAgendamento(a?.id);
  const comCores = !/^(SAI|REV)/.test(tipo);
  // Código interno do cliente (ex.: CA0028): o do agendamento ou, sem ele, o do cadastro do imóvel.
  const codCliente0 = a?.codigo_cliente ?? im0?.codigo_imobiliaria ?? '';
  const [codCliente, setCodCliente] = useState(codCliente0);
  // Locação já ligada ao agendamento (histórico do imóvel): continua se o imóvel não mudar. O formulário não cria mais
  // locação nem pessoa — as partes do contrato ficam no próprio agendamento.
  const locacao = a?.locacao_id && (existente?.locacao?.imovel_id ?? a.imovel_id) ? { id: a.locacao_id, imovelId: (existente?.locacao?.imovel_id ?? a.imovel_id)! } : null;
  // Vistoria inicial (saída ← entrada; revistoria ← saída): do sistema, PDF anexado ou nenhuma. Tiago 08/11/2026.
  // origem_id que não é uma vistoria (UUID) é o id externo de parceiro (api-integracao): esse não se troca daqui.
  const origemExterna = !!a?.origem_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.origem_id);
  const origemAtual = origemExterna ? null : a?.origem_id ?? null;
  const [inicial, setInicialBruto] = useState<ValorInicial | null>(null);
  const setInicial = useCallback((v: ValorInicial) => setInicialBruto(v), []);
  // Replicação entrada → entrada (Tiago, 26/11/2026): origem_id numa entrada.
  const [replicar, setReplicar] = useState<string | null>(a && (a.tipo ?? '').toUpperCase().startsWith('ENT') ? origemAtual : null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [progressoZip, setProgressoZip] = useState('');

  const frus = useCarregar(() => (a ? dados.frustradas(a.dia, a.dia).catch(() => []) : Promise.resolve([])), [a?.id, a?.dia]);
  const frustrada = (frus.dados ?? []).find((f) => f.agenda_id === a?.id && f.situacao !== 'anulada');
  const membros = useCarregar(() => dados.membros(), []);
  const imobs = useCarregar(() => dados.imobiliarias(), []);
  // Região = portal_agenda.grupo (o banco deriva da imobiliária nos agendamentos novos).
  const regiao = imobs.dados?.find((i) => i.id === imobId)?.regiao ?? a?.grupo ?? null;

  // Agendamento antigo sem imob_id: acha a imobiliária pelo nome.
  useEffect(() => {
    if (!imobId && a?.empresa && imobs.dados) setImobId(imobs.dados.find((i) => i.nome === a.empresa)?.id ?? null);
  }, [imobs.dados, a?.empresa, imobId]);

  function usarImovel(i: Imovel) {
    setImovel(i);
    setCompletando(false);
    if (i.m2) setM2(i.m2);
    if (i.mobilia) setMobilia(i.mobilia);
    if (i.planejados != null) setPlanejados(i.planejados);
    if (i.imob_id) setImobId(i.imob_id);
    if (i.codigo_imobiliaria && !codCliente.trim()) setCodCliente(i.codigo_imobiliaria);
  }

  // Depois que a vistoria subiu do celular, só o Tiago altera o agendamento (o banco também trava; Tiago 05/11/2026).
  const edicao = useCarregar(async () => {
    if (!a?.id) return null;
    const r = await sb().rpc('rv_agenda_edicao', { p_agenda: a.id });
    return r.error ? null : (r.data as { subiu: boolean; pode: boolean } | null);
  }, [a?.id]);
  const travado = !!edicao.dados?.subiu && !edicao.dados?.pode;

  async function salvar() {
    setErro('');
    if (travado) return setErro('Esta vistoria já subiu do celular. Só o Tiago pode alterar o agendamento.');
    if (!imovel) return setErro('Escolha ou cadastre o imóvel.');
    // Agendamento novo: o cadastro do imóvel precisa estar completo (endereço, tipo, m², mobília e planejados).
    if (!a?.id) {
      const faltas = faltasImovel({ ...imovel, m2, mobilia, planejados });
      if (faltas.length) return setErro(`Complete o cadastro do imóvel antes de agendar. ${textoFaltas(faltas)}`);
    }
    if (!dia) return setErro('Informe a data.');
    const h = horarioParaSalvar(tipo, horario);
    if (h.erro) return setErro(h.erro);
    if (tipo === 'ENTRADA' && !garantia) return setErro('Na vistoria de entrada a garantia locatícia é obrigatória. Escolha uma opção (ou "Sem garantia").');
    const ec = erroContato(contatoNome, contatoTel);
    if (ec) return setErro(ec);
    const ep = erroPartes(partes, garantia);
    if (ep) return setErro(ep);
    // Saída e revistoria: a vistoria base é pedida, mas não trava mais o agendamento (Tiago, 01/12/2026: "solicite o
    // laudo, informe que precisa, mas libere o agendamento mesmo assim"). Sem ela, confirma e segue.
    const ei = origemExterna ? null : erroInicial(tipo, inicial, a?.entrada_pdf_path ?? null, origemAtual, true);
    if (ei && !confirm(`Falta a vistoria base: ${ei.replace(' Sem ele a saída não pode ser agendada.', '')}\n\nAgendar mesmo assim? Você pode anexar depois, editando o agendamento; o vistoriador começa sem a entrada.`)) return;
    if (salvando) return;
    setSalvando(true);
    const im = imovel;
    try {
      const r = await dados.salvarAgendamento({
        id: a?.id, imovel, tipo, dia, hora: h.hora, acompanhada: h.acompanhada, vist_email: vist, imob_id: imobId, m2, mobilia, planejados,
        chaves_local: chaves, chaves_contato: chavesContato,
        ...(codCliente.trim() !== codCliente0.trim() || (!a && codCliente.trim()) ? { codigo_cliente: codCliente } : {}),
        locacao_id: locacao && locacao.imovelId === im.id ? locacao.id : null, garantia, obs,
        // extras (telhado, drone): só manda quando mudaram (ou no agendamento novo, quando há algum)
        ...((a ? (a.extras ?? []).join() !== extras.join() : extras.length > 0) ? { extras } : {}),
        ...(temVistoriaInicial(tipo) && !origemExterna ? { origem_id: origemParaSalvar(inicial, origemAtual) } : {}),
        ...(tipo === 'ENTRADA' && !origemExterna && (replicar ?? null) !== (origemAtual ?? null) ? { origem_id: replicar } : {}),
        // só manda as partes quando mudaram (agendamento novo: quando há alguma)
        ...(assinaturaPartes(partes) !== assinaturaPartes(partesIniciais) ? { partes: partesParaSalvar(partes) } : {}),
      });
      const avisoCores = comCores ? await salvarCores(r.id, cores) : '';
      if (avisoCores) aviso(avisoCores, true);
      aviso(a ? 'Agendamento salvo.' : 'Agendamento criado.');
      // PDF da vistoria inicial: sobe agora (já com o id do agendamento) e a Nova lê no servidor.
      const leitura = [
        temVistoriaInicial(tipo) && inicial?.modo === 'pdf' && inicial.arquivo ? await enviarPdfInicial(r.id, tipo, inicial.arquivo) : '',
        tipo === 'SAIDA' && inicial?.modo === 'pdf' && inicial.zip ? await enviarZipInicial(r.id, inicial.zip, (f, t) => setProgressoZip(`Subindo as fotos da entrada ${f}/${t}…`)) : '',
      ].filter(Boolean).join(' ');
      setFeito({ ...r, codigo_rv: r.codigo_rv ?? a?.codigo_rv ?? null, dia, quando: quandoTexto({ inicio: h.periodo ? h.hora : `${dia}T${h.hora}` }), leitura });
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
      setProgressoZip('');
    }
  }

  if (feito) {
    const nomeVist = membros.dados?.find((m) => m.email.toLowerCase() === vist)?.nome ?? null;
    return <Confirmacao f={feito} vist={nomeVist} endereco={imovel ? imovel.logradouro : ''}
      texto={feito.leitura ? `${nomeVist ? `Já aparece no app de ${nomeVist}.` : 'Sem vistoriador ainda: atribua pela agenda.'} ${feito.leitura}` : undefined} />;
  }

  return (
    <>
      <Topo titulo={a ? 'Editar agendamento' : 'Novo agendamento'} voltar={{ para: `/agenda?d=${dia}`, texto: 'Agenda' }} sub={a ? <span className="linha" style={{ gap: 8 }}><CodigoRV c={a.codigo_rv} />{a.imovel}</span> : undefined} />
      <div className="pilha" style={{ maxWidth: 880 }}>
        {frustrada && <FrustradaCartao f={frustrada} aoMudar={frus.recarregar} />}
        {a && (
          <section className="card">
            <Ciclo etapa={etapaDe({ situacao: existente?.vistoria?.situacao, vist: a.vist_email, temVistoria: !!existente?.vistoria })} liberadaIa={!!existente?.vistoria?.liberada_pela_ia} />
            {existente?.vistoria && <Link className="btn btn-p" style={{ marginTop: 10 }} to={`/vistorias/${existente.vistoria.id}`}><Icone nome="vistoria" tam={16} />Abrir a vistoria</Link>}
            {/* Equipe Renova: monta a vistoria deste agendamento pelo painel, sem o app (Tiago, 18/11/2026). */}
            {conta.gestor && !existente?.vistoria && !frustrada && (
              <div className="pilha" style={{ gap: 4, marginTop: 10 }}>
                <button type="button" className="btn btn-marinho" style={{ alignSelf: 'flex-start' }} disabled={criandoWeb} onClick={fazerPeloWeb}><Icone nome="vistoria" tam={16} />{criandoWeb ? 'Criando…' : 'Fazer pelo web'}</button>
                <span className="suave pequeno">Cria a vistoria deste agendamento para você incluir os ambientes, os textos e as fotos pelo painel, sem o app. Não precisa de vistoriador: no laudo sai "Renova Vistorias", só com a assinatura da Renova. As fotos ficam com a data e a hora do envio.</span>
              </div>
            )}
          </section>
        )}
        {a && conta.gestor && <VistoriaDoApp agendaId={a.id} />}
        <section className="card pilha">
          <h2>1. Imóvel</h2>
          {imovel && completando ? (
            <FormImovel inicial={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} textoSalvar="Salvar cadastro do imóvel" aoCancelar={() => setCompletando(false)} aoSalvar={usarImovel} />
          ) : imovel ? (
            <>
              <div className="linha-entre" style={{ alignItems: 'flex-start' }}>
                <ResumoImovel i={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} />
                <div className="linha" style={{ gap: 6 }}>
                  <button className="btn btn-p" onClick={() => setCompletando(true)}>Editar cadastro</button>
                  <button className="btn btn-p" onClick={() => setImovel(null)}>Trocar imóvel</button>
                </div>
              </div>
              {(() => {
                const f = faltasImovel({ ...imovel, m2, mobilia, planejados });
                return f.length ? <div className="aviso aviso-info pequeno"><Icone nome="alerta" />Cadastro do imóvel incompleto. {textoFaltas(f)} Complete em “Editar cadastro” ou nos campos abaixo.</div> : null;
              })()}
            </>
          ) : (
            <>
              {a && !a.imovel_id && <div className="aviso aviso-info pequeno"><Icone nome="info" />Este agendamento é do painel antigo ({a.imovel}). Escolha o imóvel no cadastro único para ligar os dois.</div>}
              <EscolherImovel aoEscolher={usarImovel} />
            </>
          )}
        </section>

        <section className="card pilha">
          <h2>2. Vistoria</h2>
          <div className="campo">
            <span>Tipo</span>
            <div className="opcoes">
              {TIPOS.map((t) => <button key={t} type="button" className="opcao" aria-pressed={tipo === t} onClick={() => setTipo(t)}>{rotuloTipo(t)}</button>)}
            </div>
          </div>
          <div className="grade-form">
            <label className="campo"><span>Data</span><input type="date" value={dia} onChange={(e) => { setDia(e.target.value); setHorario((h) => ({ ...h, hora: null })); }} /></label>
            <label className="campo">
              <span>Vistoriador</span>
              <select value={vist} onChange={(e) => setVist(e.target.value)}>
                <option value="">A definir</option>
                {(membros.dados ?? []).map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
              </select>
            </label>
            <label className="campo">
              <span>Imobiliária</span>
              <select value={imobId ?? ''} onChange={(e) => setImobId(e.target.value || null)}>
                <option value="">—</option>
                {(imobs.dados ?? []).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </select>
            </label>
            <label className="campo"><span>Código do contrato</span><input value={codCliente} onChange={(e) => setCodCliente(e.target.value.toUpperCase())} placeholder="Ex.: CA0028" maxLength={30} title="O código do contrato (ou do imóvel) na imobiliária. Aparece na lista de vistorias e no cartão do laudo, junto com o código da Renova." /></label>
          </div>
          <EscolhaHorario tipo={tipo} dia={dia} regiao={regiao} valor={horario} aoMudar={setHorario} atual={a ? { dia: a.dia, inicio: a.inicio, grupo: a.grupo } : null} />
          {imovel && <DadosImovelNaVistoria m2={m2} mobilia={mobilia} planejados={planejados}
            aoMudar={(x) => { if ('m2' in x) setM2(x.m2 ?? null); if ('mobilia' in x) setMobilia(x.mobilia ?? null); if ('planejados' in x) setPlanejados(x.planejados ?? null); }} />}
        </section>

        {tipo === 'ENTRADA' && !origemExterna && (
          <ReplicarEntrada imovelId={imovel?.id ?? null} codigoContrato={codCliente} valor={replicar} aoMudar={(id) => setReplicar(id)} gestor />
        )}
        {temVistoriaInicial(tipo) && (
          <VistoriaInicial key={`${tipo}-${imovel?.id ?? ''}`} tipo={tipo} imovelId={imovel?.id ?? null} codigoContrato={codCliente} origemAtual={origemAtual}
            pdfAtual={a?.entrada_pdf_path ?? null} zipAtual={a?.entrada_zip_path ?? null} valor={inicial} aoMudar={setInicial} gestor />
        )}

        {a && <EquipeDoAgendamento agendaId={a.id} vistEmail={a.vist_email ?? ''} />}

        <section className="card pilha">
          <h2>3. Chaves</h2>
          <div className="campo">
            <span>Onde estão as chaves</span>
            <div className="opcoes">
              {(Object.keys(ROTULO_CHAVES) as ChavesLocal[]).map((c) => (
                <button key={c} type="button" className="opcao" aria-pressed={chaves === c} onClick={() => setChaves(chaves === c ? null : c)}><Icone nome="chave" tam={16} />{ROTULO_CHAVES[c]}</button>
              ))}
            </div>
          </div>
          <CamposContato nome={contatoNome} tel={contatoTel} aoMudar={(n, t) => { setContatoNome(n); setContatoTel(t); }} />
        </section>

        <section className="card pilha">
          <div>
            <h2>4. Partes do contrato <span className="suave" style={{ fontWeight: 500 }}>(opcional)</span></h2>
            <p className="suave pequeno" style={{ margin: '4px 0 0' }}>Locadores, locatários, fiador, procurador… Só o nome é obrigatório. Os dados ficam só neste agendamento e no laudo (não há cadastro de pessoas) e saem na folha de assinaturas.</p>
          </div>
          <EditorPartes valor={partes} aoMudar={setPartes} garantia={garantia} razoes={razoesImob.dados ?? undefined} />
        </section>

        <section className="card pilha">
          <h2>5. Contrato</h2>
          <EscolhaGarantia valor={garantia} aoMudar={setGarantia} obrigatoria={tipo === 'ENTRADA'} />
          <EscolhaExtras valor={extras} aoMudar={setExtras} />
          <label className="campo"><span>Observações para o vistoriador</span><textarea value={obs} onChange={(e) => setObs(e.target.value)} /></label>
          {comCores && <CaixaCoresPintura cores={cores} aoMudar={setCores} obs={obs} />}
        </section>

        {edicao.dados?.subiu && (travado
          ? <div className="aviso aviso-erro" role="note"><Icone nome="alerta" />Esta vistoria já subiu do celular. Só o Tiago pode alterar o agendamento.</div>
          : <div className="aviso" role="note"><Icone nome="alerta" />A vistoria já subiu do celular. Endereço, imobiliária, tipo e metragem alterados aqui vão para a vistoria e o laudo.</div>)}
        {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        <div className="linha">
          <button className="btn btn-primario btn-g" onClick={salvar} disabled={salvando || travado}>{salvando ? (progressoZip || 'Salvando…') : a ? 'Salvar alterações' : 'Criar agendamento'}</button>
          <button className="btn btn-g" onClick={voltar.voltar}>Voltar</button>
          {a && (conta.gestor || !edicao.dados?.subiu) && <><span className="cresce" /><BotaoCancelarVistoria agendaId={a.id} aoCancelar={() => navegar('/agenda')} /></>}
        </div>
      </div>
    </>
  );
}

export function Confirmacao({ f, vist, endereco, voltar = '/agenda', texto }: { f: Agendado & { dia: string; quando: string }; vist?: string | null; endereco?: string; voltar?: string; texto?: string }) {
  return (
    <div className="card confirmacao" style={{ maxWidth: 560, margin: '24px auto' }}>
      <div className="icone-grande-ok"><Icone nome="ok" tam={30} /></div>
      <h1 style={{ fontSize: '1.3rem' }}>Agendado{f.codigo_rv ? ' · ' : ''}{f.codigo_rv && <CodigoRV c={f.codigo_rv} grande />}</h1>
      <p style={{ margin: '8px 0 0' }}>{diaLongo(f.dia)} · {f.quando}</p>
      {endereco && <p className="suave" style={{ margin: '4px 0 0' }}>{endereco}</p>}
      <p className="suave pequeno">{texto ?? (vist ? `Já aparece no app de ${vist}.` : 'Sem vistoriador ainda: atribua pela agenda.')} Use o código para acompanhar esta vistoria.</p>
      <div className="linha" style={{ justifyContent: 'center', marginTop: 12 }}>
        <Link className="btn btn-primario" to={`${voltar}${voltar.includes('?') ? '&' : '?'}d=${f.dia}`}>Ver na agenda</Link>
        <Link className="btn" to="/agenda/novo">Novo agendamento</Link>
      </div>
    </div>
  );
}
