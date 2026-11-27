// Cores da pintura definidas pelo locador (Tiago, 27/11/2026): opcional, principalmente na ENTRADA. O que ficar vazio o
// servidor lê da observação; o vistoriador vê no app ("CORES DO LOCADOR: …") e a NOVA usa a cor no texto do laudo.
import { useEffect, useState } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { PARTES_COR, coresDaObs, type CoresPintura } from '../dados/coresPintura';

const SUGESTOES = ['branca', 'branco gelo', 'off-white', 'creme', 'palha', 'areia', 'cinza claro', 'cinza', 'grafite', 'preta', 'marrom', 'amadeirada', 'azul', 'verde', 'amarela', 'cinza crômio'];

/** Lê as cores já gravadas do agendamento (edição). */
export function useCoresDoAgendamento(id: string | null | undefined): [CoresPintura, (c: CoresPintura) => void] {
  const [cores, setCores] = useState<CoresPintura>({});
  useEffect(() => {
    if (!id || DEMO) return;
    let vivo = true;
    sb().from('portal_agenda').select('cores_pintura').eq('id', id).maybeSingle()
      .then(({ data }) => { if (vivo && data?.cores_pintura) setCores(data.cores_pintura as CoresPintura); }, () => {});
    return () => { vivo = false; };
  }, [id]);
  return [cores, setCores];
}

/** Grava as cores (rv_agenda_cores_salvar). Devolve um aviso curto se falhar (não impede o agendamento). */
export async function salvarCores(id: string, cores: CoresPintura): Promise<string> {
  if (DEMO) return '';
  const { error } = await sb().rpc('rv_agenda_cores_salvar', { p_id: id, p_cores: cores });
  return error ? 'As cores da pintura não foram salvas; tente de novo editando o agendamento.' : '';
}

export function CaixaCoresPintura({ cores, aoMudar, obs }: { cores: CoresPintura; aoMudar: (c: CoresPintura) => void; obs?: string }) {
  const lido = coresDaObs(obs ?? '');
  const daObs = PARTES_COR.filter(([p]) => !cores[p] && lido[p]);
  return (
    <fieldset className="campo" style={{ border: '1px solid var(--borda)', borderRadius: 12, padding: '10px 12px' }}>
      <legend style={{ fontWeight: 600, padding: '0 4px' }}>Cores da pintura <span className="suave mini">(opcional · definidas pelo locador)</span></legend>
      <datalist id="cores-oficiais">{SUGESTOES.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="grade-cores" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {PARTES_COR.map(([p, rot]) => (
          <label key={p} className="campo">
            <span>{rot}</span>
            <input className="entrada" list="cores-oficiais" maxLength={60} value={cores[p] ?? ''} placeholder={lido[p] || 'ex.: branco gelo'}
              title={lido[p] ? `Lido da observação: ${lido[p]}` : undefined}
              onChange={(e) => aoMudar({ ...cores, [p]: e.target.value })} />
          </label>
        ))}
      </div>
      <label className="campo" style={{ marginTop: 8 }}>
        <span>Outros (ex.: "quarto 2: parede azul"; marca da tinta)</span>
        <input className="entrada" maxLength={200} value={cores.outros ?? ''} onChange={(e) => aoMudar({ ...cores, outros: e.target.value })} />
      </label>
      <span className="ajuda">
        O vistoriador vê as cores no app e a Nova usa no texto do laudo.
        {daObs.length ? ` Lido da observação: ${daObs.map(([p, r]) => `${r.toLowerCase()} ${lido[p]}`).join(', ')}.` : ' O que ficar vazio é lido da observação, se ela citar.'}
      </span>
    </fieldset>
  );
}
