// Pedidos externos (Tiago, 02/12/2026): pedidos de vistoria feitos pela página pública /agendar por corretores,
// locadores e locatários avulsos. Entram PENDENTES; a equipe confirma (vira agendamento na imobiliária
// "Renova Vistorias", com imóvel, partes e cliente avulso criados) ou recusa com motivo. O cliente é avisado por e-mail.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO, URL_PAINEL } from '../config';
import { sb } from '../dados/supabase';
import { Topo } from '../ui/Layout';
import { ModalCobranca } from '../ui/CobrancaExterna';
import { irNoPortal, usePodeNoPortal } from '../ui/portal';
import { ROTULO_GARANTIA, rotuloGarantia } from '../ui/Garantia';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, Modal, Vazio, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, ehSabado, horariosDoDia, mensagemErro } from '../util';

interface ParteP { papel?: string; papel_livre?: string | null; nome?: string; documento?: string | null }
interface Pedido {
  id: string; codigo: string; cpf_cnpj: string; nome: string; email: string; telefone: string; papel: string; tipo: string;
  cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string;
  tipo_imovel: string; m2: number | null; mobilia: string | null; chaves_local: string | null; chaves_contato: string | null;
  dia_desejado: string; periodo: string | null; garantia: string | null; planejados: boolean | null; acompanhada: boolean | null; extras: string[] | null; codigo_contrato: string | null; partes: ParteP[] | null; obs: string | null;
  status: 'pendente' | 'confirmado' | 'recusado' | 'cancelado'; motivo: string | null; agenda_id: string | null;
  criado_em: string; decidido_em: string | null; decidido_por: string | null;
  agenda: { dia: string; inicio: string; codigo_rv: string | null; vist_nome: string | null } | null;
  avulsa: { id: number; valor: number; status: string; vencimento: string | null; link: string | null } | null;
}

const LINK_PUBLICO = `${URL_PAINEL}agendar`;
const docBr = (d: string) => (d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'));
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const PERIODO: Record<string, string> = { manha: 'manhã', tarde: 'tarde', qualquer: 'qualquer horário' };

interface Alteracao { id: number; assunto: string; texto: string; criado_em: string; visto_em: string | null; resposta: string | null }
interface Cobranca { id: number; valor: number; status: string; vencimento: string | null; link: string | null; asaas: string | null; nota: string | null }
type PedidoA = Pedido & { cliente_id: number | null; vistoria: { id: string; situacao: string | null } | null; avulsa: Cobranca | null; alteracoes: Alteracao[] };
interface CobrancaManual extends Cobranca { descricao: string; criado_em: string; cliente: { nome: string; cpf_cnpj: string; email: string | null; telefone: string | null } | null }
interface Painel { pedidos: PedidoA[]; cobrancas: CobrancaManual[] }

type Etapa = 'confirmar' | 'agendada' | 'revisao' | 'cobrar' | 'aguardando' | 'paga' | 'encerrado';
const ETAPAS: { id: Etapa; nome: string; ajuda: string; selo: string }[] = [
  { id: 'confirmar', nome: 'A confirmar', ajuda: 'Pedido novo: confirme a data ou recuse', selo: 'selo-aviso' },
  { id: 'agendada', nome: 'Agendadas', ajuda: 'Confirmadas, aguardando a vistoria', selo: 'selo-azul' },
  { id: 'revisao', nome: 'Em revisão', ajuda: 'Vistoria feita, ainda não liberada', selo: 'selo-laranja' },
  { id: 'cobrar', nome: 'A cobrar', ajuda: 'Liberadas sem boleto: digite o valor', selo: 'selo-vermelho' },
  { id: 'aguardando', nome: 'Aguardando pagamento', ajuda: 'Boleto emitido', selo: 'selo-marinho' },
  { id: 'paga', nome: 'Pagas', ajuda: 'Pagamento confirmado', selo: 'selo-verde' },
];
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
const pago = (c: Cobranca | null) => !!c && (c.status === 'paga' || PAGO.includes(c.asaas ?? ''));
const LIBERADA = ['liberada', 'em_contestacao', 'encerrada'];
function etapaDe(p: PedidoA): Etapa {
  if (p.status === 'pendente') return 'confirmar';
  if (p.status !== 'confirmado') return 'encerrado';
  if (pago(p.avulsa)) return 'paga';
  if (p.avulsa?.link && p.avulsa.status !== 'cancelada') return 'aguardando';
  if (p.vistoria && LIBERADA.includes(p.vistoria.situacao ?? '')) return 'cobrar';
  if (p.vistoria) return 'revisao';
  return 'agendada';
}
const hojeIso = () => new Date().toISOString().slice(0, 10);
const vencida = (c: Cobranca | null) => !!c?.vencimento && !pago(c) && c.vencimento < hojeIso();
const ASSUNTO: Record<string, string> = { data: 'Data ou horário', endereco: 'Endereço ou imóvel', partes: 'Nomes das partes', chaves: 'Chaves ou acesso', documento: 'Correção no documento', cobranca: 'Boleto ou cobrança', cancelar: 'Cancelar o pedido', outro: 'Outro' };

// Modo demonstração (?demo=1): dados fictícios para mostrar a tela.
function demoPainel(): Painel {
  const base = { cep: '13010000', bairro: 'Centro', cidade: 'Campinas', uf: 'SP', tipo_imovel: 'apartamento', mobilia: 'sem', chaves_local: 'portaria', chaves_contato: 'Portaria · (19) 3333-0000', periodo: 'manha',
    partes: [{ papel: 'locador', nome: 'MARIA SOUZA' }, { papel: 'locatario', nome: 'JOÃO PEREIRA' }], obs: null, motivo: null, decidido_em: null, decidido_por: null, planejados: false, acompanhada: false, extras: [], codigo_contrato: null, cliente_id: 1, complemento: '' };
  const p = (n: number, x: Partial<PedidoA>): PedidoA => ({ ...base, id: `d${n}`, codigo: `PE-DEMO0${n}`, cpf_cnpj: '52998224725', nome: 'Cliente Exemplo ' + n, email: `cliente${n}@exemplo.com`, telefone: '(19) 99999-000' + n, papel: 'locador', tipo: 'ENTRADA',
    logradouro: 'Rua das Acácias', numero: String(100 + n * 10), m2: 60 + n * 5, dia_desejado: '2026-12-08', garantia: 'fiador', status: 'confirmado', agenda_id: null, criado_em: '2026-12-01T10:00:00', agenda: null, vistoria: null, avulsa: null, alteracoes: [], ...x } as PedidoA);
  const ag = { dia: '2026-12-08', inicio: '2026-12-08T09:00:00', codigo_rv: 'REVIST-2026-00999', vist_nome: 'Vistoriador Exemplo' };
  return {
    pedidos: [
      p(1, { status: 'pendente', garantia: 'caucao', papel: 'corretor' }),
      p(2, { agenda: ag, agenda_id: 'x', alteracoes: [{ id: 1, assunto: 'data', texto: 'Preciso mudar a data para 10/12 de manhã, o locatário só entrega as chaves no dia 09.', criado_em: '2026-12-02T15:20:00', visto_em: null, resposta: null }] }),
      p(3, { agenda: ag, agenda_id: 'x', vistoria: { id: 'v3', situacao: 'em_revisao' }, tipo: 'SAIDA', garantia: null }),
      p(4, { agenda: ag, agenda_id: 'x', vistoria: { id: 'v4', situacao: 'liberada' } }),
      p(5, { agenda: ag, agenda_id: 'x', vistoria: { id: 'v5', situacao: 'liberada' }, avulsa: { id: 5, valor: 280, status: 'cobrada', vencimento: '2026-12-14', link: '#', asaas: 'PENDING', nota: null } }),
      p(6, { agenda: ag, agenda_id: 'x', vistoria: { id: 'v6', situacao: 'liberada' }, avulsa: { id: 6, valor: 350, status: 'paga', vencimento: '2026-11-28', link: '#', asaas: 'RECEIVED', nota: 'AUTHORIZED' } }),
    ],
    cobrancas: [{ id: 9, descricao: 'Vistoria de constatação · Av. Brasil, 500', valor: 420, status: 'cobrada', vencimento: '2026-12-10', link: '#', asaas: 'PENDING', nota: null, criado_em: '2026-11-30T09:00:00', cliente: { nome: 'Construtora Exemplo Ltda', cpf_cnpj: '11222333000181', email: 'financeiro@exemplo.com', telefone: null } }],
  };
}

async function carregar(): Promise<Painel> {
  if (DEMO) return demoPainel();
  const { data, error } = await sb().rpc('rv_avulsas_painel');
  if (error) throw error;
  return data as Painel;
}

/** Vistorias avulsas (Tiago, 02/12/2026): um lugar só para pedidos do link público, agendamento, vistoria, cobrança e
 *  solicitações de alteração. Cada pedido mostra a etapa em que está e o próximo passo. */
export default function Avulsas() {
  const aviso = useAviso();
  const l = useCarregar(carregar, [], [], { aoVivo: 60_000 });
  const [filtro, setFiltro] = useState<Etapa | 'todas' | 'alteracoes' | 'manuais' | 'encerrado'>('todas');
  const [busca, setBusca] = useState('');
  const [confirmar, setConfirmar] = useState<PedidoA | null>(null);
  const [recusar, setRecusar] = useState<PedidoA | null>(null);
  const [cobrar, setCobrar] = useState<PedidoA | null>(null);
  const [tratar, setTratar] = useState<{ p: PedidoA; a: Alteracao } | null>(null);
  const noPortalAvulsas = usePodeNoPortal('avulsas');
  async function copiar() { try { await navigator.clipboard.writeText(LINK_PUBLICO); aviso('Link copiado.'); } catch { aviso(LINK_PUBLICO); } }
  async function avisarCliente(p: PedidoA) {
    try {
      const { error } = await sb().rpc('rv_pedido_externo_avisar_liberada', { p_vistoria: p.vistoria!.id });
      if (error) throw error;
      aviso(`E-mail de vistoria liberada reenviado para ${p.email}.`);
    } catch (e) { aviso(mensagemErro(e)); }
  }
  const pedidos = l.dados?.pedidos ?? [];
  const manuais = l.dados?.cobrancas ?? [];
  const conta = (e: Etapa) => pedidos.filter((p) => etapaDe(p) === e).length;
  const comAlteracao = pedidos.filter((p) => p.alteracoes.some((a) => !a.visto_em));
  const q = busca.trim().toLowerCase();
  const visiveis = pedidos.filter((p) => (filtro === 'todas' ? etapaDe(p) !== 'encerrado' : filtro === 'alteracoes' ? comAlteracao.includes(p) : etapaDe(p) === filtro)
    && (!q || [p.codigo, p.nome, p.cpf_cnpj, p.email, p.logradouro, p.agenda?.codigo_rv].some((t) => (t ?? '').toLowerCase().includes(q))));
  const aReceber = pedidos.filter((p) => etapaDe(p) === 'aguardando').reduce((t, p) => t + +(p.avulsa?.valor ?? 0), 0) + manuais.filter((c) => c.link && !pago(c) && c.status !== 'cancelada').reduce((t, c) => t + +c.valor, 0);
  const recebido = pedidos.filter((p) => etapaDe(p) === 'paga').reduce((t, p) => t + +(p.avulsa?.valor ?? 0), 0) + manuais.filter((c) => pago(c)).reduce((t, c) => t + +c.valor, 0);
  return (
    <>
      <Topo titulo="Vistorias avulsas" sub="Pedidos do link público, agendamento, vistoria e cobrança em um lugar só.">
        <button className="btn" onClick={copiar} title={LINK_PUBLICO}>Copiar link público</button>
        {noPortalAvulsas && <button className="btn" onClick={() => irNoPortal('avulsas')} title="Cobrança avulsa digitada à mão, cancelar cobrança, nota fiscal">Cobrança manual e notas</button>}
      </Topo>
      {l.erro ? <Erro erro={l.erro} tentar={l.recarregar} /> : !l.dados ? <Carregando /> : (
        <>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: 12 }}>
            {ETAPAS.map((e) => (
              <button key={e.id} type="button" className="card" aria-pressed={filtro === e.id} title={e.ajuda} onClick={() => setFiltro(filtro === e.id ? 'todas' : e.id)}
                style={{ textAlign: 'left', cursor: 'pointer', display: 'grid', gap: 2, outline: filtro === e.id ? '2px solid var(--brand, #182F50)' : 'none' }}>
                <span style={{ fontSize: 26, fontWeight: 800 }}>{conta(e.id)}</span>
                <span className="forte pequeno">{e.nome}</span>
                <span className="suave pequeno">{e.ajuda}</span>
              </button>
            ))}
          </div>
          <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
            <button className={`btn btn-p ${filtro === 'todas' ? 'btn-marinho' : ''}`} onClick={() => setFiltro('todas')}>Em andamento ({pedidos.filter((p) => etapaDe(p) !== 'encerrado').length})</button>
            <button className={`btn btn-p ${filtro === 'alteracoes' ? 'btn-marinho' : ''}`} onClick={() => setFiltro('alteracoes')}>Alterações pedidas ({comAlteracao.length})</button>
            <button className={`btn btn-p ${filtro === 'manuais' ? 'btn-marinho' : ''}`} onClick={() => setFiltro('manuais')}>Cobranças manuais ({manuais.length})</button>
            <button className={`btn btn-p ${filtro === 'encerrado' ? 'btn-marinho' : ''}`} onClick={() => setFiltro('encerrado')}>Recusados ({conta('encerrado')})</button>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF, código ou endereço" style={{ flex: '1 1 220px', minWidth: 0 }} />
            <span className="pequeno"><span className="suave">A receber </span><b>{reais(aReceber)}</b><span className="suave"> · recebido </span><b>{reais(recebido)}</b></span>
          </div>

          {filtro === 'manuais' ? (
            manuais.length === 0 ? <Vazio texto="Nenhuma cobrança avulsa manual." /> : (
              <div className="card" style={{ overflowX: 'auto' }}>
                <table className="tabela">
                  <thead><tr><th>Cliente</th><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Situação</th><th /></tr></thead>
                  <tbody>
                    {manuais.map((c) => (
                      <tr key={c.id}>
                        <td><div className="forte">{c.cliente?.nome ?? 'Sem cliente'}</div><div className="suave pequeno">{c.cliente ? docBr(c.cliente.cpf_cnpj.replace(/\D/g, '')) : ''}</div></td>
                        <td>{c.descricao}</td>
                        <td>{reais(+c.valor)}</td>
                        <td>{c.vencimento ? dataBr(c.vencimento) : ''}</td>
                        <td><SeloCobranca c={c} /></td>
                        <td>{c.link && <a className="btn btn-p" href={c.link} target="_blank" rel="noreferrer">Boleto</a>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : visiveis.length === 0 ? <Vazio texto="Nenhuma vistoria avulsa aqui." /> : (
            <div style={{ display: 'grid', gap: 12 }}>
              {visiveis.map((p) => {
                const et = etapaDe(p); const info = ETAPAS.find((e) => e.id === et);
                const pend = p.alteracoes.filter((a) => !a.visto_em);
                return (
                  <section key={p.id} className="card" style={{ display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <b>{p.codigo}</b>
                      <span className={`selo ${info?.selo ?? ''}`}>{info?.nome ?? p.status}</span>
                      <span className="selo">{p.tipo}</span>
                      {p.agenda?.codigo_rv && <span className="suave pequeno">{p.agenda.codigo_rv}</span>}
                      {vencida(p.avulsa) && <span className="selo selo-vermelho">boleto vencido</span>}
                      {pend.length > 0 && <span className="selo selo-aviso">alteração pedida</span>}
                      <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {et === 'confirmar' && <><button className="btn btn-p" onClick={() => setRecusar(p)}>Recusar</button><button className="btn btn-p btn-ok" onClick={() => setConfirmar(p)}><Icone nome="ok" />Confirmar</button></>}
                        {p.agenda_id && !p.vistoria && <Link className="btn btn-p" to={`/agenda/${p.agenda_id}`}>Abrir agendamento</Link>}
                        {p.vistoria && <Link className="btn btn-p" to={`/vistorias/${p.vistoria.id}`}>{et === 'revisao' ? 'Revisar e liberar' : 'Abrir vistoria'}</Link>}
                        {et === 'cobrar' && <button className="btn btn-p btn-ok" onClick={() => setCobrar(p)}>Cobrar e avisar o cliente</button>}
                        {p.avulsa?.link && <a className="btn btn-p" href={p.avulsa.link} target="_blank" rel="noreferrer">Boleto</a>}
                        {(et === 'aguardando' || et === 'paga') && p.vistoria && <button className="btn btn-p" onClick={() => void avisarCliente(p)} title="Reenvia o e-mail com o link do documento e do boleto">Reenviar e-mail</button>}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                      <div>
                        <div className="suave pequeno">Quem pediu ({p.papel})</div>
                        <div className="forte">{p.nome}</div>
                        <div className="pequeno">{docBr(p.cpf_cnpj)} · {p.telefone}</div>
                        <div className="pequeno">{p.email}</div>
                      </div>
                      <div>
                        <div className="suave pequeno">Imóvel</div>
                        <div className="forte">{p.logradouro}, {p.numero}{p.complemento ? ` - ${p.complemento}` : ''}</div>
                        <div className="pequeno">{p.bairro} · {p.cidade}/{p.uf}</div>
                        <div className="pequeno">{p.tipo_imovel}{p.m2 ? ` · ${String(p.m2).replace('.', ',')} m²` : ''}{p.mobilia ? ` · ${p.mobilia}` : ''}{p.planejados ? ' · planejados' : ''}</div>
                      </div>
                      <div>
                        <div className="suave pequeno">Vistoria</div>
                        <div className="forte">{p.agenda ? `${dataBr(p.agenda.dia)} ${/^\d{4}-/.test(p.agenda.inicio) ? `às ${p.agenda.inicio.slice(11, 16)}` : `(${p.agenda.inicio.toLowerCase()})`}` : `Deseja ${dataBr(p.dia_desejado)}${p.periodo ? ` (${PERIODO[p.periodo] ?? p.periodo})` : ''}`}</div>
                        <div className="pequeno">{p.agenda?.vist_nome ?? (p.agenda ? 'Sem vistoriador definido' : 'Aguardando confirmação')}</div>
                        <div className="pequeno">Garantia: {rotuloGarantia(p.garantia) ?? 'não informada'} · {p.acompanhada ? 'acompanhada' : 'sem acompanhamento'}</div>
                      </div>
                      <div>
                        <div className="suave pequeno">Cobrança</div>
                        {p.avulsa ? <><div className="forte">{reais(+p.avulsa.valor)}</div><div className="pequeno">{p.avulsa.vencimento ? `vence ${dataBr(p.avulsa.vencimento)}` : ''}</div><div><SeloCobranca c={p.avulsa} /></div></>
                          : <div className="pequeno">{et === 'cobrar' ? 'Vistoria liberada: falta emitir o boleto.' : 'O boleto é emitido na liberação.'}</div>}
                      </div>
                    </div>
                    {(!!p.partes?.length || p.chaves_local || p.chaves_contato || p.obs || p.extras?.length || p.codigo_contrato) && (
                      <div className="pequeno suave">
                        {[p.partes?.length ? `Partes: ${p.partes.map((x) => `${x.papel_livre || x.papel}: ${x.nome}`).join(' · ')}` : '', (p.chaves_local || p.chaves_contato) ? `Chaves: ${[p.chaves_local, p.chaves_contato].filter(Boolean).join(' · ')}` : '',
                          p.extras?.length ? `Extras: ${p.extras.join(', ')}` : '', p.codigo_contrato ? `Contrato ${p.codigo_contrato}` : '', p.obs ? `Obs.: ${p.obs}` : ''].filter(Boolean).join('  |  ')}
                      </div>
                    )}
                    {p.status === 'recusado' && p.motivo && <div className="pequeno"><span className="suave">Motivo da recusa: </span>{p.motivo}</div>}
                    {pend.map((a) => (
                      <div key={a.id} className="aviso" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ flex: '1 1 260px' }}><b>Alteração pedida ({ASSUNTO[a.assunto] ?? 'Outro'}):</b> {a.texto} <span className="suave pequeno">· {dataHoraBr(a.criado_em)}</span></span>
                        <button className="btn btn-p" onClick={() => setTratar({ p, a })}>Responder / marcar tratada</button>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
      {confirmar && <ModalConfirmar p={confirmar} aoFechar={() => setConfirmar(null)} aoFeito={() => { setConfirmar(null); l.recarregar(); }} />}
      {recusar && <ModalRecusar p={recusar} aoFechar={() => setRecusar(null)} aoFeito={() => { setRecusar(null); l.recarregar(); }} />}
      {cobrar && cobrar.vistoria && <ModalCobranca vistoriaId={cobrar.vistoria.id} ped={{ ...cobrar, avulsa: cobrar.avulsa ? { ...cobrar.avulsa } : null }} aoFechar={() => setCobrar(null)} aoConcluir={() => { setCobrar(null); l.recarregar(); }} />}
      {tratar && <ModalTratar p={tratar.p} a={tratar.a} aoFechar={() => setTratar(null)} aoFeito={() => { setTratar(null); l.recarregar(); }} />}
    </>
  );
}

function SeloCobranca({ c }: { c: Cobranca }) {
  if (pago(c)) return <span className="selo selo-verde">paga{c.nota === 'AUTHORIZED' ? ' · nota emitida' : ''}</span>;
  if (c.status === 'cancelada') return <span className="selo">cancelada</span>;
  if (!c.link) return <span className="selo selo-aviso">sem boleto</span>;
  return <span className={`selo ${vencida(c) ? 'selo-vermelho' : 'selo-marinho'}`}>{vencida(c) ? 'vencida' : 'aguardando pagamento'}</span>;
}

function ModalTratar({ p, a, aoFechar, aoFeito }: { p: PedidoA; a: Alteracao; aoFechar: () => void; aoFeito: () => void }) {
  const aviso = useAviso();
  const [resposta, setResposta] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar() {
    setSalvando(true); setErro('');
    try {
      const { error } = await sb().rpc('rv_pedido_externo_alteracao_tratar', { p_id: a.id, p_resposta: resposta.trim() || null });
      if (error) throw error;
      aviso(resposta.trim() ? `Resposta enviada para ${p.email}.` : 'Marcada como tratada.');
      aoFeito();
    } catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }
  return (
    <Modal titulo={`Alteração pedida · ${p.codigo}`} aoFechar={aoFechar} largura={520}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-ok" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : resposta.trim() ? 'Responder e marcar como tratada' : 'Marcar como tratada'}</button></>}>
      <div className="aviso" style={{ display: 'grid', gap: 4 }}><span className="suave pequeno">{ASSUNTO[a.assunto] ?? 'Outro'} · {p.nome} · {dataHoraBr(a.criado_em)}</span><b style={{ whiteSpace: 'pre-wrap' }}>{a.texto}</b></div>
      <label className="campo"><span>Resposta para o cliente (opcional, vai por e-mail)</span><textarea value={resposta} maxLength={1000} rows={3} onChange={(e) => setResposta(e.target.value)} /></label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

function ModalConfirmar({ p, aoFechar, aoFeito }: { p: Pedido; aoFechar: () => void; aoFeito: () => void }) {
  const aviso = useAviso();
  const [dia, setDia] = useState(p.dia_desejado.slice(0, 10));
  // Mesma regra do agendamento padrão: sem acompanhamento = período (Manhã/Tarde); acompanhada (e toda saída) = horário fixo.
  const fixa = p.tipo === 'SAIDA';
  const [acomp, setAcomp] = useState(fixa || !!p.acompanhada);
  const [hora, setHora] = useState(fixa || p.acompanhada ? '' : p.periodo === 'tarde' ? 'Tarde' : p.periodo === 'manha' ? 'Manhã' : '');
  const [garantia, setGarantia] = useState(p.garantia ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar() {
    setSalvando(true); setErro('');
    try {
      const { data, error } = await sb().rpc('rv_pedido_externo_confirmar', { p_id: p.id, p_dia: dia, p_hora: hora, p_acompanhada: acomp, p_garantia: garantia || null, p_vist: null });
      if (error) throw error;
      aviso(`Pedido confirmado${(data as { codigo_rv?: string })?.codigo_rv ? `: ${(data as { codigo_rv?: string }).codigo_rv}` : ''}. O cliente foi avisado por e-mail; escolha o vistoriador na Agenda.`);
      aoFeito();
    } catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }
  return (
    <Modal titulo={`Confirmar ${p.codigo}`} aoFechar={aoFechar} largura={520}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-ok" disabled={salvando || !dia || !hora} onClick={salvar}><Icone nome="ok" />{salvando ? 'Confirmando…' : 'Confirmar e agendar'}</button></>}>
      <p style={{ margin: 0 }}>{p.tipo} em <b>{p.logradouro}, {p.numero}</b> para {p.nome}. Ao confirmar, o sistema cria o imóvel, o agendamento na <b>Renova Vistorias</b>, as partes informadas e o cliente avulso (para a cobrança).</p>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: '1fr 1fr' }}>
        <label className="campo"><span>Data</span><input type="date" value={dia} onChange={(e) => { setDia(e.target.value); setHora(''); }} />{ehSabado(dia) && <span className="ajuda">Sábado: só manhã (9:00–11:00). Acompanhada: 09:00 ou 10:30, 2 vagas por horário.</span>}</label>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={acomp} disabled={fixa} onChange={(e) => { setAcomp(e.target.checked); setHora(''); }} /><span>Vistoria acompanhada{fixa ? ' (saída é sempre acompanhada)' : ''}</span></label>
      <div className="campo">
        <span>{acomp ? 'Horário *' : 'Período *'}</span>
        <div className="opcoes" role="group">
          {(acomp ? horariosDoDia(dia) : ehSabado(dia) ? ['Manhã'] : ['Manhã', 'Tarde']).map((h) => <button key={h} type="button" className="opcao" aria-pressed={hora === h} onClick={() => setHora(h)}>{h}{h === 'Manhã' ? (ehSabado(dia) ? ' (9:00–11:00)' : ' (9:00–11:30)') : h === 'Tarde' ? ' (13:00–16:00)' : ''}</button>)}
        </div>
      </div>
      <div className="suave pequeno">O cliente pediu {dataBr(p.dia_desejado)}{p.periodo ? `, ${PERIODO[p.periodo] ?? p.periodo}` : ''}.</div>
      {p.tipo === 'ENTRADA' && (
        <label className="campo"><span>Garantia da locação</span>
          <select value={garantia} onChange={(e) => setGarantia(e.target.value)}>
            <option value="">Não informada</option>
            {Object.entries(ROTULO_GARANTIA).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>
      )}
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

function ModalRecusar({ p, aoFechar, aoFeito }: { p: Pedido; aoFechar: () => void; aoFeito: () => void }) {
  const aviso = useAviso();
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar() {
    setSalvando(true); setErro('');
    try {
      const { error } = await sb().rpc('rv_pedido_externo_recusar', { p_id: p.id, p_motivo: motivo.trim() });
      if (error) throw error;
      aviso('Pedido recusado. O cliente foi avisado por e-mail.');
      aoFeito();
    } catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }
  return (
    <Modal titulo={`Recusar ${p.codigo}`} aoFechar={aoFechar} largura={480}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-perigo" disabled={salvando || motivo.trim().length < 5} onClick={salvar}>{salvando ? 'Recusando…' : 'Recusar pedido'}</button></>}>
      <label className="campo"><span>Motivo (vai no e-mail para {p.nome})</span><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} placeholder="Ex.: não atendemos esta cidade; data indisponível…" /></label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}
