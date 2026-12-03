// Pedidos externos (Tiago, 02/12/2026): pedidos de vistoria feitos pela página pública /agendar por corretores,
// locadores e locatários avulsos. Entram PENDENTES; a equipe confirma (vira agendamento na imobiliária
// "Renova Vistorias", com imóvel, partes e cliente avulso criados) ou recusa com motivo. O cliente é avisado por e-mail.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO, URL_PAINEL } from '../config';
import { sb } from '../dados/supabase';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, Modal, Vazio, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, mensagemErro } from '../util';

interface ParteP { papel?: string; papel_livre?: string | null; nome?: string; documento?: string | null }
interface Pedido {
  id: string; codigo: string; cpf_cnpj: string; nome: string; email: string; telefone: string; papel: string; tipo: string;
  cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string;
  tipo_imovel: string; m2: number | null; mobilia: string | null; chaves_local: string | null; chaves_contato: string | null;
  dia_desejado: string; periodo: string | null; partes: ParteP[] | null; obs: string | null;
  status: 'pendente' | 'confirmado' | 'recusado' | 'cancelado'; motivo: string | null; agenda_id: string | null;
  criado_em: string; decidido_em: string | null; decidido_por: string | null;
  agenda: { dia: string; inicio: string; codigo_rv: string | null; vist_nome: string | null } | null;
  avulsa: { id: number; valor: number; status: string; vencimento: string | null; link: string | null } | null;
}

const LINK_PUBLICO = `${URL_PAINEL}agendar`;
const ABAS = [['pendente', 'Pendentes'], ['confirmado', 'Confirmados'], ['recusado', 'Recusados'], ['', 'Todos']] as const;
const COR: Record<Pedido['status'], string> = { pendente: 'selo-aviso', confirmado: 'selo-verde', recusado: 'selo-vermelho', cancelado: '' };
const docBr = (d: string) => (d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'));
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const PERIODO: Record<string, string> = { manha: 'manhã', tarde: 'tarde', qualquer: 'qualquer horário' };

async function listar(status: string): Promise<Pedido[]> {
  if (DEMO) return [];
  const { data, error } = await sb().rpc('rv_pedidos_externos_lista', { p_status: status || null });
  if (error) throw error;
  return (data as Pedido[]) ?? [];
}

export default function PedidosExternos() {
  const aviso = useAviso();
  const [aba, setAba] = useState<string>('pendente');
  const l = useCarregar(() => listar(aba), [aba]);
  const [confirmar, setConfirmar] = useState<Pedido | null>(null);
  const [recusar, setRecusar] = useState<Pedido | null>(null);
  async function copiar() {
    try { await navigator.clipboard.writeText(LINK_PUBLICO); aviso('Link copiado.'); } catch { aviso(LINK_PUBLICO); }
  }
  return (
    <>
      <Topo titulo="Pedidos externos" sub="Vistorias avulsas pedidas pelo link público. Confirme para virar agendamento na Renova Vistorias.">
        <button className="btn" onClick={copiar} title={LINK_PUBLICO}><Icone nome="info" />Copiar link público</button>
      </Topo>
      <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {ABAS.map(([v, n]) => <button key={v} className={`btn btn-p ${aba === v ? 'btn-marinho' : ''}`} onClick={() => setAba(v)}>{n}</button>)}
        <span className="suave pequeno" style={{ marginLeft: 'auto', userSelect: 'all' }}>{LINK_PUBLICO}</span>
      </div>
      {l.erro ? <Erro erro={l.erro} tentar={l.recarregar} /> : !l.dados ? <Carregando /> : l.dados.length === 0
        ? <Vazio texto={aba === 'pendente' ? 'Nenhum pedido aguardando confirmação.' : 'Nenhum pedido aqui.'} />
        : (
          <div style={{ display: 'grid', gap: 12 }}>
            {l.dados.map((p) => (
              <section key={p.id} className="card" style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <b>{p.codigo}</b>
                  <span className={`selo ${COR[p.status]}`}>{p.status}</span>
                  <span className="selo">{p.tipo}</span>
                  <span className="suave pequeno">pedido em {dataHoraBr(p.criado_em)}</span>
                  <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                    {p.status === 'pendente' && <>
                      <button className="btn btn-p" onClick={() => setRecusar(p)}>Recusar</button>
                      <button className="btn btn-p btn-ok" onClick={() => setConfirmar(p)}><Icone nome="ok" />Confirmar</button>
                    </>}
                    {p.agenda_id && <Link className="btn btn-p" to={`/agenda/${p.agenda_id}`}>Abrir agendamento</Link>}
                  </span>
                </div>
                <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                  <div>
                    <div className="suave pequeno">Quem pediu ({p.papel})</div>
                    <div className="forte">{p.nome}</div>
                    <div className="pequeno">{docBr(p.cpf_cnpj)} · {p.telefone}</div>
                    <div className="pequeno">{p.email}</div>
                  </div>
                  <div>
                    <div className="suave pequeno">Imóvel</div>
                    <div className="forte">{p.logradouro}, {p.numero}{p.complemento ? ` - ${p.complemento}` : ''}</div>
                    <div className="pequeno">{p.bairro} · {p.cidade}/{p.uf} · CEP {p.cep}</div>
                    <div className="pequeno">{p.tipo_imovel}{p.m2 ? ` · ${String(p.m2).replace('.', ',')} m²` : ''}{p.mobilia ? ` · ${p.mobilia}` : ''}</div>
                  </div>
                  <div>
                    <div className="suave pequeno">Quando</div>
                    <div className="forte">{p.agenda ? `${dataBr(p.agenda.dia)} às ${String(p.agenda.inicio).slice(0, 5)}` : `Deseja ${dataBr(p.dia_desejado)}${p.periodo ? ` (${PERIODO[p.periodo] ?? p.periodo})` : ''}`}</div>
                    {p.agenda?.codigo_rv && <div className="pequeno">{p.agenda.codigo_rv}{p.agenda.vist_nome ? ` · ${p.agenda.vist_nome}` : ''}</div>}
                    {(p.chaves_local || p.chaves_contato) && <div className="pequeno">Chaves: {[p.chaves_local, p.chaves_contato].filter(Boolean).join(' · ')}</div>}
                  </div>
                </div>
                {!!p.partes?.length && <div className="pequeno"><span className="suave">Partes: </span>{p.partes.map((x) => `${x.papel_livre || x.papel}: ${x.nome}`).join(' · ')}</div>}
                {p.obs && <div className="pequeno"><span className="suave">Observações: </span>{p.obs}</div>}
                {p.status === 'recusado' && p.motivo && <div className="pequeno"><span className="suave">Motivo da recusa: </span>{p.motivo}</div>}
                {p.avulsa && <div className="pequeno"><span className="suave">Cobrança: </span>{reais(+p.avulsa.valor)} · {p.avulsa.status}{p.avulsa.vencimento ? ` · vence ${dataBr(p.avulsa.vencimento)}` : ''}{p.avulsa.link && <> · <a href={p.avulsa.link} target="_blank" rel="noreferrer">boleto</a></>}</div>}
                {p.status === 'confirmado' && !p.avulsa && <div className="suave pequeno">A cobrança é emitida na liberação da vistoria (botão “Cobrar e avisar o cliente” na revisão).</div>}
              </section>
            ))}
          </div>
        )}
      {confirmar && <ModalConfirmar p={confirmar} aoFechar={() => setConfirmar(null)} aoFeito={() => { setConfirmar(null); l.recarregar(); }} />}
      {recusar && <ModalRecusar p={recusar} aoFechar={() => setRecusar(null)} aoFeito={() => { setRecusar(null); l.recarregar(); }} />}
    </>
  );
}

function ModalConfirmar({ p, aoFechar, aoFeito }: { p: Pedido; aoFechar: () => void; aoFeito: () => void }) {
  const aviso = useAviso();
  const [dia, setDia] = useState(p.dia_desejado.slice(0, 10));
  const [hora, setHora] = useState(p.periodo === 'tarde' ? '14:00' : '09:00');
  const [acomp, setAcomp] = useState(false);
  const [garantia, setGarantia] = useState('');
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
        <label className="campo"><span>Data</span><input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
        <label className="campo"><span>Horário</span><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
      </div>
      <div className="suave pequeno">O cliente pediu {dataBr(p.dia_desejado)}{p.periodo ? `, ${PERIODO[p.periodo] ?? p.periodo}` : ''}.</div>
      {p.tipo === 'ENTRADA' && (
        <label className="campo"><span>Garantia da locação</span>
          <select value={garantia} onChange={(e) => setGarantia(e.target.value)}>
            <option value="">Sem garantia / não informada</option>
            <option value="fiador">Fiador</option><option value="seguro_fianca">Seguro fiança</option><option value="caucao">Caução</option>
            <option value="titulo">Título de capitalização</option><option value="loft">Loft</option><option value="credpago">CredPago</option>
          </select>
        </label>
      )}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={acomp} onChange={(e) => setAcomp(e.target.checked)} /><span>Vistoria acompanhada</span></label>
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
