// Lista da tela Vistorias: linhas ricas (código, imobiliária, endereço + cidade, tipo, vistoriador, data, fotos, etapa,
// IA/revisão, tempo na etapa) com ações rápidas; agrupada por dia ou por etapa; vazio com sugestões, nunca beco sem saída.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icone } from '../../ui/Icone';
import {
  ETAPAS_IMOB, ETAPAS_V, ROTULO_ALERTA, corEtapaV, rotuloEtapa, type EtapaV, type FiltrosV, type LinhaV, type PainelV,
} from '../../dados/painelVistorias';
import { corDoTipo, corTipo, diaLongo, hojeIso, rotuloTipo, somarDias } from '../../util';
import { BotaoReenviar } from '../VistoriaDoApp';
import { iniciais, nomeImob, nomeLugar } from './rotulos';
import { QuemLiberou, TempoLiberacao } from './QuemLiberou';
import { SeletorVistoriador, podeAtribuir } from './SeletorVistoriador';

const H = 3600000;
export function haQuanto(iso: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - +new Date(iso);
  if (ms < 0) {
    const h = -ms / H;
    return h < 24 ? `em ${Math.max(1, Math.round(h))} h` : `em ${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? 'dia' : 'dias'}`;
  }
  const min = ms / 60000;
  if (min < 60) return `há ${Math.max(1, Math.round(min))} min`;
  if (min < 48 * 60) return `há ${Math.round(min / 60)} h`;
  return `há ${Math.round(min / 1440)} dias`;
}
const diaDe = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const horaDe = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

export function textoFotos(l: LinhaV): { t: string; pend: boolean; dica?: string } {
  const total = l.total_fotos, conf = l.fotos_confirmadas;
  if (!total && !conf) return { t: l.origem === 'agenda' ? '' : 'Sem fotos ainda', pend: false };
  const pend = Math.max(0, total - conf);
  if (pend > 0) return { t: `${total} fotos · ${pend} ${pend === 1 ? 'pendente' : 'pendentes'} de envio`, pend: true, dica: `${conf} de ${total} já chegaram ao servidor` };
  const extra = conf - total;
  return {
    t: `${total} ${total === 1 ? 'foto' : 'fotos'} · todas recebidas`, pend: false,
    dica: extra > 0 ? `${total} no laudo e todas no servidor; ${extra} ${extra === 1 ? 'foto enviada saiu' : 'fotos enviadas saíram'} do laudo no app (troca ou exclusão)` : 'Todas no servidor',
  };
}

function textoRevisao(l: LinhaV, imob: boolean): string {
  if (l.etapa === 'frustrada') return 'Vistoria frustrada';
  if (imob) return l.etapa === 'liberada' ? (l.contestacoes_abertas ? 'Contestação aberta' : 'Laudo pronto') : '';
  switch (l.etapa) {
    case 'agendada': return l.sem_registro ? 'Sem registro no app' : l.vistoriador ? '' : 'Sem vistoriador';
    case 'campo': return l.mexida_em ? `Última atividade no app ${haQuanto(l.mexida_em)}` : 'No app';
    case 'recebida': return 'IA ainda não passou';
    case 'revisao': return l.ia_em ? (l.achados_abertos ? `IA: ${l.achados_abertos} ${l.achados_abertos === 1 ? 'achado aberto' : 'achados abertos'}` : 'IA: nada em aberto') : 'Revisão da equipe';
    case 'ajustes': return `${l.refazer_pendentes} ${l.refazer_pendentes === 1 ? 'ajuste pedido' : 'ajustes pedidos'} ao vistoriador`;
    case 'liberada': return l.revisor_email === 'IA' ? 'Liberada pela IA' : 'Liberada pela equipe';
    case 'contestacao': return `${l.contestacoes_abertas} ${l.contestacoes_abertas === 1 ? 'contestação aberta' : 'contestações abertas'}`;
  }
}

/** A imobiliária edita o próprio agendamento enquanto a Renova não define o vistoriador (o banco confere de novo). */
export function imobPodeEditar(l: LinhaV): boolean {
  return l.etapa === 'agendada' && !l.sem_registro && !!l.agenda_painel && !!l.agenda_id && !l.vistoria_id && !l.vistoriador && !l.vistoriador_email;
}

/** Para onde o clique na linha leva: a revisão (ou o laudo, para a imobiliária) ou o agendamento. */
export function destinoLinha(l: LinhaV, imob: boolean): string | null {
  if (l.etapa === 'frustrada' && l.agenda_id) return `/vistorias/frustrada/${encodeURIComponent(l.agenda_id)}`;
  const laudoPronto = l.etapa === 'liberada' || l.etapa === 'contestacao';
  return imob ? (laudoPronto && l.vistoria_id ? `/vistorias/${l.vistoria_id}` : imobPodeEditar(l) ? `/agenda/${encodeURIComponent(l.agenda_id!)}` : null)
    : l.vistoria_id ? `/vistorias/${l.vistoria_id}` : l.agenda_id ? `/agenda/${l.agenda_id}` : null;
}

export type VisaoLista = 'tabela' | 'dia' | 'etapa';
export function SegVisao({ visao, aoVisao }: { visao: VisaoLista; aoVisao: (v: VisaoLista) => void }) {
  return (
    <div className="vt-seg" role="group" aria-label="Como ver a lista">
      <button aria-pressed={visao === 'tabela'} onClick={() => aoVisao('tabela')}>Tabela</button>
      <button aria-pressed={visao === 'dia'} onClick={() => aoVisao('dia')}>Por dia</button>
      <button aria-pressed={visao === 'etapa'} onClick={() => aoVisao('etapa')}>Por etapa</button>
    </div>
  );
}

/** Saída/revistoria ainda não feita: mostra se a base (PDF da entrada ou nossa vistoria) já está no agendamento. */
function SeloBase({ l }: { l: LinhaV }) {
  if (!l.base || l.cancelada || (l.etapa !== 'agendada' && l.etapa !== 'campo')) return null;
  const rev = /^REVISTORIA$/i.test(String(l.tipo ?? ''));
  const nome = rev ? 'saída' : 'entrada';
  if (l.base.origem) return <span className="selo selo-verde" title={`A nossa vistoria de ${nome} está ligada como base.`}>Base ligada</span>;
  if (l.base.pdf) return <Link className="selo selo-verde" to={`/agenda/${encodeURIComponent(l.agenda_id!)}`} title={`PDF da ${nome} anexado. Clique para abrir o agendamento e ver o PDF.`}>PDF da {nome} anexado</Link>;
  return <Link className="selo selo-vermelho" to={`/agenda/${encodeURIComponent(l.agenda_id!)}`} title={`Falta a vistoria base: abra o agendamento e anexe o PDF da ${nome}.`}>Falta o PDF</Link>;
}

function Linha({ l, imob, aoLiberar, liberando }: { l: LinhaV; imob: boolean; aoLiberar: (l: LinhaV) => void; liberando: boolean }) {
  const navegar = useNavigate();
  const fotos = textoFotos(l);
  const rev = textoRevisao(l, imob);
  const laudoPronto = l.etapa === 'liberada' || l.etapa === 'contestacao';
  const destino = destinoLinha(l, imob);
  const curto = l.chave.replace(/^rv-/, '').slice(0, 8).toUpperCase();
  return (
    <article className={`vt-item${destino ? ' clicavel' : ''}`} style={{ ['--tipo' as string]: corDoTipo(l.tipo) }}
      onClick={(e) => { if (destino && !(e.target as HTMLElement).closest('a,button')) navegar(destino); }}>
      <div style={{ minWidth: 0 }}>
        <div className="vt-item-l1">
          {l.codigo_rv
            ? <span className="vt-codigo">{l.codigo_rv}</span>
            : <span className="vt-codigo curto" title="Ainda sem código: aberta no app sem agendamento. O código nasce quando o vistoriador conclui.">#{curto}</span>}
          <span className={`selo ${corTipo(l.tipo)}`}>{rotuloTipo(l.tipo)}</span>
          <span className={`vt-chip-etapa e-${l.etapa}`}>
            {l.etapa === 'contestacao' ? <Icone nome="contestacao" tam={12} /> : <i style={{ background: corEtapaV(l.etapa) }} aria-hidden="true" />}
            {rotuloEtapa(l.etapa, imob)}
          </span>
          {!imob && <SeloBase l={l} />}
          {!imob && l.desde && l.etapa !== 'agendada' && <span className={`vt-tempo${l.atrasada ? ' atraso' : ''}`} title="Tempo nesta etapa">{l.atrasada && '⚠ '}{haQuanto(l.desde)} nesta etapa</span>}
          {!imob && l.alerta && <span className={`selo ${l.alerta === 'prontas' ? 'selo-verde' : l.alerta === 'parada_app' ? 'selo-vermelho' : 'selo-aviso'}`}>{ROTULO_ALERTA[l.alerta]}</span>}
        </div>
        <div className="vt-end">
          {destino ? <Link to={destino} style={{ color: 'inherit' }}>{l.endereco || 'Sem endereço'}</Link> : (l.endereco || 'Sem endereço')}
          {l.cidade && <small> · {nomeLugar(l.cidade)}</small>}
        </div>
        {imob && <CicloImob l={l} />}
        <div className="vt-item-l3">
          {!imob && <span><Icone nome="predio" tam={14} />{nomeImob(l.imobiliaria)}</span>}
          {!imob && podeAtribuir(l)
            ? <SeletorVistoriador l={l} />
            : <span title={l.vistoriador_email ?? ''}><span className={`vt-av${l.vistoriador ? '' : ' sem'}`} aria-hidden="true">{l.vistoriador ? iniciais(l.vistoriador) : '?'}</span>{l.vistoriador ?? 'Sem vistoriador'}</span>}
          <span><Icone nome="agenda" tam={14} />{l.data ? `${diaLongo(diaDe(l.data)).replace(/^(\w+)-feira/, '$1')} · ${horaDe(l.data)}` : '—'}</span>
          {fotos.t && <span className={fotos.pend ? 'vt-pend' : ''} title={fotos.dica}><Icone nome="foto" tam={14} />{fotos.t}</span>}
          {!imob && l.liberada_em && (l.etapa === 'liberada' || l.etapa === 'contestacao') ? <><QuemLiberou l={l} /><TempoLiberacao l={l} /></> : null}
          {rev && !(!imob && l.liberada_em && l.etapa === 'liberada') && <span className="vt-ia">{l.etapa === 'revisao' || l.etapa === 'recebida' ? <Icone nome="ia" tam={14} /> : null}{rev}</span>}
        </div>
      </div>
      <div className="vt-item-acoes">
        {!imob && l.vistoria_id && <Link className="btn btn-p btn-primario" to={`/vistorias/${l.vistoria_id}`}>Abrir revisão</Link>}
        {!imob && !l.vistoria_id && l.agenda_id && <Link className="btn btn-p" to={`/agenda/${l.agenda_id}`}>Abrir agendamento</Link>}
        {imob && imobPodeEditar(l) && <Link className="btn btn-p" to={`/agenda/${encodeURIComponent(l.agenda_id!)}`}>Editar agendamento</Link>}
        {laudoPronto && l.vistoria_id && <Link className={`btn btn-p${imob ? ' btn-primario' : ''}`} to={imob ? `/vistorias/${l.vistoria_id}` : `/vistorias/${l.vistoria_id}/laudo`}>Ver laudo</Link>}
        {!imob && l.vistoria_id && ['campo', 'recebida', 'revisao', 'ajustes'].includes(l.etapa) && <BotaoReenviar vistoriaId={l.vistoria_id} />}
        {!imob && l.alerta === 'prontas' && <button className="btn btn-p btn-ok" disabled={liberando} onClick={() => aoLiberar(l)}>{liberando ? 'Liberando…' : 'Liberar'}</button>}
      </div>
    </article>
  );
}

/** Imobiliária: a vistoria numa linha do tempo curta — agendada → feita → em revisão → laudo pronto (→ contestação). */
function CicloImob({ l }: { l: LinhaV }) {
  const passos: [string, string][] = [['agendada', 'Agendada'], ['campo', 'Feita'], ['revisao', 'Em revisão'], ['liberada', 'Laudo pronto']];
  if (l.etapa === 'contestacao') passos.push(['contestacao', 'Contestação']);
  const ordem = ['agendada', 'campo', 'recebida', 'revisao', 'ajustes', 'liberada', 'contestacao'];
  const pos = (e: string) => (e === 'recebida' || e === 'ajustes' ? ordem.indexOf('revisao') : ordem.indexOf(e));
  const atual = pos(l.etapa);
  return (
    <ol className="vt-mini-ciclo" aria-label="Andamento">
      {passos.map(([k, t]) => {
        const i = pos(k);
        const est = i < atual ? 'feito' : i === atual ? 'atual' : 'futuro';
        return <li key={k} className={est} aria-current={est === 'atual' ? 'step' : undefined}><i aria-hidden="true" />{t}</li>;
      })}
    </ol>
  );
}

export function Lista({ p, imob, agrupar, aoAgrupar, filtros, periodo, aoMudar, aoLiberar, liberando }: {
  p: PainelV; imob: boolean; agrupar: 'dia' | 'etapa'; aoAgrupar: (a: VisaoLista) => void; filtros: FiltrosV;
  periodo: string; aoMudar: (m: Record<string, string | null>) => void; aoLiberar: (l: LinhaV) => void; liberando: string | null;
}) {
  const [qtd, setQtd] = useState(30);
  useEffect(() => setQtd(30), [p, agrupar]);
  const ls = p.linhas.slice(0, qtd);
  const tit = filtros.alerta ? ROTULO_ALERTA[filtros.alerta] : filtros.etapa ? rotuloEtapa(filtros.etapa, imob) : 'Todas as vistorias';
  const secoes: { k: string; tit: string; cor?: string; itens: LinhaV[] }[] = [];
  if (agrupar === 'etapa') {
    for (const e of imob ? ETAPAS_IMOB : ETAPAS_V) {
      const it = ls.filter((l) => l.etapa === e);
      if (it.length) secoes.push({ k: e, tit: rotuloEtapa(e, imob), cor: corEtapaV(e), itens: it });
    }
  } else {
    const hoje = hojeIso(), ontem = somarDias(hoje, -1), amanha = somarDias(hoje, 1);
    const m = new Map<string, LinhaV[]>();
    for (const l of ls) { const d = diaDe(l.data); if (!m.has(d)) m.set(d, []); m.get(d)!.push(l); }
    for (const [d, it] of m) secoes.push({ k: d, tit: `${d === hoje ? 'Hoje · ' : d === ontem ? 'Ontem · ' : d === amanha ? 'Amanhã · ' : ''}${d ? diaLongo(d) : 'Sem data'}`, itens: it });
  }
  return (
    <section aria-label="Lista de vistorias">
      <div className="vt-lista-cab">
        <h2>{tit}<small>{p.total_linhas} {p.total_linhas === 1 ? 'vistoria' : 'vistorias'}{filtros.alerta ? ' · em qualquer data' : ''}</small></h2>
        <SegVisao visao={agrupar} aoVisao={aoAgrupar} />
      </div>
      {!ls.length ? <Vazio p={p} imob={imob} filtros={filtros} periodo={periodo} aoMudar={aoMudar} /> : (
        <>
          {secoes.map((s) => (
            <div key={s.k} className="vt-secao">
              <div className="vt-secao-tit">{s.cor && <i style={{ background: s.cor }} aria-hidden="true" />}{s.tit}<span>· {s.itens.length}</span></div>
              <div className="vt-itens">{s.itens.map((l) => <Linha key={l.chave} l={l} imob={imob} aoLiberar={aoLiberar} liberando={liberando === l.chave} />)}</div>
            </div>
          ))}
          {p.linhas.length > ls.length && (
            <div className="vt-mais-linhas">
              <button className="btn" onClick={() => setQtd((q) => q + 30)}>Mostrar mais {Math.min(30, p.linhas.length - ls.length)}</button>
              <div style={{ marginTop: 6 }}>Mostrando {ls.length} de {p.total_linhas}</div>
            </div>
          )}
          {p.total_linhas > p.linhas.length && ls.length === p.linhas.length && <div className="vt-mais-linhas">Mostrando {ls.length} de {p.total_linhas}. Use os filtros ou um período menor para ver as outras.</div>}
        </>
      )}
    </section>
  );
}

/** Vazio com saída: diz o que há nas etapas vizinhas e oferece os atalhos. */
export function Vazio({ p, imob, filtros, periodo, aoMudar }: { p: PainelV; imob: boolean; filtros: FiltrosV; periodo: string; aoMudar: (m: Record<string, string | null>) => void }) {
  const e = filtros.etapa;
  const etapas = imob ? ETAPAS_IMOB : ETAPAS_V;
  const outras = etapas.filter((x) => x !== e && p.etapas[x] > 0);
  const vizinhas: Partial<Record<EtapaV, EtapaV[]>> = {
    revisao: ['recebida', 'campo', 'ajustes'], recebida: ['campo', 'revisao'], ajustes: ['revisao', 'campo'], liberada: ['revisao', 'recebida'],
    contestacao: ['liberada'], campo: ['agendada', 'recebida'], agendada: ['campo'],
  };
  const sugest = (e ? (vizinhas[e] ?? []).filter((x) => etapas.includes(x) && p.etapas[x] > 0) : outras).slice(0, 3);
  const frase: Partial<Record<EtapaV, string>> = {
    campo: imob ? 'em andamento' : 'aguardando o vistoriador enviar', recebida: 'chegaram e aguardam revisão', revisao: 'em revisão',
    ajustes: 'com ajustes pedidos ao vistoriador', liberada: 'liberadas', agendada: 'agendadas', contestacao: 'em contestação',
  };
  const temFiltro = !!(filtros.tipo || filtros.vistoriador || filtros.imob || filtros.cidade || filtros.regiao || filtros.busca);
  const titulo = e ? `Nenhuma ${rotuloEtapa(e, imob).toLowerCase()} agora` : filtros.alerta ? 'Nada pendente aqui' : 'Nenhuma vistoria neste período';
  const resumo = sugest.map((x) => `${p.etapas[x]} ${frase[x] ?? rotuloEtapa(x, imob).toLowerCase()}`).join(' · ');
  return (
    <div className="card vt-vazio">
      <div className="vt-vazio-ic"><Icone nome="ok" tam={28} /></div>
      <h3>{titulo}{resumo ? ` — ${resumo}` : ''}</h3>
      <p>{e === 'revisao' && !imob ? 'Fila de revisão em dia. Veja o que vem a seguir:' : temFiltro ? 'Os filtros podem estar escondendo vistorias.' : 'Tente outra etapa ou um período maior.'}</p>
      <div className="vt-sugestoes">
        {sugest.map((x) => (
          <button key={x} className="btn" onClick={() => aoMudar({ etapa: x, alerta: null })}>
            <i style={{ width: 9, height: 9, borderRadius: '50%', background: corEtapaV(x), display: 'inline-block' }} aria-hidden="true" />
            Ver {p.etapas[x]} {rotuloEtapa(x, imob).toLowerCase()}
          </button>
        ))}
        {(e || filtros.alerta) && <button className="btn" onClick={() => aoMudar({ etapa: null, alerta: null })}>Ver todas as etapas</button>}
        {periodo !== '30d' && periodo !== 'mes' && <button className="btn" onClick={() => aoMudar({ periodo: '30d', de: null, ate: null })}>Ampliar para 30 dias</button>}
        {temFiltro && <button className="btn" onClick={() => aoMudar({ tipo: null, vist: null, imob: null, cidade: null, regiao: null, q: null })}>Limpar filtros</button>}
      </div>
    </div>
  );
}
