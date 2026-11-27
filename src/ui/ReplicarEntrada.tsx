// Replicar entrada → entrada (Tiago, 26/11/2026): na entrada nova, escolher uma entrada anterior; o app do vistoriador
// abre com os mesmos ambientes, itens e textos, sem as fotos. Vai em portal_agenda.origem_id (agenda-app manda a
// indicada e o app oferece "Replicar"). Opcional.
import { useState } from 'react';
import { sb } from '../dados/supabase';
import { Icone } from './Icone';
import { useCarregar } from './comum';
import { mensagemErro } from '../util';
import type { OrigemSugerida } from './VistoriaInicial';

const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');

export function ReplicarEntrada({ imovelId, codigoContrato, valor, aoMudar, gestor }: {
  imovelId: string | null; codigoContrato?: string | null; valor: string | null; aoMudar: (id: string | null, info?: OrigemSugerida) => void; gestor: boolean;
}) {
  const c = useCarregar(async () => {
    if (!imovelId) return [] as OrigemSugerida[];
    const r = await sb().rpc('rv_origens_candidatas', { p_imovel_id: imovelId, p_tipo: 'ENTRADA', p_codigo: codigoContrato || null });
    return r.error ? [] : ((r.data as OrigemSugerida[] | null) ?? []);
  }, [imovelId, codigoContrato]);
  const [extra, setExtra] = useState<OrigemSugerida | null>(null);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const lista = [...(c.dados ?? []), ...(extra && !(c.dados ?? []).some((x) => x.id === extra.id) ? [extra] : [])];
  async function buscar() {
    setErro('');
    try {
      const r = await sb().rpc('rv_origem_por_codigo', { p_codigo: codigo.trim(), p_tipo: 'ENTRADA' });
      if (r.error) throw new Error(r.error.message);
      const o = r.data as OrigemSugerida | null;
      if (!o) return setErro(`Não achei entrada com o código ${codigo.trim()}.`);
      setExtra(o);
      aoMudar(o.id, o);
    } catch (e) {
      setErro(mensagemErro(e));
    }
  }
  return (
    <section className="card pilha">
      <div>
        <h2>Replicar uma entrada anterior <span className="suave" style={{ fontWeight: 500 }}>(opcional)</span></h2>
        <p className="suave pequeno" style={{ margin: '4px 0 0' }}>O app abre a entrada nova com os mesmos ambientes, itens e textos. As fotos não vêm: o vistoriador fotografa tudo de novo e confere cada texto.</p>
      </div>
      {c.carregando && <p className="suave pequeno" style={{ margin: 0 }}>Procurando entradas anteriores deste imóvel…</p>}
      <label className={`base-opcao${!valor ? ' on' : ''}`}>
        <input type="radio" name="replicar" checked={!valor} onChange={() => aoMudar(null)} />
        <span><b>Não replicar</b><br /><span className="pequeno suave">O vistoriador monta os ambientes do zero.</span></span>
      </label>
      {lista.map((x) => (
        <label key={x.id} className={`base-opcao${valor === x.id ? ' on' : ''}${x.confianca === 'confira' ? ' confira' : ''}`}>
          <input type="radio" name="replicar" checked={valor === x.id} onChange={() => aoMudar(x.id, x)} />
          <span style={{ minWidth: 0 }}><b>Entrada{x.data ? ` de ${dataBr(x.data)}` : ''}</b>{x.codigo_rv ? ` · ${x.codigo_rv}` : ''}
            <br /><span className="pequeno suave">{x.endereco}{x.confianca === 'confira' ? ' · confira o complemento' : ''}</span></span>
        </label>
      ))}
      {!c.carregando && !lista.length && imovelId && <p className="suave pequeno" style={{ margin: 0 }}>Nenhuma entrada anterior deste imóvel.</p>}
      {gestor && (
        <div className="linha" style={{ gap: 8 }}>
          <input className="entrada" style={{ flex: 1, minWidth: 0, maxWidth: 260 }} placeholder="Ou pelo código (REVIST-…)" value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscar(); } }} />
          <button type="button" className="btn btn-p" disabled={!codigo.trim()} onClick={() => void buscar()}><Icone nome="busca" tam={14} />Achar</button>
          {erro && <span className="pequeno" style={{ color: 'var(--bad)' }}>{erro}</span>}
        </div>
      )}
    </section>
  );
}
