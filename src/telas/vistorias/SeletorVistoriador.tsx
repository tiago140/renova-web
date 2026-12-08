// Vistoriador direto na lista de Vistorias (Tiago, 08/12/2026): um clique escolhe e já atribui, igual na Agenda.
// A atribuição grava na agenda (rv_atribuir_vistoriador) e a vistoria aparece no app do vistoriador.
import { useState } from 'react';
import { dados } from '../../dados';
import type { LinhaV } from '../../dados/painelVistorias';
import type { Membro } from '../../dados/tipos';
import { mensagemErro } from '../../util';
import { useAviso, useCarregar } from '../../ui/comum';
import { iniciais } from './rotulos';

export const EVENTO_ATRIBUIDO = 'rv-vistoria-atribuida';

/** Só agendamento ainda sem vistoria no app, não cancelado nem frustrado. */
export function podeAtribuir(l: LinhaV): boolean {
  return l.etapa === 'agendada' && !!l.agenda_id && !l.vistoria_id && !l.cancelada && !l.chave.startsWith('cancelada:');
}

export function SeletorVistoriador({ l, classe }: { l: LinhaV; classe?: string }) {
  const aviso = useAviso();
  const membros = useCarregar(() => dados.membros(), []);
  const [valor, setValor] = useState<string | null>(null); // escolha otimista até a lista reler
  const [salvando, setSalvando] = useState(false);
  const atual = valor ?? (l.vistoriador_email ?? '');
  const lista: Membro[] = membros.dados ?? [];
  const nomeAtual = lista.find((m) => m.email.toLowerCase() === atual)?.nome ?? l.vistoriador;

  async function escolher(email: string) {
    const antes = valor;
    setValor(email);
    setSalvando(true);
    try {
      await dados.atribuirVistoriador(l.agenda_id!, email || null);
      const nome = lista.find((m) => m.email.toLowerCase() === email)?.nome ?? email;
      aviso(email ? `Atribuída a ${nome}. Já aparece no app.` : 'Vistoriador retirado.');
      window.dispatchEvent(new Event(EVENTO_ATRIBUIDO));
    } catch (e) {
      setValor(antes);
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <span className={`vt-sel${atual ? '' : ' sem'}${classe ? ` ${classe}` : ''}`} title={atual || 'Escolha o vistoriador'}>
      <span className={`vt-av${atual ? '' : ' sem'}`} aria-hidden="true">{atual && nomeAtual ? iniciais(nomeAtual) : '?'}</span>
      <select value={atual} disabled={salvando || !membros.dados} aria-label="Vistoriador" onChange={(e) => escolher(e.target.value)}>
        <option value="">Sem vistoriador</option>
        {atual && !lista.some((m) => m.email.toLowerCase() === atual) && <option value={atual}>{l.vistoriador ?? atual}</option>}
        {lista.map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
      </select>
    </span>
  );
}
