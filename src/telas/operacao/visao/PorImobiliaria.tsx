// Visão geral › Por imobiliária: barras horizontais (ranking por volume) empilhadas por etapa, com atrasos,
// tempo do agendamento à liberação e % contestadas em cada linha. Clique → detalhe da imobiliária.
import { useMemo, useState } from 'react';
import {
  ETAPAS, ROTULO_ETAPA, agrupar, chaveImob, chaveVist, contarEtapas, horasAteLiberar, nomeImob, nomeVist, pctContestadas, type Grupo,
} from '../../../dados/visao';
import { Vazio } from '../../../ui/comum';
import { BarraEmpilhada, Legenda, VerTabela, corEtapa, legendaEtapas } from './graficos';
import { DiasEtapas, Lista, Mini } from './partes';
import { CabDetalhe, type CtxVisao } from './VisaoGeral';

const horas = (h: number | null) => (h == null ? '—' : h >= 48 ? `${Math.round(h / 24)} d` : `${Math.round(h)} h`);
const pct = (p: number | null) => (p == null ? '—' : `${p}%`);
const regioesDe = (ls: { regiao: string | null }[]) => {
  const r = [...new Set(ls.map((l) => l.regiao).filter(Boolean))];
  return r.length ? ` · ${r.join(', ')}` : '';
};
type Ordem = 'volume' | 'atrasos' | 'contestadas' | 'liberacao';

interface LinhaImob extends Grupo { atrasos: number; hLib: number | null; pctCont: number | null }

export default function PorImobiliaria({ ctx }: { ctx: CtxVisao }) {
  const sel = ctx.qs.get('vi');
  const grupos: LinhaImob[] = useMemo(
    () => agrupar(ctx.itens, chaveImob, nomeImob).map((g) => ({ ...g, atrasos: g.itens.filter((l) => l.atrasada).length, hLib: horasAteLiberar(g.itens), pctCont: pctContestadas(g.itens) })),
    [ctx.itens],
  );
  const g = sel ? grupos.find((x) => x.chave === sel) : null;
  if (sel && g) return <Detalhe ctx={ctx} g={g} />;
  return <Ranking ctx={ctx} grupos={grupos} />;
}

function Ranking({ ctx, grupos }: { ctx: CtxVisao; grupos: LinhaImob[] }) {
  const [ordem, setOrdem] = useState<Ordem>('volume');
  const [todas, setTodas] = useState(false);
  const ordenadas = useMemo(() => {
    const v: Record<Ordem, (l: LinhaImob) => number> = {
      volume: (l) => l.total, atrasos: (l) => l.atrasos, contestadas: (l) => l.pctCont ?? -1, liberacao: (l) => l.hLib ?? -1,
    };
    return [...grupos].sort((a, b) => v[ordem](b) - v[ordem](a) || b.total - a.total);
  }, [grupos, ordem]);
  if (!grupos.length) return <Vazio texto="Nenhuma vistoria no período e filtros escolhidos." icone="predio" />;
  const max = Math.max(...grupos.map((x) => x.total));
  const vis = todas ? ordenadas : ordenadas.slice(0, 12);
  const total = contarEtapas(ctx.itens);
  return (
    <div className="card vg-card">
      <div className="linha-entre">
        <div>
          <h2>Vistorias por imobiliária</h2>
          <p className="suave pequeno vg-sub">{grupos.length} imobiliárias · cada barra mostra em que etapa estão as vistorias do período. Clique numa linha para ver os dias, os vistoriadores e a lista.</p>
        </div>
        <label className="campo vg-campo-p"><span>Ordenar por</span>
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
            <option value="volume">Mais vistorias</option>
            <option value="atrasos">Mais atrasos</option>
            <option value="contestadas">Mais contestadas</option>
            <option value="liberacao">Mais demora para liberar</option>
          </select>
        </label>
      </div>
      <Legenda itens={legendaEtapas(total).filter((x) => x.valor)} />
      <div className="vg-rank" role="list">
        <div className="vg-rank-cab" aria-hidden="true">
          <span>Imobiliária</span><span>Vistorias por etapa</span>
          <span title="Começaram 15 min depois do horário ou passaram do horário sem começar">Atrasos</span>
          <span title="Média de horas do horário agendado até o laudo liberado">Agend.→lib.</span>
          <span title="Das liberadas, quantas receberam contestação">Contest.</span>
        </div>
        {vis.map((l, i) => (
          <button key={l.chave} type="button" role="listitem" className="vg-rank-linha" onClick={() => ctx.ir({ vi: l.chave }, true)}
            aria-label={`${l.nome}: ${l.total} vistorias, ${l.atrasos} atrasos. Abrir detalhe`}>
            <span className="vg-rank-nome"><small className="suave">{i + 1}</small> <span className="cortar">{l.nome}</span></span>
            <BarraEmpilhada titulo={l.nome} max={max} partes={ETAPAS.map((e) => ({ chave: e, valor: l.etapas[e], cor: corEtapa(e), rotulo: ROTULO_ETAPA[e] }))} />
            <span className={`vg-rank-k${l.atrasos ? ' vg-k-alerta' : ''}`}><small>Atrasos</small>{l.atrasos}</span>
            <span className="vg-rank-k"><small>Agend.→lib.</small>{horas(l.hLib)}</span>
            <span className={`vg-rank-k${(l.pctCont ?? 0) >= 15 ? ' vg-k-alerta' : ''}`}><small>Contest.</small>{pct(l.pctCont)}</span>
          </button>
        ))}
      </div>
      {ordenadas.length > 12 && (
        <button type="button" className="btn btn-p vg-mais" onClick={() => setTodas((x) => !x)}>{todas ? 'Mostrar só as 12 primeiras' : `Ver todas (${ordenadas.length})`}</button>
      )}
      <VerTabela>
        <table className="tabela">
          <thead><tr><th>Imobiliária</th>{ETAPAS.map((e) => <th key={e}>{ROTULO_ETAPA[e]}</th>)}<th>Total</th><th>Atrasos</th><th>Agend.→lib.</th><th>% contest.</th></tr></thead>
          <tbody>
            {ordenadas.map((l) => (
              <tr key={l.chave}><td>{l.nome}</td>{ETAPAS.map((e) => <td key={e}>{l.etapas[e] || ''}</td>)}<td><b>{l.total}</b></td><td>{l.atrasos}</td><td>{horas(l.hLib)}</td><td>{pct(l.pctCont)}</td></tr>
            ))}
          </tbody>
        </table>
      </VerTabela>
    </div>
  );
}

function Detalhe({ ctx, g }: { ctx: CtxVisao; g: LinhaImob }) {
  const vists = agrupar(g.itens, chaveVist, nomeVist);
  const maxV = Math.max(1, ...vists.map((v) => v.total));
  return (
    <div className="vg-det">
      <CabDetalhe voltar={() => ctx.ir({ vi: null })} rotuloVoltar="Todas as imobiliárias" titulo={g.nome}
        sub={`${g.total} vistorias no período${regioesDe(g.itens)}`} />
      <Mini itens={[
        { rotulo: 'Vistorias', valor: g.total },
        { rotulo: 'Concluídas', valor: g.etapas.concluida + g.etapas.em_revisao + g.etapas.liberada },
        { rotulo: 'Liberadas', valor: g.etapas.liberada },
        { rotulo: 'Atrasos', valor: g.atrasos, alerta: g.atrasos > 0 },
        { rotulo: 'Agendamento → liberação', valor: horas(g.hLib), dica: 'Média do horário agendado até o laudo liberado' },
        { rotulo: 'Contestadas', valor: pct(g.pctCont), dica: 'Das liberadas, quantas receberam contestação' },
        { rotulo: 'Frustradas', valor: g.etapas.frustrada, alerta: g.etapas.frustrada > 0 },
      ]} />
      <div className="vg-det-grade">
        <DiasEtapas itens={g.itens} de={ctx.de} ate={ctx.ate} titulo="Dias" sub="Vistorias desta imobiliária por dia. Clique num dia para ver o quadro do dia."
          aoClicar={(d) => ctx.ir({ vg: 'dia', vd: d, vi: null }, true)} />
        <div className="card vg-card">
          <h2>Vistoriadores</h2>
          <p className="suave pequeno vg-sub">Quem fez as vistorias desta imobiliária no período.</p>
          <div className="vg-rank vg-rank-simples">
            {vists.map((v) => (
              <button key={v.chave} type="button" className="vg-rank-linha" onClick={() => v.chave !== 'sem' && ctx.ir({ vg: 'vist', vv: v.chave, vi: null }, true)}
                aria-label={`${v.nome}: ${v.total} vistorias. Abrir vistoriador`} disabled={v.chave === 'sem'}>
                <span className="vg-rank-nome"><span className="cortar">{v.nome}</span></span>
                <BarraEmpilhada titulo={v.nome} max={maxV} partes={ETAPAS.map((e) => ({ chave: e, valor: v.etapas[e], cor: corEtapa(e), rotulo: ROTULO_ETAPA[e] }))} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <Lista itens={g.itens} mostrar={['vist']} />
    </div>
  );
}
