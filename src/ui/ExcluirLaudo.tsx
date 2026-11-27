// Excluir item, foto e ambiente do laudo (Tiago, 26/11/2026). Só tiago@ e contato@ (o banco confere de novo,
// rv_pode_excluir_laudo). Vale antes e depois de liberado; o que sai fica guardado e volta com "Restaurar".
import { useConta } from '../conta';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { dataHoraBr, mensagemErro } from '../util';
import { Icone } from './Icone';
import { useAviso, useCarregar } from './comum';

const PODEM = ['tiago@renovavistoria.com.br', 'contato@renovavistoria.com.br'];
export function usePodeExcluirLaudo(): boolean {
  const conta = useConta();
  return conta.gestor && PODEM.includes(conta.perfil.email.trim().toLowerCase());
}

export async function excluirDoLaudo(vistoriaId: string, alvo: 'ambiente' | 'item', id: string): Promise<{ itens: number; fotos: number }> {
  if (DEMO) throw new Error('No modo demonstração o laudo não muda.');
  const r = await sb().rpc('rv_excluir_do_laudo', { p_vistoria: vistoriaId, p_alvo: alvo, p_id: id });
  if (r.error) throw new Error(r.error.message);
  return r.data as { itens: number; fotos: number };
}

interface Excluido { id: number; alvo: 'ambiente' | 'item'; nome: string | null; por: string; em: string; itens: number; fotos: number }

/** Lista do que foi tirado do laudo nesta vistoria, com Restaurar. Só aparece para quem pode excluir e se houver algo. */
export function ExcluidosDoLaudo({ vistoriaId, versao, aoMudar }: { vistoriaId: string; versao: unknown; aoMudar: () => void }) {
  const pode = usePodeExcluirLaudo();
  const aviso = useAviso();
  const l = useCarregar(async () => {
    if (!pode || DEMO) return [] as Excluido[];
    const r = await sb().rpc('rv_exclusoes_listar', { p_vistoria: vistoriaId });
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as Excluido[];
  }, [vistoriaId, pode, versao]);
  if (!pode || !l.dados?.length) return null;
  async function restaurar(x: Excluido) {
    try {
      const r = await sb().rpc('rv_restaurar_exclusao', { p_exclusao: x.id });
      if (r.error) throw new Error(r.error.message);
      aviso(`${x.alvo === 'ambiente' ? 'Ambiente' : 'Item'} "${x.nome ?? ''}" voltou para o laudo.`);
      aoMudar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  return (
    <details className="card" style={{ padding: '10px 14px' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}><Icone nome="lixo" tam={15} /> Excluídos do laudo ({l.dados.length})</summary>
      <div className="pilha" style={{ gap: 8, marginTop: 10 }}>
        {l.dados.map((x) => (
          <div key={x.id} className="linha" style={{ gap: 10, alignItems: 'center' }}>
            <div className="cresce" style={{ minWidth: 0 }}>
              <b>{x.alvo === 'ambiente' ? 'Ambiente' : 'Item'}: {x.nome || 'sem nome'}</b>
              <div className="suave pequeno">{x.itens} {x.itens === 1 ? 'item' : 'itens'} · {x.fotos} fotos · {x.por.split('@')[0]} em {dataHoraBr(x.em)}</div>
            </div>
            <button className="btn btn-p" onClick={() => void restaurar(x)}><Icone nome="refazer" tam={14} />Restaurar</button>
          </div>
        ))}
      </div>
    </details>
  );
}
