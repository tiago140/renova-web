// Vistoria do app dentro do agendamento (Tiago, 04/11/2026): "Reenviar agora" pede ao celular de quem tem a
// vistoria que mande de novo a versão atual e as fotos que faltam; "Não é deste agendamento" desliga a vistoria
// ou leva para o agendamento certo (a correção vale mais que o celular). SQL: backend/supabase/sql/reenvio_vistoria.sql.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { Icone } from '../ui/Icone';
import { Modal, useAviso, useCarregar } from '../ui/comum';
import { dataHoraBr, mensagemErro } from '../util';

interface Pedido { id: string; pedido_em: string; pedido_por: string | null; visto_em: string | null; feito_em: string | null; resultado: { fotos_reenviadas?: number; fotos_no_celular?: number } | null }
interface VistApp {
  id: string; tipo: string; status: string; endereco: string; vistoriador_email: string; vistoriador_nome: string | null;
  total_fotos: number; fotos_no_servidor: number; atualizado_em: string; criado_em: string;
  ajuste: { agenda_id: string | null; agenda_antes: string | null; motivo: string | null; por: string | null; em: string } | null;
  pedido: Pedido | null; membros: string[];
}
interface AgendaLigar { id: string; dia: string; inicio: string | null; tipo: string; empresa: string | null; imovel: string | null; bairro: string | null; codigo_rv: string | null; vist_email: string | null; vistorias: number }

async function rpc<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(nome, args);
  if (error) {
    if (/could not find the function|PGRST202/i.test(`${error.message} ${error.code}`)) throw new Error('Falta rodar o SQL do reenvio no banco (reenvio_vistoria.sql).');
    throw new Error(error.message);
  }
  return data as T;
}

const ha = (iso: string) => {
  const m = Math.round((Date.now() - +new Date(iso)) / 60000);
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 48 * 60 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dias`;
};

function situacaoPedido(p: Pedido | null) {
  if (!p) return null;
  if (p.feito_em) {
    const n = p.resultado?.fotos_reenviadas ?? 0;
    return { cls: 'selo-verde', t: `Reenviada ${dataHoraBr(p.feito_em)}${n ? ` · ${n} foto${n > 1 ? 's' : ''} que faltava${n > 1 ? 'm' : ''}` : ' · nenhuma foto faltava'}` };
  }
  if (p.visto_em) return { cls: 'selo-aviso', t: `O celular recebeu o pedido ${ha(p.visto_em)} e está reenviando` };
  return { cls: 'selo-aviso', t: `Pedido enviado ${ha(p.pedido_em)} · aguardando o celular (o app precisa estar aberto ou com internet)` };
}

export function VistoriaDoApp({ agendaId }: { agendaId: string }) {
  const aviso = useAviso();
  const [ver, setVer] = useState(0);
  const lista = useCarregar(() => (DEMO ? Promise.resolve([] as VistApp[]) : rpc<VistApp[]>('rv_painel_vistorias_do_agendamento', { p_agenda: agendaId })), [agendaId, ver]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [trocar, setTrocar] = useState<VistApp | null>(null);
  const recarregar = () => setVer((v) => v + 1);

  if (DEMO || lista.carregando) return null;
  if (lista.erro && /Falta rodar o SQL/.test(mensagemErro(lista.erro))) return null; // banco ainda sem o reenvio
  if (lista.erro) return <section className="card"><div className="aviso aviso-alerta pequeno"><Icone nome="alerta" />{mensagemErro(lista.erro)}</div></section>;
  const vs = lista.dados ?? [];
  if (!vs.length) return null;

  const reenviar = async (v: VistApp) => {
    setOcupado(v.id);
    try {
      await rpc('rv_painel_reenvio_pedir', { p_vistoria: v.id });
      aviso('Pedido enviado. Com o app aberto, o celular reenvia em até 1 minuto.');
      recarregar();
    } catch (e) { aviso(mensagemErro(e), true); } finally { setOcupado(null); }
  };
  const cancelar = async (p: Pedido) => {
    try { await rpc('rv_painel_reenvio_cancelar', { p_pedido: p.id }); recarregar(); } catch (e) { aviso(mensagemErro(e), true); }
  };

  return (
    <section className="card pilha" style={{ gap: 10 }} aria-label="Vistoria do app">
      <div className="linha-entre">
        <b className="linha" style={{ gap: 6 }}><Icone nome="vistoria" tam={16} />{vs.length > 1 ? `${vs.length} vistorias do app neste agendamento` : 'Vistoria do app'}</b>
        <button className="btn btn-fantasma" onClick={recarregar} title="Ler de novo"><Icone nome="refazer" tam={14} />Atualizar</button>
      </div>
      {vs.length > 1 && <div className="aviso aviso-alerta pequeno"><Icone nome="alerta" />Mais de uma vistoria do app ligada aqui. Veja qual é a certa e use “Não é deste agendamento” nas outras.</div>}
      {vs.map((v) => {
        const sp = situacaoPedido(v.pedido), aberto = !!v.pedido && !v.pedido.feito_em;
        const falta = Math.max(0, (v.total_fotos || 0) - (v.fotos_no_servidor || 0));
        return (
          <div key={v.id} className="pilha" style={{ gap: 6, borderTop: vs.length > 1 ? '1px solid var(--linha, #E4E6DF)' : undefined, paddingTop: vs.length > 1 ? 8 : 0 }}>
            <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span><b>{v.vistoriador_nome || v.vistoriador_email}</b>{v.membros.length > 1 ? ` + ${v.membros.length - 1} da equipe` : ''}</span>
              <span className="suave pequeno">{v.tipo} · última sincronização {dataHoraBr(v.atualizado_em)}</span>
            </div>
            <div className="suave pequeno">
              {v.fotos_no_servidor} de {v.total_fotos} fotos no servidor{falta ? ` · faltam ${falta}` : ''}
              {v.ajuste ? ` · ligada aqui pelo painel (${v.ajuste.por ?? ''}, ${dataHoraBr(v.ajuste.em)})` : ''}
            </div>
            {sp && <span className={`selo ${sp.cls} mini`} style={{ alignSelf: 'flex-start' }}>{sp.t}</span>}
            <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-p" disabled={ocupado === v.id} onClick={() => reenviar(v)}><Icone nome="refazer" tam={16} />{aberto ? 'Pedir de novo' : 'Reenviar agora'}</button>
              {aberto && <button className="btn" onClick={() => cancelar(v.pedido!)}>Cancelar pedido</button>}
              <button className="btn" onClick={() => setTrocar(v)}><Icone nome="link" tam={16} />Não é deste agendamento</button>
              <Link className="btn" to={`/vistorias/${v.id}`}><Icone nome="olho" tam={16} />Abrir</Link>
            </div>
          </div>
        );
      })}
      {trocar && <ModalTrocar v={trocar} agendaAtual={agendaId} aoFechar={() => setTrocar(null)} aoSalvar={() => { setTrocar(null); recarregar(); }} />}
    </section>
  );
}

function ModalTrocar({ v, agendaAtual, aoFechar, aoSalvar }: { v: VistApp; agendaAtual: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [modo, setModo] = useState<'desligar' | 'outro'>('desligar');
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState<AgendaLigar[] | null>(null);
  const [destino, setDestino] = useState<AgendaLigar | null>(null);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const buscar = async () => {
    try { setAchados((await rpc<AgendaLigar[]>('rv_painel_agendas_para_ligar', { p_busca: busca })).filter((a) => a.id !== agendaAtual)); } catch (e) { aviso(mensagemErro(e), true); }
  };
  const ok = motivo.trim().length >= 3 && (modo === 'desligar' || !!destino);
  const salvar = async () => {
    setSalvando(true);
    try {
      await rpc('rv_painel_vistoria_agenda', { p_vistoria: v.id, p_agenda: modo === 'desligar' ? null : destino!.id, p_motivo: motivo.trim() });
      aviso(modo === 'desligar' ? 'Vistoria desligada deste agendamento.' : 'Vistoria levada para o agendamento escolhido.');
      aoSalvar();
    } catch (e) { aviso(mensagemErro(e), true); } finally { setSalvando(false); }
  };
  return (
    <Modal titulo="Esta vistoria não é deste agendamento" aoFechar={aoFechar} sujo={!!motivo || !!destino}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-p" disabled={!ok || salvando} onClick={salvar}>Salvar</button></>}>
      <div className="pilha" style={{ gap: 10 }}>
        <div className="suave pequeno">Vistoria de {v.vistoriador_nome || v.vistoriador_email} · {v.endereco || 'sem endereço'} · sincronizada {dataHoraBr(v.atualizado_em)}</div>
        <label className="linha" style={{ gap: 8 }}><input type="radio" name="modo" checked={modo === 'desligar'} onChange={() => setModo('desligar')} />Desligar: este agendamento fica sem esta vistoria</label>
        <label className="linha" style={{ gap: 8 }}><input type="radio" name="modo" checked={modo === 'outro'} onChange={() => setModo('outro')} />Ligar a outro agendamento</label>
        {modo === 'outro' && (
          <div className="pilha" style={{ gap: 6 }}>
            <div className="linha" style={{ gap: 6 }}>
              <input style={{ flex: 1 }} value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void buscar(); }} placeholder="Código RV, endereço, imobiliária ou bairro" />
              <button className="btn" onClick={() => void buscar()} disabled={busca.trim().length < 2}><Icone nome="busca" tam={16} />Buscar</button>
            </div>
            {achados && !achados.length && <div className="suave pequeno">Nenhum agendamento encontrado nos últimos e próximos 90 dias.</div>}
            {(achados ?? []).map((a) => (
              <label key={a.id} className="linha" style={{ gap: 8, alignItems: 'flex-start', padding: '6px 8px', borderRadius: 8, background: destino?.id === a.id ? 'var(--fundo-2, #EEF1F5)' : undefined }}>
                <input type="radio" name="destino" checked={destino?.id === a.id} onChange={() => setDestino(a)} />
                <span className="pilha" style={{ gap: 2 }}>
                  <b>{a.dia.split('-').reverse().join('/')} {a.inicio ? String(a.inicio).slice(11, 16) : ''} · {a.tipo} {a.codigo_rv ? `· ${a.codigo_rv}` : ''}</b>
                  <span className="suave pequeno">{a.imovel}{a.bairro ? ` · ${a.bairro}` : ''}{a.empresa ? ` · ${a.empresa}` : ''}{a.vistorias ? ` · já tem ${a.vistorias} vistoria${a.vistorias > 1 ? 's' : ''} do app` : ''}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <label className="pilha" style={{ gap: 4 }}>Motivo (fica no histórico do agendamento)
          <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: o vistoriador abriu o agendamento errado." />
        </label>
        <div className="aviso aviso-info pequeno"><Icone nome="info" />A correção fica guardada no servidor: mesmo que o celular reenvie a vistoria, ela continua no agendamento certo.</div>
      </div>
    </Modal>
  );
}

/** Na lista de Vistorias: o mesmo "Reenviar agora", sem abrir o agendamento. */
export function BotaoReenviar({ vistoriaId }: { vistoriaId: string }) {
  const aviso = useAviso();
  const [estado, setEstado] = useState<'livre' | 'enviando' | 'pedido'>('livre');
  if (DEMO) return null;
  const pedir = async () => {
    setEstado('enviando');
    try {
      await rpc('rv_painel_reenvio_pedir', { p_vistoria: vistoriaId });
      aviso('Pedido enviado ao celular. Com o app aberto, ele reenvia em até 1 minuto.');
      setEstado('pedido');
    } catch (e) { aviso(mensagemErro(e), true); setEstado('livre'); }
  };
  return <button className="btn btn-p" disabled={estado !== 'livre'} onClick={() => void pedir()} title="Pede ao celular do vistoriador que mande de novo a versão atual e as fotos que faltam"><Icone nome="refazer" tam={14} />{estado === 'pedido' ? 'Pedido enviado' : estado === 'enviando' ? 'Pedindo…' : 'Reenviar do celular'}</button>;
}
