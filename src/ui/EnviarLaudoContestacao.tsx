// Enviar o laudo de contestação por e-mail (Tiago, 26/11/2026). Só a equipe Renova. Manda o último laudo confirmado,
// com o PDF em anexo, pela caixa suporte@ (função email-envio, fila rv_emails tipo contest_laudo).
// Sugere quem contestou e o responsável operacional da imobiliária; dá para desmarcar e acrescentar outro e-mail.
import { useEffect, useState } from 'react';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { dataHoraBr, mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

interface Sugerido { email: string; quem: string }
interface Envio { em: string; por: string | null; versao: number; para: string[] }
interface Dados { laudo: { id: string; versao: number; itens: number } | null; sugeridos: Sugerido[]; envios: Envio[] }

const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function carregar(vistoriaId: string): Promise<Dados> {
  if (DEMO) return { laudo: { id: 'demo', versao: 1, itens: 3 }, sugeridos: [{ email: 'locatario@exemplo.com', quem: 'Locatário · quem contestou' }, { email: 'operacional@imobiliaria.com', quem: 'Imobiliária · responsável operacional' }], envios: [] };
  const r = await sb().rpc('rv_contestacao_laudo_destinatarios', { p_vistoria: vistoriaId });
  if (r.error) throw new Error(r.error.message);
  return r.data as Dados;
}

export function EnviarLaudoContestacao({ vistoriaId, aoFechar }: { vistoriaId: string; aoFechar: () => void }) {
  const aviso = useAviso();
  const d = useCarregar(() => carregar(vistoriaId), [vistoriaId]);
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [extras, setExtras] = useState<string[]>([]);
  const [novo, setNovo] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (d.dados) setMarcados(Object.fromEntries(d.dados.sugeridos.map((s) => [s.email, true])));
  }, [d.dados]);

  const lista = [...(d.dados?.sugeridos ?? []), ...extras.map((email) => ({ email, quem: 'Acrescentado por você' }))];
  const escolhidos = lista.filter((s) => marcados[s.email]).map((s) => s.email);

  function acrescentar() {
    const e = novo.trim().toLowerCase();
    if (!EMAIL_OK.test(e)) return aviso('Esse e-mail não parece válido.', true);
    if (!lista.some((s) => s.email === e)) setExtras((x) => [...x, e]);
    setMarcados((m) => ({ ...m, [e]: true }));
    setNovo('');
  }

  async function enviar() {
    if (!escolhidos.length || enviando) return;
    setEnviando(true);
    try {
      if (!DEMO) {
        const r = await sb().rpc('rv_contestacao_laudo_enviar', { p_vistoria: vistoriaId, p_emails: escolhidos });
        if (r.error) throw new Error(r.error.message);
      }
      aviso(`Laudo de contestação enviado para ${escolhidos.length} ${escolhidos.length === 1 ? 'pessoa' : 'pessoas'}. Chega em até 2 minutos.`);
      aoFechar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Enviar laudo de contestação por e-mail" largura={560} aoFechar={aoFechar} sujo={extras.length > 0 && !enviando}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={!escolhidos.length || enviando} onClick={enviar}>
            <Icone nome="email" />{enviando ? 'Enviando…' : `Enviar${escolhidos.length ? ` para ${escolhidos.length}` : ''}`}
          </button>
        </>
      )}>
      {d.carregando && !d.dados && <p className="suave">Carregando…</p>}
      {!!d.erro && <div className="aviso aviso-erro">{mensagemErro(d.erro)}</div>}
      {d.dados && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="suave pequeno">Sai da <b>suporte@renovavistoria.com.br</b>, com o PDF do laudo (versão {d.dados.laudo?.versao}) em anexo.</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {lista.length === 0 && <div className="suave">Nenhum e-mail sugerido. Acrescente abaixo.</div>}
            {lista.map((s) => (
              <label key={s.email} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!marcados[s.email]} onChange={(e) => setMarcados((m) => ({ ...m, [s.email]: e.target.checked }))} style={{ marginTop: 3 }} />
                <span style={{ minWidth: 0 }}><b style={{ overflowWrap: 'anywhere' }}>{s.email}</b><br /><span className="suave pequeno">{s.quem}</span></span>
              </label>
            ))}
          </div>
          <div className="linha" style={{ gap: 8 }}>
            <input className="entrada" style={{ flex: 1, minWidth: 0 }} type="email" placeholder="Acrescentar outro e-mail" value={novo}
              onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); acrescentar(); } }} />
            <button className="btn" onClick={acrescentar} disabled={!novo.trim()}>Acrescentar</button>
          </div>
          {d.dados.envios.length > 0 && (
            <div className="aviso aviso-info"><Icone nome="info" /><span>
              <b>Já enviado:</b>{' '}
              {d.dados.envios.slice(0, 3).map((e, i) => (
                <span key={i}>{i ? '; ' : ''}{dataHoraBr(e.em)} para {e.para.length} {e.para.length === 1 ? 'pessoa' : 'pessoas'} (versão {e.versao}){e.por ? ` por ${e.por}` : ''}</span>
              ))}
            </span></div>
          )}
        </div>
      )}
    </Modal>
  );
}
