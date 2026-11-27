// Controle do vistoriador (Tiago, 27/11/2026): só Tiago, Luiz e Junno (rv_ajustes 'vistoria_controle').
//  - Forçar o envio: o celular manda tudo agora, mesmo no "só Wi-Fi" (pelos dados móveis).
//  - Tirar do celular: depois de tudo confirmado no servidor, a vistoria some do app; a correção segue no painel.
//  - Penalidade: notificação no celular dele + registro (rv_penalidades), sem desconto automático.
// O celular pega o pedido em até ~1 minuto com o app aberto (ou na próxima tarefa de segundo plano).
import { useState } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { dataHoraBr, mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

interface Situacao {
  pode: boolean;
  vistoriador: string | null;
  vistoriador_nome: string | null;
  pedido: { id: string; pedido_em: string; visto_em: string | null; feito_em: string | null; forcar: boolean; remover: boolean; removido_em: string | null; pedido_por: string | null } | null;
  penalidades: { id: string; motivo: string; criado_em: string; criado_por: string; vistoria_id: string | null }[];
}

const DEMO_SIT: Situacao = { pode: true, vistoriador: 'fernando@exemplo.com', vistoriador_nome: 'Fernando Lima', pedido: null, penalidades: [] };

async function ler(vistoriaId: string): Promise<Situacao | null> {
  if (DEMO) return DEMO_SIT;
  const { data, error } = await sb().rpc('rv_painel_vistoria_controle_situacao', { p_vistoria: vistoriaId });
  if (error) return null; // banco sem a função ainda: o cartão não aparece
  return data as Situacao;
}

function situacaoPedido(p: NonNullable<Situacao['pedido']>): string {
  const o = p.remover ? 'Envio forçado e retirada do celular' : 'Envio forçado';
  if (p.removido_em) return `${o}: feito. Vistoria retirada do celular em ${dataHoraBr(p.removido_em)}.`;
  if (p.feito_em) return `${o}: tudo chegou em ${dataHoraBr(p.feito_em)}${p.remover ? '; falta o app abrir para tirar do celular.' : '.'}`;
  if (p.visto_em) return `${o}: o celular recebeu o pedido em ${dataHoraBr(p.visto_em)} e está enviando.`;
  return `${o}: pedido em ${dataHoraBr(p.pedido_em)}; aguardando o celular abrir o app ou ficar on-line.`;
}

export function ControleVistoriador({ vistoriaId }: { vistoriaId: string }) {
  const s = useCarregar(() => ler(vistoriaId), [vistoriaId], [vistoriaId], { aoVivo: 30000 });
  const [modal, setModal] = useState<null | { forcar: boolean; remover: boolean; penalidade: boolean }>(null);
  const d = s.dados;
  if (!d?.pode) return null;
  const quem = d.vistoriador_nome || d.vistoriador || 'o vistoriador';
  return (
    <details className="card" style={{ padding: '12px 14px' }}>
      <summary className="linha" style={{ cursor: 'pointer', gap: 8 }}>
        <Icone nome="cadeado" tam={16} />
        <b>Controle do vistoriador</b>
        <span className="suave pequeno">{quem}{d.penalidades.length ? ` · ${d.penalidades.length} penalidade(s)` : ''}</span>
      </summary>
      <div className="pilha" style={{ gap: 10, marginTop: 10 }}>
        {d.pedido && (d.pedido.forcar || d.pedido.remover) && (
          <div className={`aviso ${d.pedido.removido_em || (d.pedido.feito_em && !d.pedido.remover) ? 'aviso-ok' : 'aviso-info'} pequeno`}><Icone nome="info" /><span>{situacaoPedido(d.pedido)}</span></div>
        )}
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-p" onClick={() => setModal({ forcar: true, remover: false, penalidade: false })}><Icone nome="nuvem" tam={16} />Forçar envio agora</button>
          <button className="btn btn-p" onClick={() => setModal({ forcar: true, remover: true, penalidade: false })}><Icone nome="lixeira" tam={16} />Forçar envio e tirar do celular</button>
          <button className="btn btn-p btn-perigo" onClick={() => setModal({ forcar: false, remover: false, penalidade: true })}><Icone nome="alerta" tam={16} />Aplicar penalidade</button>
        </div>
        {d.penalidades.length > 0 && (
          <div className="pequeno">
            <div className="suave" style={{ marginBottom: 4 }}>Penalidades de {quem}:</div>
            {d.penalidades.slice(0, 5).map((p) => (
              <div key={p.id}>· {dataHoraBr(p.criado_em)} — {p.motivo} <span className="suave">({p.criado_por})</span></div>
            ))}
          </div>
        )}
        <span className="ajuda">Só Tiago, Luiz e Junno veem este cartão. Tudo fica registrado com data, quem fez e o motivo.</span>
      </div>
      {modal && <ModalControle vistoriaId={vistoriaId} quem={quem} inicial={modal} aoFechar={() => setModal(null)} aoSalvar={() => { setModal(null); s.recarregar(); }} />}
    </details>
  );
}

function ModalControle({ vistoriaId, quem, inicial, aoFechar, aoSalvar }: {
  vistoriaId: string; quem: string; inicial: { forcar: boolean; remover: boolean; penalidade: boolean }; aoFechar: () => void; aoSalvar: () => void;
}) {
  const aviso = useAviso();
  const [forcar, setForcar] = useState(inicial.forcar);
  const [remover, setRemover] = useState(inicial.remover);
  const [penalizar, setPenalizar] = useState(inicial.penalidade);
  const [motivo, setMotivo] = useState('');
  const [ok, setOk] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const faltaMotivo = penalizar && motivo.trim().length < 5;
  const nada = !forcar && !remover && !penalizar;
  async function salvar() {
    setSalvando(true);
    try {
      if (!DEMO) {
        const { error } = await sb().rpc('rv_painel_vistoria_controle', {
          p_vistoria: vistoriaId, p_forcar: forcar || remover, p_remover: remover, p_penalidade: penalizar ? motivo.trim() : null,
        });
        if (error) throw new Error(error.message);
      }
      aviso([forcar || remover ? 'Pedido enviado ao celular.' : '', penalizar ? `Penalidade registrada e enviada a ${quem}.` : ''].filter(Boolean).join(' '));
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={`Controle do vistoriador · ${quem}`} aoFechar={aoFechar} largura={600} sujo={!!motivo.trim()}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-marinho" disabled={salvando || nada || faltaMotivo || !ok} onClick={salvar}>{salvando ? 'Enviando…' : 'Confirmar'}</button></>}>
      <label className="check"><input type="checkbox" checked={forcar || remover} disabled={remover} onChange={(e) => setForcar(e.target.checked)} />
        <span><b>Forçar envio agora</b><span className="suave pequeno" style={{ display: 'block' }}>O celular manda os dados e todas as fotos que faltam, mesmo no "só Wi-Fi" (usa os dados móveis).</span></span></label>
      <label className="check"><input type="checkbox" checked={remover} onChange={(e) => { setRemover(e.target.checked); if (e.target.checked) setForcar(true); }} />
        <span><b>Tirar a vistoria do celular</b><span className="suave pequeno" style={{ display: 'block' }}>Depois que tudo chegar no servidor, a vistoria some do app e o vistoriador não edita mais. A correção segue aqui no painel.</span></span></label>
      <label className="check"><input type="checkbox" checked={penalizar} onChange={(e) => setPenalizar(e.target.checked)} />
        <span><b>Aplicar penalidade</b><span className="suave pequeno" style={{ display: 'block' }}>Chega como notificação no celular dele e fica registrada (sem desconto automático).</span></span></label>
      {penalizar && (
        <label className="campo">
          <span>Motivo (é o texto que ele recebe)</span>
          <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: vistoria concluída há 2 dias e fotos não enviadas; prazo de envio é no mesmo dia." />
        </label>
      )}
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>Confirmo esta ação em nome da Renova.</span></label>
      <div className="suave pequeno">O celular recebe em até 1 minuto com o app aberto; com o app fechado, quando o Android rodar a tarefa de envio (até ~15 min) ou quando ele abrir o app.</div>
    </Modal>
  );
}
