// Popup para a equipe (Tiago, 02/12/2026): quando um cliente avulso usa "Solicitar alteração" no link público
// (/agendar › Meu pedido), a solicitação aparece aqui, em qualquer tela do painel, com o que ele precisa mudar.
// Servidor: rv_pedidos_externos_alteracoes_pendentes (lista) e rv_pedido_externo_alteracao_tratar (marca como tratada
// e, se houver resposta, envia e-mail ao cliente). Consulta a cada 60 s.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { dataBr, dataHoraBr, mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

interface Pendente {
  id: number; assunto: string; texto: string; criado_em: string;
  pedido: { id: string; codigo: string; status: string; nome: string; email: string; telefone: string; tipo: string; imovel: string; dia_desejado: string; agenda_id: string | null;
    agenda: { dia: string; inicio: string; codigo_rv: string | null } | null; vistoria_id: string | null };
}
const ASSUNTO: Record<string, string> = { data: 'Data ou horário', endereco: 'Endereço ou dados do imóvel', partes: 'Nomes das partes', chaves: 'Chaves ou acesso',
  documento: 'Correção no documento da vistoria', cobranca: 'Boleto ou cobrança', cancelar: 'Cancelar o pedido', outro: 'Outro assunto' };

async function pendentes(): Promise<Pendente[]> {
  if (DEMO) return [];
  const { data, error } = await sb().rpc('rv_pedidos_externos_alteracoes_pendentes');
  if (error) throw error;
  return (data as Pendente[]) ?? [];
}

export function AlertaAlteracoesExternas() {
  const aviso = useAviso();
  const l = useCarregar(pendentes, [], [], { aoVivo: 60_000 });
  const [depois, setDepois] = useState<number[]>([]);
  const [resposta, setResposta] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const fila = (l.dados ?? []).filter((a) => !depois.includes(a.id));
  const a = fila[0];
  if (!a) return null;
  const p = a.pedido;
  async function tratar() {
    setSalvando(true); setErro('');
    try {
      const { error } = await sb().rpc('rv_pedido_externo_alteracao_tratar', { p_id: a!.id, p_resposta: resposta.trim() || null });
      if (error) throw error;
      aviso(resposta.trim() ? `Marcada como tratada. Resposta enviada para ${p.email}.` : 'Marcada como tratada.');
      setResposta('');
      l.recarregar();
    } catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }
  const fechar = () => { setDepois((d) => [...d, a.id]); setResposta(''); setErro(''); };
  return (
    <Modal titulo={`Solicitação de alteração · ${p.codigo}${fila.length > 1 ? ` (1 de ${fila.length})` : ''}`} aoFechar={fechar} largura={560}
      rodape={<><button className="btn" onClick={fechar} disabled={salvando}>Ver depois</button><button className="btn btn-ok" onClick={tratar} disabled={salvando}><Icone nome="ok" />{salvando ? 'Salvando…' : resposta.trim() ? 'Responder e marcar como tratada' : 'Marcar como tratada'}</button></>}>
      <div className="aviso" style={{ display: 'grid', gap: 4 }}>
        <span className="suave pequeno">{ASSUNTO[a.assunto] ?? 'Outro assunto'} · recebida em {dataHoraBr(a.criado_em)}</span>
        <b style={{ whiteSpace: 'pre-wrap' }}>{a.texto}</b>
      </div>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div>
          <div className="suave pequeno">Cliente</div>
          <div className="forte">{p.nome}</div>
          <div className="pequeno">{p.telefone} · {p.email}</div>
        </div>
        <div>
          <div className="suave pequeno">Vistoria de {p.tipo.toLowerCase()} ({p.status})</div>
          <div className="forte">{p.imovel}</div>
          <div className="pequeno">{p.agenda ? `${p.agenda.codigo_rv ?? ''} · ${dataBr(p.agenda.dia)} ${/^\d{4}-/.test(p.agenda.inicio) ? `às ${p.agenda.inicio.slice(11, 16)}` : `(${p.agenda.inicio.toLowerCase()})`}` : `Ainda não confirmada · pediu ${dataBr(p.dia_desejado)}`}</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {p.agenda_id && <Link className="btn btn-p" to={`/agenda/${p.agenda_id}`} onClick={fechar}>Abrir agendamento</Link>}
        {p.vistoria_id && <Link className="btn btn-p" to={`/vistorias/${p.vistoria_id}`} onClick={fechar}>Abrir vistoria</Link>}
        <Link className="btn btn-p" to="/avulsas" onClick={fechar}>Vistorias avulsas</Link>
      </div>
      <label className="campo"><span>Resposta para o cliente (opcional, vai por e-mail)</span>
        <textarea value={resposta} maxLength={1000} rows={3} onChange={(e) => setResposta(e.target.value)} placeholder="Ex.: data alterada para 10/12 às 9h; nome corrigido no documento…" />
      </label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}
