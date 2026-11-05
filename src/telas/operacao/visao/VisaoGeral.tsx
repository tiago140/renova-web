// Operação › Visão geral: a operação de forma visual, por imobiliária, por dia e por vistoriador.
// Período (hoje, semana, mês, personalizado) + região + tipo valem para tudo abaixo. Números do topo comparam com o
// período anterior. Estado na URL (dá para voltar com o botão do navegador e mandar o link).
// Dados: rv_visao_geral (painel/BACKEND.md › Operação). Regras de gráfico: skill dataviz.
import { useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { diasEntre, lerVisao, itensDe, numeros, periodoAnterior, periodoDe, type ModoPeriodo, type Numeros, type VgDados, type VgLinha } from '../../../dados/visao';
import { operacao } from '../../../dados/operacao';
import { Carregando, Erro, FalhaAtualizar, useCarregar } from '../../../ui/comum';
import { Icone } from '../../../ui/Icone';
import { dataBr, diaCurto, hojeIso, rotuloTipo, somarDias } from '../../../util';
import { corEtapa, ProvedorBalao } from './graficos';
import PorImobiliaria from './PorImobiliaria';
import PorDia from './PorDia';
import PorVistoriador from './PorVistoriador';
import './visao.css';
import { irNoPortal, usePodeNoPortal } from '../../../ui/portal';

export type Pivo = 'imob' | 'dia' | 'vist';
const PIVOS: [Pivo, string, Parameters<typeof Icone>[0]['nome']][] = [
  ['imob', 'Por imobiliária', 'predio'], ['dia', 'Por dia', 'agenda'], ['vist', 'Por vistoriador', 'pessoas'],
];
const MODOS: [ModoPeriodo, string][] = [['ontem', 'Ontem'], ['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['semana', 'Semana'], ['mes', 'Mês'], ['custom', 'Personalizado']];
const ANTERIOR: Record<ModoPeriodo, string> = { ontem: 'anteontem', hoje: 'ontem', amanha: 'hoje', semana: 'semana passada', mes: 'mês passado', custom: 'período anterior' };
export const TIPOS_FILTRO = ['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'];

/** O que cada visão recebe. */
export interface CtxVisao {
  dados: VgDados;
  itens: VgLinha[];
  de: string;
  ate: string;
  hoje: string;
  regiao: string;
  tipo: string;
  tique: number;
  qs: URLSearchParams;
  /** Muda parâmetros da URL; `empilhar` = cria entrada no histórico (abrir detalhe). */
  ir: (mudancas: Record<string, string | null>, empilhar?: boolean) => void;
}

export default function VisaoGeral({ tique }: { tique: number }) {
  const finPortal = usePodeNoPortal('painel');
  const [qs, setQs] = useSearchParams();
  const hoje = hojeIso();
  const pivo = (PIVOS.some(([k]) => k === qs.get('vg')) ? qs.get('vg') : 'imob') as Pivo;
  const modo = (MODOS.some(([k]) => k === qs.get('vp')) ? qs.get('vp') : 'semana') as ModoPeriodo;
  const [de, ate] = periodoDe(modo, hoje, qs.get('vde') ?? undefined, qs.get('vate') ?? undefined);
  const regiao = qs.get('vr') ?? '';
  const tipo = qs.get('vt') ?? '';
  const [pde, pate] = periodoAnterior(modo, de, ate);

  const ir = (m: Record<string, string | null>, empilhar = false) =>
    setQs((q) => {
      const n = new URLSearchParams(q);
      n.set('aba', 'visao');
      for (const [k, v] of Object.entries(m)) {
        if (v == null || v === '') n.delete(k);
        else n.set(k, v);
      }
      return n;
    }, { replace: !empilhar });

  const regioes = useCarregar(() => operacao.regioes().catch(() => [] as string[]), []);
  const atual = useCarregar(() => lerVisao(de, ate, regiao || null, tipo || null), [de, ate, regiao, tipo, tique], [de, ate, regiao, tipo]);
  const anterior = useCarregar(() => lerVisao(pde, pate, regiao || null, tipo || null).catch(() => undefined), [pde, pate, regiao, tipo]);
  const itens = useMemo(() => (atual.dados ? itensDe(atual.dados) : []), [atual.dados]);
  const itensAnt = useMemo(() => (anterior.dados ? itensDe(anterior.dados) : null), [anterior.dados]);

  const mudarModo = (m: ModoPeriodo) => {
    if (m === 'custom') ir({ vp: 'custom', vde: de, vate: ate });
    else ir({ vp: m, vde: null, vate: null, vd: null, vdia: null });
  };
  const textoPeriodo = de === ate ? diaCurto(de) : `${dataBr(de)} a ${dataBr(ate)}`;

  return (
    <ProvedorBalao>
      <div className="vg">
        {finPortal && (
          // Indicadores do portal: Financeiro (faturamento, lucro, fechamento) · Operação (esta tela)
          <div className="segmento" role="group" aria-label="Aba dos indicadores" style={{ marginBottom: 12 }}>
            <button aria-pressed={false} onClick={() => irNoPortal('painel')}>Financeiro</button>
            <button aria-pressed>Operação</button>
          </div>
        )}
        {/* filtros: uma linha só, acima de tudo o que eles afetam */}
        <div className="vg-filtros" role="group" aria-label="Filtros da visão geral">
          <div className="vg-seg" role="radiogroup" aria-label="Período">
            {MODOS.map(([k, nome]) => (
              <button key={k} type="button" role="radio" aria-checked={modo === k} onClick={() => mudarModo(k)}>{nome}</button>
            ))}
          </div>
          {modo === 'custom' && (
            <div className="vg-datas">
              <label className="campo"><span>De</span>
                <input type="date" value={de} max={ate} onChange={(e) => e.target.value && ir({ vde: e.target.value })} />
              </label>
              <label className="campo"><span>Até</span>
                <input type="date" value={ate} min={de} onChange={(e) => e.target.value && ir({ vate: e.target.value })} />
              </label>
            </div>
          )}
          <label className="campo"><span>Região</span>
            <select value={regiao} onChange={(e) => ir({ vr: e.target.value })}>
              <option value="">Todas</option>
              {(regioes.dados ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <label className="campo"><span>Tipo</span>
            <select value={tipo} onChange={(e) => ir({ vt: e.target.value })}>
              <option value="">Todos</option>
              {TIPOS_FILTRO.map((x) => <option key={x} value={x}>{rotuloTipo(x)}</option>)}
            </select>
          </label>
          <span className="vg-periodo-txt suave pequeno">{textoPeriodo}{atual.carregando && atual.dados ? ' · atualizando…' : ''}</span>
        </div>

        <FalhaAtualizar erro={atual.erro} dados={atual.dados} tentar={atual.recarregar} />
        {atual.erro && !atual.dados ? (
          <Erro erro={atual.erro} tentar={atual.recarregar} />
        ) : !atual.dados ? (
          <Carregando />
        ) : (
          <div className={atual.carregando ? 'vg-recarregando' : undefined}>
            {(() => {
              // período que ainda não acabou: a variação compara "até hoje" com o mesmo trecho do período anterior
              const parcial = de <= hoje && hoje < ate;
              const corte = parcial ? diasEntre(de, hoje).length : 0;
              const fimAnt = parcial ? somarDias(pde, corte - 1) : pate;
              const nAgora = parcial ? numeros(itens.filter((l) => l.dia <= hoje)) : null;
              const nAnt = itensAnt ? numeros(itensAnt.filter((l) => l.dia <= fimAnt)) : null;
              return <Numeros n={numeros(itens)} base={nAgora} ant={nAnt} rotuloAnt={parcial ? `${ANTERIOR[modo]} até ${fimAnt.slice(8)}/${fimAnt.slice(5, 7)}` : ANTERIOR[modo]} />;
            })()}

            <div className="vg-pivo" role="tablist" aria-label="Ver a operação">
              {PIVOS.map(([k, nome, ic]) => (
                <button key={k} type="button" role="tab" aria-selected={pivo === k}
                  onClick={() => ir({ vg: k, vi: null, vd: null, vv: null }, true)}>
                  <Icone nome={ic} tam={17} /> {nome}
                </button>
              ))}
            </div>

            {(() => {
              const ctx: CtxVisao = { dados: atual.dados, itens, de, ate, hoje, regiao, tipo, tique, qs, ir };
              if (pivo === 'imob') return <PorImobiliaria ctx={ctx} />;
              if (pivo === 'dia') return <PorDia ctx={ctx} />;
              return <PorVistoriador ctx={ctx} />;
            })()}
          </div>
        )}
      </div>
    </ProvedorBalao>
  );
}

// ---------------------------------------------------------------------------
// Números do topo, com variação contra o período anterior
// ---------------------------------------------------------------------------
type Sentido = 'bom' | 'ruim' | 'neutro';
const NUMEROS: { k: keyof Numeros; rotulo: string; cor: string; icone?: Parameters<typeof Icone>[0]['nome']; sobe: Sentido; dica: string }[] = [
  { k: 'agendadas', rotulo: 'Agendadas', cor: corEtapa('agendada'), sobe: 'bom', dica: 'Vistorias na agenda no período (todas, já feitas ou não).' },
  { k: 'em_andamento', rotulo: 'Em andamento', cor: corEtapa('em_andamento'), sobe: 'neutro', dica: 'Começaram e ainda não terminaram.' },
  { k: 'concluidas', rotulo: 'Concluídas', cor: corEtapa('concluida'), sobe: 'bom', dica: 'Terminadas no campo (inclui as que já estão em revisão ou liberadas).' },
  { k: 'atrasadas', rotulo: 'Atrasadas', cor: 'var(--vg-critico)', icone: 'alerta', sobe: 'ruim', dica: 'Começaram mais de 15 min depois do horário ou passaram do horário sem começar.' },
  { k: 'em_revisao', rotulo: 'Em revisão', cor: corEtapa('em_revisao'), sobe: 'neutro', dica: 'Laudos do período que estão em revisão agora.' },
  { k: 'liberadas', rotulo: 'Liberadas', cor: corEtapa('liberada'), sobe: 'bom', dica: 'Laudos do período já liberados para a imobiliária.' },
];

function Numeros({ n, base, ant, rotuloAnt }: { n: Numeros; base: Numeros | null; ant: Numeros | null; rotuloAnt: string }) {
  return (
    <div className="vg-nums">
      {NUMEROS.map((x) => {
        const v = n[x.k];
        const a = ant?.[x.k];
        const d = a == null ? null : (base ? base[x.k] : v) - a;
        const classe = d == null || d === 0 || x.sobe === 'neutro' ? 'vg-d-neutro' : (d > 0) === (x.sobe === 'bom') ? 'vg-d-bom' : 'vg-d-ruim';
        let delta: ReactNode = null;
        if (d != null) {
          delta = (
            <small className={`vg-delta ${classe}`}>
              <span aria-hidden="true">{d > 0 ? '▲' : d < 0 ? '▼' : '='}</span>
              {d === 0 ? ' igual a' : ` ${d > 0 ? '+' : '−'}${Math.abs(d)} vs`} {rotuloAnt}
            </small>
          );
        }
        return (
          <div key={x.k} className="vg-num" title={base ? `${x.dica} A variação compara até hoje com o mesmo trecho do período anterior.` : x.dica}>
            <span className="vg-num-rot">
              {x.icone ? <span style={{ color: x.cor }}><Icone nome={x.icone} tam={14} /></span> : <i style={{ background: x.cor }} aria-hidden="true" />}
              {x.rotulo}
            </span>
            <b>{v}</b>
            {delta}
          </div>
        );
      })}
    </div>
  );
}

/** Cabeçalho de detalhe com "voltar". */
export function CabDetalhe({ voltar, rotuloVoltar, titulo, sub, children }: { voltar: () => void; rotuloVoltar: string; titulo: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="vg-det-cab">
      <button type="button" className="btn btn-p" onClick={voltar}><Icone nome="voltar" tam={16} /> {rotuloVoltar}</button>
      <div className="cresce">
        <h2>{titulo}</h2>
        {sub && <div className="suave pequeno">{sub}</div>}
      </div>
      {children}
    </div>
  );
}
