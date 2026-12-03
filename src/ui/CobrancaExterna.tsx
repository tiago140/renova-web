// Cobrança da vistoria avulsa que veio do agendamento externo (Tiago, 02/12/2026): quem libera digita o valor e o
// sistema emite o boleto no Asaas (vencimento em 5 dias) com os dados de quem pediu; em seguida avisa o cliente por
// e-mail ("vistoria liberada", com o link do documento e o do boleto). Fluxo no servidor:
//   rv_pedido_externo_avulsa_criar(vistoria, valor) → portal_avulsas (status "aberta", vencimento hoje+5)
//   função "asaas" { acao: 'avulsa_cobrar', id }     → cobrança no Asaas (só administrador da Renova)
//   rv_pedido_externo_avisar_liberada(vistoria)      → e-mail na fila portal_emails (categoria pedido_externo)
import { useEffect, useState } from 'react';
import { sb } from '../dados/supabase';
import { DEMO as MODO_DEMO } from '../config';
import { dataBr, mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

interface AvulsaResumo { id: number; valor: number; status: string; vencimento: string | null; link: string | null; boleto?: string | null }
interface PedidoDaVistoria { id: string; codigo: string; nome: string; cpf_cnpj: string; email: string; cliente_id: number | null; avulsa: AvulsaResumo | null }

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const docBr = (d: string) => (d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'));

async function pedidoDaVistoria(vistoriaId: string): Promise<PedidoDaVistoria | null> {
  if (MODO_DEMO) return null;
  const { data, error } = await sb().rpc('rv_pedido_externo_da_vistoria', { p_vistoria: vistoriaId });
  if (error) throw error;
  return (data as PedidoDaVistoria | null) ?? null;
}

/** Faixa na revisão quando a vistoria veio de um pedido externo: mostra o cliente, a cobrança e o botão de cobrar.
 *  `abrirAoLiberar` muda de valor quando a vistoria acabou de ser liberada: abre o modal da cobrança sozinho. */
export function CobrancaExterna({ vistoriaId, liberada, abrirAoLiberar }: { vistoriaId: string; liberada: boolean; abrirAoLiberar: number }) {
  const p = useCarregar(() => pedidoDaVistoria(vistoriaId), [vistoriaId]);
  const [aberto, setAberto] = useState(false);
  const ped = p.dados;
  const cobrada = !!ped?.avulsa?.link;
  useEffect(() => { if (abrirAoLiberar > 0 && ped && !cobrada) setAberto(true); }, [abrirAoLiberar, ped, cobrada]);
  if (!ped) return null;
  return (
    <div className="aviso nao-imprimir" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <Icone nome="info" />
      <span style={{ flex: '1 1 260px' }}>
        <b>Pedido externo {ped.codigo}.</b> {ped.nome} · {docBr(ped.cpf_cnpj)} · {ped.email}
        {ped.avulsa
          ? <> · Cobrança de <b>{reais(+ped.avulsa.valor)}</b>{ped.avulsa.vencimento ? `, vence em ${dataBr(ped.avulsa.vencimento)}` : ''} ({cobrada ? ped.avulsa.status : 'ainda sem boleto'})</>
          : <> · Sem cobrança emitida.</>}
      </span>
      {cobrada && ped.avulsa?.link && <a className="btn btn-p" href={ped.avulsa.link} target="_blank" rel="noreferrer">Abrir boleto</a>}
      {!cobrada && (
        <button className="btn btn-p btn-ok" disabled={!liberada} title={liberada ? 'Digitar o valor e emitir o boleto' : 'Libere a vistoria para emitir a cobrança'} onClick={() => setAberto(true)}>
          Cobrar e avisar o cliente
        </button>
      )}
      {aberto && <ModalCobranca vistoriaId={vistoriaId} ped={ped} aoFechar={() => setAberto(false)} aoConcluir={() => { setAberto(false); p.recarregar(); }} />}
    </div>
  );
}

export function ModalCobranca({ vistoriaId, ped, aoFechar, aoConcluir }: { vistoriaId: string; ped: PedidoDaVistoria; aoFechar: () => void; aoConcluir: () => void }) {
  const aviso = useAviso();
  const [valor, setValor] = useState(ped.avulsa ? String(ped.avulsa.valor).replace('.', ',') : '');
  const [avisar, setAvisar] = useState(true);
  const [etapa, setEtapa] = useState('');
  const [erro, setErro] = useState('');
  const n = Number(valor.replace(/\./g, '').replace(',', '.'));
  const valido = Number.isFinite(n) && n >= 5;
  const venc = new Date(Date.now() + 5 * 864e5);

  async function emitir() {
    if (!valido) { setErro('Informe o valor (mínimo R$ 5,00).'); return; }
    setErro('');
    try {
      setEtapa('Registrando a cobrança…');
      const c = await sb().rpc('rv_pedido_externo_avulsa_criar', { p_vistoria: vistoriaId, p_valor: Math.round(n * 100) / 100 });
      if (c.error) throw c.error;
      const avulsaId = (c.data as { avulsa_id: number }).avulsa_id;
      setEtapa('Emitindo o boleto no Asaas…');
      const r = await sb().functions.invoke('asaas', { body: { acao: 'avulsa_cobrar', id: avulsaId } });
      if (r.error) {
        let motivo = '';
        try { motivo = (await (r.error as { context?: Response }).context?.json())?.motivo ?? ''; } catch { /* sem corpo */ }
        throw new Error(motivo || 'O Asaas não emitiu o boleto. A cobrança ficou registrada em Vistorias avulsas (aberta): dá para emitir por lá.');
      }
      if ((r.data as { ok?: boolean; motivo?: string })?.ok === false) throw new Error((r.data as { motivo?: string }).motivo || 'O Asaas não emitiu o boleto.');
      if (avisar) {
        setEtapa('Avisando o cliente…');
        const a = await sb().rpc('rv_pedido_externo_avisar_liberada', { p_vistoria: vistoriaId });
        if (a.error) { aviso(`Boleto emitido, mas o e-mail não saiu: ${mensagemErro(a.error)}`); aoConcluir(); return; }
      }
      aviso(avisar ? `Boleto de ${reais(n)} emitido e e-mail enviado para ${ped.email}.` : `Boleto de ${reais(n)} emitido.`);
      aoConcluir();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEtapa('');
    }
  }

  return (
    <Modal titulo="Cobrar a vistoria avulsa" aoFechar={aoFechar} largura={520}
      rodape={<><button className="btn" onClick={aoFechar} disabled={!!etapa}>Agora não</button><button className="btn btn-ok" disabled={!!etapa || !valido} onClick={emitir}><Icone nome="ok" />{etapa || 'Emitir boleto'}</button></>}>
      <p style={{ margin: 0 }}>O boleto sai no Asaas em nome de <b>{ped.nome}</b> ({docBr(ped.cpf_cnpj)}), com vencimento em <b>{venc.toLocaleDateString('pt-BR')}</b> (5 dias).</p>
      <label className="campo" style={{ maxWidth: 220 }}>
        <span>Valor da vistoria (R$)</span>
        <input inputMode="decimal" autoFocus value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') void emitir(); }} />
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />
        <span>Avisar o cliente por e-mail ({ped.email}): vistoria liberada, link do documento e do boleto</span>
      </label>
      <div className="suave pequeno">A cobrança também aparece em Financeiro › Vistorias avulsas, onde dá para cancelar ou pedir a nota fiscal.</div>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}
