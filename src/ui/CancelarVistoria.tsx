// Cancelar vistoria (Tiago, 26/11/2026): enquanto está pendente, a equipe Renova e a própria imobiliária cancelam pelo
// painel. Desde 01/12/2026: todos cancelam até a vistoria estar no app; no app, só o vistoriador ou a equipe Renova
// (o banco confere: rv_cancelar_bloqueio). Desde 04/12/2026 o motivo é opcional para todos.
import { useState } from 'react';
import { useConta } from '../conta';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { dataHoraBr, mensagemErro } from '../util';
import type { Agendamento } from '../dados/tipos';
import { Icone } from './Icone';
import { Modal, useAviso } from './comum';

export function BotaoCancelarVistoria({ agendaId, aoCancelar, bloco }: { agendaId: string; aoCancelar: () => void; bloco?: boolean }) {
  const [abrir, setAbrir] = useState(false);
  return (
    <>
      <button type="button" className={`btn btn-cancelar${bloco ? ' btn-bloco' : ''}`} onClick={() => setAbrir(true)}><Icone nome="cancelar" tam={16} />Cancelar vistoria</button>
      {abrir && <ModalCancelar agendaId={agendaId} aoFechar={() => setAbrir(false)} aoCancelar={() => { setAbrir(false); aoCancelar(); }} />}
    </>
  );
}

export function ModalCancelar({ agendaId, aoFechar, aoCancelar }: { agendaId: string; aoFechar: () => void; aoCancelar: () => void }) {
  const conta = useConta();
  const aviso = useAviso();
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  // 04/12/2026 (Tiago): o motivo é opcional para todos, inclusive a imobiliária.
  const precisaMotivo = false;
  async function cancelar() {
    if (salvando || (precisaMotivo && !motivo.trim())) return;
    setSalvando(true);
    try {
      if (!DEMO) {
        const r = await sb().rpc('rv_cancelar_agendamento', { p_agenda: agendaId, p_motivo: motivo.trim() || null, p_imob_id: conta.escopo.imobId ?? null });
        if (r.error) throw new Error(r.error.message);
      }
      aviso('Vistoria cancelada. O horário foi liberado e ela continua na agenda, em laranja, para consulta.');
      aoCancelar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Cancelar vistoria" largura={480} aoFechar={aoFechar} fixo={salvando}
      rodape={<><span className="cresce" /><button className="btn" onClick={aoFechar} disabled={salvando}>Voltar</button>
        <button className="btn btn-cancelar" disabled={salvando || (precisaMotivo && !motivo.trim())} onClick={cancelar}><Icone nome="cancelar" />{salvando ? 'Cancelando…' : 'Cancelar vistoria'}</button></>}>
      <p style={{ margin: 0 }}>A vistoria sai da agenda e do app do vistoriador e o horário fica livre. Ela continua aparecendo em <b>laranja</b>, com o motivo.</p>
      <label className="campo"><span>Motivo{precisaMotivo ? ' *' : ' (opcional)'}</span>
        <textarea className="entrada" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: inquilino desistiu da locação" /></label>
    </Modal>
  );
}

export function AvisoCancelada({ a }: { a: Agendamento }) {
  if (!a.cancelada) return null;
  const c = a.cancelada;
  return (
    <div className="aviso aviso-cancelada"><Icone nome="cancelar" />
      <span><b>Vistoria cancelada</b> em {dataHoraBr(c.em)}{c.por_tipo === 'imobiliaria' ? ' pela imobiliária' : c.por_tipo === 'vistoriador' ? ' pelo vistoriador, no app' : ' pela Renova'}{c.por ? ` (${c.por})` : ''}.{c.motivo ? <> Motivo: {c.motivo}</> : null}</span>
    </div>
  );
}
