// Visão "guarda-chuva": Tudo · Por imobiliária · Por cidade · Por região. Cada grupo é uma barra empilhada (por etapa
// ou por tipo), com total, atrasadas e tempo médio até liberar; tocar no grupo filtra a esteira e a lista.
import { lazy, Suspense, useState } from 'react';
import {
  DICA_ETAPA_V, ETAPAS_IMOB, ETAPAS_V, TIPOS_V, corEtapaV, rotuloEtapa, type GrupoV, type PainelV, type PorEtapaV,
} from '../../dados/painelVistorias';
import { corDoTipo, dataLocal, hojeIso, rotuloTipo } from '../../util';
import { BalaoLinhas, BarraPartes, Legenda, VerTabela, useBalao, type Parte } from './kit';
import { nomeImob, nomeLugar } from './rotulos';
import type { Vista } from './estado';

const MapaCidades = lazy(() => import('./MapaCidades'));

type Cor = 'etapa' | 'tipo';
const corTipoV = (t: string) => (t === 'OUTRO' ? 'var(--tipo-outro)' : corDoTipo(t));
const rotTipoV = (t: string) => (t === 'OUTRO' ? 'Outros' : rotuloTipo(t));

function partesDe(etapas: PorEtapaV, tipos: Record<string, number>, cor: Cor, imob: boolean): Parte[] {
  if (cor === 'tipo') return [...TIPOS_V, 'OUTRO'].map((t) => ({ chave: t, valor: tipos[t] ?? 0, cor: corTipoV(t), rotulo: rotTipoV(t) }));
  return (imob ? ETAPAS_IMOB : ETAPAS_V).map((e) => ({ chave: e, valor: etapas[e] ?? 0, cor: corEtapaV(e), rotulo: rotuloEtapa(e, imob) }));
}
const horas = (h: number | null) => (h == null ? '—' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} dias`);

export function Pivos({ p, vista, cor, imob, sel, aoVista, aoCor, aoGrupo, carregando }: {
  p: PainelV; vista: Vista; cor: Cor; imob: boolean;
  sel: { imob?: string; cidade?: string; regiao?: string };
  aoVista: (v: Vista) => void; aoCor: (c: Cor) => void; aoGrupo: (dim: 'imob' | 'cidade' | 'regiao', chave: string | null) => void;
  carregando: boolean;
}) {
  const abas: [Vista, string][] = [['tudo', 'Tudo'], ...(imob ? [] : [['imob', 'Por imobiliária']] as [Vista, string][]), ['cidade', 'Por cidade'], ['regiao', 'Por região']];
  const v = imob && vista === 'imob' ? 'tudo' : vista;
  return (
    <section className={`card${carregando ? ' vt-recarregando' : ''}`} aria-label="Visão geral das vistorias">
      <div className="vt-pivo-cab">
        <div className="vt-abas" role="tablist">
          {abas.map(([k, r]) => <button key={k} role="tab" aria-selected={v === k} onClick={() => aoVista(k)}>{r}</button>)}
        </div>
        <div className="vt-seg" role="group" aria-label="Cor das barras">
          <button aria-pressed={cor === 'etapa'} onClick={() => aoCor('etapa')}>Por etapa</button>
          <button aria-pressed={cor === 'tipo'} onClick={() => aoCor('tipo')}>Por tipo</button>
        </div>
      </div>
      {v === 'tudo' ? <Tudo p={p} cor={cor} imob={imob} sel={sel} /> : <Grupos p={p} dim={v} cor={cor} imob={imob} sel={sel[v]} aoGrupo={aoGrupo} />}
    </section>
  );
}

function Tudo({ p, cor, imob, sel }: { p: PainelV; cor: Cor; imob: boolean; sel: { imob?: string; cidade?: string; regiao?: string } }) {
  const total = Object.values(p.etapas).reduce((s, n) => s + n, 0);
  // tipos: os grupos não levam os filtros de imobiliária/cidade/região; com um deles ativo, usa o grupo escolhido
  const dimSel = (['imob', 'cidade', 'regiao'] as const).find((d) => sel[d]);
  const fonte = dimSel ? p.grupos[dimSel].filter((g) => g.chave === sel[dimSel]) : p.grupos.regiao;
  const tipos: Record<string, number> = { ENTRADA: 0, CONSTATACAO: 0, SAIDA: 0, REVISTORIA: 0, OUTRO: 0 };
  for (const g of fonte) for (const [t, n] of Object.entries(g.tipos)) tipos[t] = (tipos[t] ?? 0) + n;
  const partes = partesDe(p.etapas, tipos, cor, imob);
  const balao = useBalao();
  const ant = Object.values(p.anterior).reduce((s, n) => s + n, 0);
  return (
    <>
      <div className="vt-resumo">
        <div className="vt-tile"><span>Vistorias no período</span><b>{total}</b>{!imob && <small>{ant ? `${total >= ant ? '▲' : '▼'} ${Math.abs(total - ant)} vs. período anterior (${ant})` : 'sem dados no período anterior'}</small>}</div>
        {imob
          ? <div className="vt-tile"><span>Laudos liberados</span><b>{p.etapas.liberada}</b><small>prontos para você</small></div>
          : <div className="vt-tile"><span>Com atraso</span><b style={{ color: p.atrasadas ? 'var(--bad)' : undefined }}>{p.atrasadas}</b><small>paradas além do prazo da etapa</small></div>}
        <div className="vt-tile"><span>Tempo médio até liberar</span><b>{horas(p.tempo_medio_h)}</b><small>da vistoria ao laudo liberado</small></div>
        {imob
          ? <div className="vt-tile"><span>Agendadas</span><b>{p.etapas.agendada}</b><small>próximas no período</small></div>
          : <div className="vt-tile"><span>Sem registro no app</span><b>{p.sem_registro}</b><small>dia passou, sem vistoria do app</small></div>}
      </div>
      <Legenda itens={partes.filter((x) => x.valor > 0 || cor === 'etapa').map((x) => ({ cor: x.cor, rotulo: x.rotulo, valor: x.valor, dica: cor === 'etapa' ? DICA_ETAPA_V[x.chave as keyof typeof DICA_ETAPA_V] : undefined }))} />
      <div className="vt-barra-total" role="img" aria-label={partes.filter((x) => x.valor).map((x) => `${x.rotulo}: ${x.valor}`).join(', ')}>
        {partes.filter((x) => x.valor > 0).map((x) => (
          <span key={x.chave} style={{ flexGrow: x.valor, background: x.cor }} tabIndex={0}
            {...balao(() => <BalaoLinhas titulo={cor === 'etapa' ? 'Etapa' : 'Tipo'} linhas={[{ cor: x.cor, valor: x.valor, rotulo: x.rotulo }]} rodape={`${Math.round((100 * x.valor) / (total || 1))}% do período`} />)} />
        ))}
      </div>
      <Serie p={p} />
      <VerTabela>
        <table className="tabela"><thead><tr><th>{cor === 'etapa' ? 'Etapa' : 'Tipo'}</th><th>Vistorias</th><th>%</th></tr></thead>
          <tbody>{partes.map((x) => <tr key={x.chave}><td>{x.rotulo}</td><td>{x.valor}</td><td>{total ? Math.round((100 * x.valor) / total) : 0}%</td></tr>)}</tbody></table>
      </VerTabela>
    </>
  );
}

/** Vistorias por dia (uma série só: o título diz o que é; sem legenda). */
function Serie({ p }: { p: PainelV }) {
  const balao = useBalao();
  const dias: string[] = [];
  for (let d = dataLocal(p.periodo.de); d <= dataLocal(p.periodo.ate) && dias.length < 120; d.setDate(d.getDate() + 1))
    dias.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  if (dias.length < 2) return null;
  const m = new Map(p.serie.map((s) => [s.dia, s.n]));
  const max = Math.max(1, ...p.serie.map((s) => s.n));
  const hoje = hojeIso();
  const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="suave pequeno" style={{ fontWeight: 600 }}>Vistorias por dia</div>
      <div className="vt-col-serie" role="img" aria-label={`Vistorias por dia, de ${br(dias[0]!)} a ${br(dias[dias.length - 1]!)}; máximo ${max}`}>
        {dias.map((d) => {
          const n = m.get(d) ?? 0;
          return <span key={d} className={d === hoje ? 'hoje' : ''} style={{ height: `${(100 * n) / max}%`, opacity: n ? 1 : 0.25, minHeight: n ? 3 : 1 }}
            {...balao(() => <BalaoLinhas titulo={br(d)} linhas={[{ valor: n, rotulo: n === 1 ? 'vistoria' : 'vistorias' }]} />)} />;
        })}
      </div>
      <div className="vt-col-eixo"><span>{br(dias[0]!)}</span><span>máx. {max}/dia</span><span>{br(dias[dias.length - 1]!)}</span></div>
    </div>
  );
}

const LIMITE = 12;
function Grupos({ p, dim, cor, imob, sel, aoGrupo }: {
  p: PainelV; dim: 'imob' | 'cidade' | 'regiao'; cor: Cor; imob: boolean; sel?: string;
  aoGrupo: (dim: 'imob' | 'cidade' | 'regiao', chave: string | null) => void;
}) {
  const [todos, setTodos] = useState(false);
  const gs = p.grupos[dim];
  const max = Math.max(1, ...gs.map((g) => g.total));
  const nome = (g: GrupoV) => (g.chave === '-' ? g.nome : dim === 'imob' ? nomeImob(g.nome) : nomeLugar(g.nome));
  const vis = todos ? gs : gs.slice(0, LIMITE);
  const legenda = partesDe(p.etapas, { ENTRADA: 1, CONSTATACAO: 1, SAIDA: 1, REVISTORIA: 1, OUTRO: 0 }, cor, imob);
  const rot = { imob: 'Imobiliária', cidade: 'Cidade', regiao: 'Região' }[dim];
  const comMapa = dim !== 'imob';
  if (!gs.length) return <div className="suave" style={{ padding: 16 }}>Nada no período com estes filtros.</div>;
  return (
    <div className={`vt-pivo-corpo${comMapa ? ' com-mapa' : ''}`}>
      <div style={{ minWidth: 0 }}>
        <Legenda itens={legenda.map((x) => ({ cor: x.cor, rotulo: x.rotulo }))} />
        <div className="vt-grupos" role="list">
          <div className="vt-grupo vt-grupo-cab" aria-hidden="true">
            <span>{rot}</span><span className="vt-hbar-cab">{cor === 'etapa' ? 'Etapas' : 'Tipos'}</span><span className="vt-num">Total</span>
            <span className="vt-num" title={imob ? 'Laudos liberados' : 'Paradas além do prazo da etapa'}>{imob ? 'Lib.' : 'Atraso'}</span><span className="vt-num vt-tm" title="Tempo médio da vistoria até o laudo liberado">Tempo</span>
          </div>
          {vis.map((g) => (
            <button key={g.chave} className="vt-grupo" role="listitem" aria-pressed={sel === g.chave} onClick={() => aoGrupo(dim, sel === g.chave ? null : g.chave)}
              title={sel === g.chave ? 'Tirar o filtro' : `Ver só ${nome(g)}`}>
              <span className="vt-grupo-nome">{nome(g)}</span>
              <BarraPartes partes={partesDe(g.etapas, g.tipos, cor, imob)} max={max} titulo={nome(g)} />
              <span className="vt-num forte">{g.total}</span>
              {imob ? <span className="vt-num">{g.etapas.liberada}</span> : <span className={`vt-num${g.atrasadas ? ' ruim' : ''}`}>{g.atrasadas || '—'}</span>}
              <span className="vt-num vt-tm">{horas(g.tempo_medio_h)}</span>
            </button>
          ))}
        </div>
        {gs.length > LIMITE && <button className="btn btn-fantasma vt-mais" onClick={() => setTodos((t) => !t)}>{todos ? 'Mostrar menos' : `Ver todas (${gs.length})`}</button>}
        <VerTabela>
          <table className="tabela">
            <thead><tr><th>{rot}</th><th>Total</th>{(imob ? ETAPAS_IMOB : ETAPAS_V).map((e) => <th key={e}>{rotuloEtapa(e, imob)}</th>)}{TIPOS_V.map((t) => <th key={t}>{rotuloTipo(t)}</th>)}<th>Atrasadas</th><th>Até liberar</th></tr></thead>
            <tbody>{gs.map((g) => (
              <tr key={g.chave}><td>{nome(g)}</td><td>{g.total}</td>{(imob ? ETAPAS_IMOB : ETAPAS_V).map((e) => <td key={e}>{g.etapas[e] || ''}</td>)}
                {TIPOS_V.map((t) => <td key={t}>{g.tipos[t] || ''}</td>)}<td>{g.atrasadas || ''}</td><td>{horas(g.tempo_medio_h)}</td></tr>
            ))}</tbody>
          </table>
        </VerTabela>
      </div>
      {comMapa && (
        <Suspense fallback={<div className="vt-mapa" />}>
          <MapaCidades cidades={p.grupos.cidade} sel={dim === 'cidade' ? sel : undefined} aoEscolher={(c) => aoGrupo('cidade', c)} />
        </Suspense>
      )}
    </div>
  );
}
