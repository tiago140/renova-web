// Registro de alterações estruturais (pedido do Tiago, 01/11/2026): quem mudou o quê e a que horas.
// Só o ADM master vê (rv_log_alteracoes). O registro não se edita nem se apaga.
import { useMemo, useState } from 'react';
import { dados } from '../dados';
import type { AlteracaoRegistrada } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, useCarregar } from '../ui/comum';
import { dataHoraBr, semAcento } from '../util';

const ASSUNTO: Record<string, string> = {
  rv_revisoes: 'Laudo (revisão)', rv_personalizacao: 'Personalização do laudo', rv_membros: 'Equipe',
  rv_masters: 'ADM master', rv_convites: 'Convites', rv_api_chaves: 'Chaves de API',
  rv_links: 'Links', rv_ajustes: 'Ajustes', rv_avisos_config: 'Avisos',
};
const OP: Record<string, string> = { insert: 'Criou', update: 'Alterou', delete: 'Apagou' };

function valor(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vazio';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}

function Mudanca({ x }: { x: AlteracaoRegistrada }) {
  if (x.op === 'update') {
    return (
      <>{(x.campos ?? []).slice(0, 5).map((c) => (
        <div key={c} className="pequeno"><b>{c}</b>: {valor(x.antes?.[c])} → <b>{valor(x.depois?.[c])}</b></div>
      ))}{(x.campos?.length ?? 0) > 5 && <div className="suave pequeno">e mais {(x.campos?.length ?? 0) - 5}</div>}</>
    );
  }
  const base = (x.op === 'insert' ? x.depois : x.antes) ?? {};
  return <>{Object.entries(base).slice(0, 4).map(([c, v]) => <div key={c} className="pequeno"><b>{c}</b>: {valor(v)}</div>)}</>;
}

export function RegistroAlteracoes() {
  const r = useCarregar(() => dados.logAlteracoes(), []);
  const [tabela, setTabela] = useState('');
  const [busca, setBusca] = useState('');
  const lista = r.dados ?? [];
  const mostrar = useMemo(() => {
    const q = semAcento(busca.trim().toLowerCase());
    return lista.filter((x) => (!tabela || x.tabela === tabela)
      && (!q || semAcento(`${x.quem} ${x.quem_nome ?? ''} ${x.chave ?? ''}`.toLowerCase()).includes(q)));
  }, [lista, tabela, busca]);
  return (
    <section className="card pilha" style={{ maxWidth: 1040 }}>
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="alerta" /></span>
        <div className="cresce">
          <h2>Registro de alterações</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Quem mudou o quê e a que horas: situação do laudo, personalização, equipe, acessos, chaves e ajustes. O registro
            não se edita nem se apaga. Só você (ADM master) vê.
          </p>
        </div>
      </div>
      <FalhaAtualizar erro={r.erro} dados={r.dados} tentar={r.recarregar} />
      {r.erro && !r.dados ? <Erro erro={r.erro} tentar={r.recarregar} /> : !r.dados ? <Carregando /> : !lista.length ? (
        <div className="suave">Nenhuma alteração registrada ainda.</div>
      ) : (
        <>
          <div className="linha" style={{ gap: 8 }}>
            <select className="campo" value={tabela} onChange={(e) => setTabela(e.target.value)} aria-label="Filtrar por assunto">
              <option value="">Todos os assuntos</option>
              {Object.entries(ASSUNTO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <input className="campo" placeholder="Buscar por pessoa ou código" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
            <span className="cresce" />
            <span className="suave pequeno">{mostrar.length === 1 ? '1 alteração' : `${mostrar.length} alterações`}</span>
          </div>
          <div className="rolagem-x">
            <table className="tabela">
              <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Mudou</th></tr></thead>
              <tbody>{mostrar.map((x) => (
                <tr key={x.id}>
                  <td className="sem-quebra">{dataHoraBr(x.em)}</td>
                  <td><b>{x.quem_nome || x.quem}</b>{x.quem_nome && <div className="suave pequeno">{x.quem}</div>}</td>
                  <td>{OP[x.op]} · {ASSUNTO[x.tabela] ?? x.tabela}{x.chave && <div className="suave pequeno">{x.chave}</div>}</td>
                  <td><Mudanca x={x} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
