// Peças usadas por mais de uma visão: lista de vistorias (com código RV), colunas por dia e números pequenos.
import { useState, type ReactNode } from 'react';
import { ETAPAS, ROTULO_ETAPA, contarEtapas, diasEntre, type VgLinha } from '../../../dados/visao';
import { dataLocal, diaCurto, rotuloTipo } from '../../../util';
import { atrasoClasse, atrasoTexto, duracao, hm } from '../util';
import { ChipEtapa, ColunasEmpilhadas, Legenda, VerTabela, corEtapa, legendaEtapas } from './graficos';

/** Números pequenos de um detalhe. */
export function Mini({ itens }: { itens: { rotulo: string; valor: ReactNode; dica?: string; alerta?: boolean }[] }) {
  return (
    <div className="vg-mini">
      {itens.map((i) => (
        <div key={i.rotulo} title={i.dica} className={i.alerta ? 'vg-mini-alerta' : undefined}>
          <b>{i.valor}</b>
          <span>{i.rotulo}</span>
        </div>
      ))}
    </div>
  );
}

const horario = (l: VgLinha) => l.slot ?? (l.previsto ? hm(l.previsto) : '—');
const ordem = (a: VgLinha, b: VgLinha) => b.dia.localeCompare(a.dia) || (a.previsto ?? a.slot ?? '').localeCompare(b.previsto ?? b.slot ?? '');

/** Lista de vistorias (código RV, dia, horário, tipo, quem, etapa, atraso). */
export function Lista({ itens, mostrar }: { itens: VgLinha[]; mostrar: ('imob' | 'vist')[] }) {
  const [limite, setLimite] = useState(60);
  const [etapa, setEtapa] = useState<string>('');
  const filtradas = itens.filter((l) => !etapa || l.etapa === etapa).sort(ordem);
  const c = contarEtapas(itens);
  return (
    <div className="card vg-card">
      <div className="linha-entre">
        <h2>Vistorias <span className="suave pequeno">({filtradas.length})</span></h2>
        <label className="campo vg-campo-p"><span>Etapa</span>
          <select value={etapa} onChange={(e) => setEtapa(e.target.value)}>
            <option value="">Todas</option>
            {ETAPAS.filter((e) => c[e]).map((e) => <option key={e} value={e}>{ROTULO_ETAPA[e]} ({c[e]})</option>)}
          </select>
        </label>
      </div>
      {!filtradas.length ? (
        <p className="suave">Nenhuma vistoria nesta seleção.</p>
      ) : (
        <div className="card-tabela vg-lista">
          <table className="tabela">
            <thead>
              <tr>
                <th>Código</th><th>Dia</th><th>Horário</th><th>Tipo</th>
                {mostrar.includes('imob') && <th>Imobiliária</th>}
                {mostrar.includes('vist') && <th>Vistoriador</th>}
                <th>Etapa</th><th>Início → fim</th><th>Endereço</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, limite).map((l, i) => (
                <tr key={`${l.agenda_id ?? l.vistoria_id ?? 'f'}-${i}`}>
                  <td className="vg-cod">{l.codigo_rv ?? <span className="suave">—</span>}</td>
                  <td>{diaCurto(l.dia)}</td>
                  <td>{horario(l)}</td>
                  <td>{rotuloTipo(l.tipo)}</td>
                  {mostrar.includes('imob') && <td className="vg-cel-nome">{l.empresa ?? '—'}</td>}
                  {mostrar.includes('vist') && <td className="vg-cel-nome">{l.vist_nome ?? <span className="suave">Sem vistoriador</span>}</td>}
                  <td><ChipEtapa e={l.etapa} />{l.contestada && <span className="selo selo-aviso vg-selo">contestada</span>}</td>
                  <td>
                    {l.inicio ? `${hm(l.inicio)} → ${l.fim ? hm(l.fim) : '…'}` : <span className="suave">—</span>}
                    {l.atraso_min != null && <small className={`vg-atraso ${atrasoClasse(l.atraso_min)}`}> {atrasoTexto(l.atraso_min)}</small>}
                    {l.sem_registro && <small className="vg-atraso op-tarde"> sem registro</small>}
                    {!l.inicio && l.atrasada && !l.sem_registro && <small className="vg-atraso op-tarde"> atrasada</small>}
                    {l.duracao_min != null && <small className="suave"> · {duracao(l.duracao_min)}</small>}
                  </td>
                  <td className="vg-cel-end">{l.endereco ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filtradas.length > limite && (
        <button type="button" className="btn btn-p vg-mais" onClick={() => setLimite((x) => x + 200)}>Mostrar mais ({filtradas.length - limite})</button>
      )}
    </div>
  );
}

/** Colunas por dia do período, empilhadas por etapa. */
export function DiasEtapas({ itens, de, ate, titulo, sub, aoClicar, selecionado }: {
  itens: VgLinha[]; de: string; ate: string; titulo: string; sub?: string; aoClicar?: (dia: string) => void; selecionado?: string | null;
}) {
  const dias = diasEntre(de, ate);
  const porDia = new Map<string, VgLinha[]>();
  for (const l of itens) porDia.set(l.dia, [...(porDia.get(l.dia) ?? []), l]);
  const muitos = dias.length > 14;
  const colunas = dias.map((d) => {
    const c = contarEtapas(porDia.get(d) ?? []);
    const dt = dataLocal(d);
    return {
      chave: d, titulo: dt.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }),
      rotulo: muitos ? String(dt.getDate()) : diaCurto(d).slice(0, 3), sub: muitos ? undefined : d.slice(8) + '/' + d.slice(5, 7),
      partes: ETAPAS.map((e) => ({ chave: e, valor: c[e], cor: corEtapa(e), rotulo: ROTULO_ETAPA[e] })), destaque: d === selecionado,
    };
  });
  const total = contarEtapas(itens);
  return (
    <div className="card vg-card">
      <h2>{titulo}</h2>
      {sub && <p className="suave pequeno vg-sub">{sub}</p>}
      <Legenda itens={legendaEtapas(total).filter((x) => x.valor)} />
      {itens.length ? (
        <ColunasEmpilhadas colunas={colunas} aoClicar={aoClicar} rotuloAcao={aoClicar ? 'clique para ver o quadro do dia' : undefined} />
      ) : (
        <p className="suave">Nenhuma vistoria no período.</p>
      )}
      <VerTabela>
        <table className="tabela">
          <thead><tr><th>Dia</th>{ETAPAS.map((e) => <th key={e}>{ROTULO_ETAPA[e]}</th>)}<th>Total</th></tr></thead>
          <tbody>
            {colunas.map((c) => (
              <tr key={c.chave}><td>{diaCurto(c.chave)}</td>{c.partes.map((p) => <td key={p.chave}>{p.valor || ''}</td>)}<td><b>{c.partes.reduce((s, p) => s + p.valor, 0)}</b></td></tr>
            ))}
          </tbody>
        </table>
      </VerTabela>
    </div>
  );
}
