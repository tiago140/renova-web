// Contestações: todas de uma vez, num quadro (Tiago, 03/11/2026: "precisa ficar num lugar visual onde tem todas ao
// mesmo tempo"). Colunas Abertas / Respondidas / Encerradas; cada cartão traz o código, o endereço, a imobiliária,
// quem contestou, o prazo e o texto de cada item. "Responder" abre a contestação (equipe Renova); "Vistoria" abre a
// vistoria. A imobiliária vê só as dela. A etapa "Contestação" em Vistorias e as abas da vistoria continuam iguais.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { ContestacaoQuadro } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, useAviso, useCarregar } from '../ui/comum';
import { ROTULO_PAPEL, dataBr, dataHoraBr, mensagemErro } from '../util';

const MOTIVOS_EDICAO = ['Correção de português', 'Conteúdo indevido / ofensivo', 'Dados pessoais expostos', 'Outro'];

type Sit = ContestacaoQuadro['situacao'];
const COLUNAS: [Sit, string, string][] = [
  ['aberta', 'Abertas', 'var(--pendente)'],
  ['respondida', 'Respondidas', 'var(--ok)'],
  ['encerrada', 'Encerradas', 'var(--apagado, #7A80A0)'],
];
const DIA = 86400000;

/** Dias até o fim do prazo (negativo = venceu); null sem prazo. */
export function diasAte(prazo: string | null, agora = Date.now()): number | null {
  if (!prazo) return null;
  const t = new Date(prazo).getTime();
  return Number.isNaN(t) ? null : Math.ceil((t - agora) / DIA);
}

function textoPrazo(d: number | null): string {
  if (d === null) return 'sem prazo';
  if (d < 0) return `venceu há ${-d} ${-d === 1 ? 'dia' : 'dias'}`;
  if (d === 0) return 'vence hoje';
  return `faltam ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

export default function ContestacoesQuadro() {
  const conta = useConta();
  const r = useCarregar(() => dados.contestacoesQuadro(conta.escopo), [conta.escopo.imobId], [conta.escopo.imobId], { aoVivo: 30000 });
  const [busca, setBusca] = useState('');
  const [imob, setImob] = useState('');
  const [papel, setPapel] = useState('');
  const [urgentes, setUrgentes] = useState(false);

  const todas = r.dados ?? [];
  const imobs = useMemo(() => [...new Map(todas.filter((c) => c.imob_id).map((c) => [c.imob_id!, c.imobiliaria ?? c.imob_id!])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1])), [todas]);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return todas.filter((c) => {
      if (imob && c.imob_id !== imob) return false;
      if (papel && (papel === 'locador' || papel === 'locatario' || papel === 'indefinido' ? (c.parte ?? 'indefinido') !== papel : c.papel !== papel)) return false;
      if (urgentes) {
        const d = diasAte(c.prazo);
        if (c.situacao !== 'aberta' || d === null || d > 3) return false;
      }
      if (!q) return true;
      return [c.endereco, c.codigo_rv, c.nome, c.imobiliaria, ...c.itens.map((i) => `${i.item} ${i.texto}`)]
        .some((x) => (x ?? '').toLowerCase().includes(q));
    });
  }, [todas, busca, imob, papel, urgentes]);
  // mais urgente primeiro: prazo que vence antes; sem prazo no fim
  const porColuna = (s: Sit) => filtradas.filter((c) => c.situacao === s)
    .sort((a, b) => (diasAte(a.prazo) ?? 1e9) - (diasAte(b.prazo) ?? 1e9) || String(b.enviada_em).localeCompare(String(a.enviada_em)));

  if (r.erro && !r.dados) return <Erro erro={r.erro} tentar={r.recarregar} />;
  const abertas = todas.filter((c) => c.situacao === 'aberta').length;
  return (
    <div className="pilha" style={{ gap: 14 }}>
      <Topo titulo="Contestações" sub={r.dados ? <span>{abertas} {abertas === 1 ? 'aberta' : 'abertas'} · {todas.length} no total</span> : undefined}>
        <button className="btn" onClick={r.recarregar}><Icone nome="refazer" />Atualizar</button>
      </Topo>
      <FalhaAtualizar erro={r.erro} dados={r.dados} tentar={r.recarregar} />

      <div className="card card-p linha" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <label className="campo" style={{ flex: '2 1 220px', margin: 0 }}>
          <span>Buscar</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Endereço, código RV, nome ou texto" />
        </label>
        {conta.gestor && imobs.length > 1 && (
          <label className="campo" style={{ flex: '1 1 180px', margin: 0 }}>
            <span>Imobiliária</span>
            <select value={imob} onChange={(e) => setImob(e.target.value)}>
              <option value="">Todas</option>
              {imobs.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </label>
        )}
        <label className="campo" style={{ flex: '1 1 150px', margin: 0 }}>
          <span>Quem contestou</span>
          <select value={papel} onChange={(e) => setPapel(e.target.value)}>
            <option value="">Todos</option>
            <option value="locador">Locador</option>
            <option value="locatario">Locatário</option>
            <option value="indefinido">Sem definir (CPF não bateu com o laudo)</option>
          </select>
        </label>
        <label className="linha" style={{ gap: 6, paddingBottom: 8 }}>
          <input type="checkbox" checked={urgentes} onChange={(e) => setUrgentes(e.target.checked)} />
          <span>Vencendo em até 3 dias</span>
        </label>
      </div>

      {!r.dados ? <Carregando texto="Lendo as contestações…" /> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, alignItems: 'start' }}>
          {COLUNAS.map(([s, titulo, cor]) => {
            const lista = porColuna(s);
            return (
              <section key={s} className="pilha" style={{ gap: 10, background: 'var(--fundo, #F4F5F9)', borderRadius: 14, padding: 10, borderTop: `4px solid ${cor}` }}>
                <div className="linha" style={{ justifyContent: 'space-between' }}>
                  <b>{titulo}</b>
                  <span className="selo">{lista.length}</span>
                </div>
                {lista.length === 0 && <p className="suave pequeno" style={{ margin: 4 }}>Nenhuma contestação aqui.</p>}
                {lista.map((c) => <Cartao key={c.id} c={c} gestor={conta.gestor} aoMudar={r.recarregar} />)}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Cartao({ c, gestor, aoMudar }: { c: ContestacaoQuadro; gestor: boolean; aoMudar: () => void }) {
  const d = diasAte(c.prazo);
  const urgente = c.situacao === 'aberta' && d !== null && d <= 3;
  const [todos, setTodos] = useState(false);
  const itens = todos ? c.itens : c.itens.slice(0, 3);
  return (
    <article className="card card-p pilha" style={{ gap: 8, borderLeft: urgente ? '4px solid var(--pendente)' : undefined }}>
      <div className="linha" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span className="pequeno forte" style={{ fontFamily: "var(--mono, monospace)" }}>{c.codigo_rv ?? 'sem código'}</span>
        <span className={`selo ${urgente ? 'selo-vermelho' : d !== null && d < 0 ? '' : 'selo-azul'}`} title={c.prazo ? `Prazo até ${dataHoraBr(c.prazo)}` : undefined}>
          <Icone nome="relogio" tam={12} />{c.situacao === 'aberta' ? textoPrazo(d) : c.prazo ? `prazo ${dataBr(c.prazo)}` : 'sem prazo'}
        </span>
      </div>
      <div className="forte" style={{ lineHeight: 1.3 }}>{c.endereco || 'Endereço não informado'}</div>
      <div className="suave pequeno">
        <EtiquetaParte c={c} />{' '}{c.imobiliaria ? `${c.imobiliaria} · ` : ''}{c.nome ?? (ROTULO_PAPEL[c.papel] ?? c.papel)}
        {c.enviada_em ? ` · enviada em ${dataBr(c.enviada_em)}` : ''}
      </div>
      <div className="pilha" style={{ gap: 6 }}>
        {itens.map((i) => <ItemCartao key={i.id} i={i} todos={todos} gestor={gestor} aoMudar={aoMudar} />)}
        {c.itens.length > 3 && (
          <button className="btn btn-fantasma btn-p" onClick={() => setTodos((x) => !x)}>
            {todos ? 'Mostrar menos' : `Ver os ${c.itens.length} itens`}
          </button>
        )}
      </div>
      <div className="linha" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span className="suave pequeno">{c.respondidos} de {c.total} respondidos</span>
        <span className="linha" style={{ gap: 6 }}>
          <Link className="btn btn-p" to={`/vistorias/${c.vistoria_id}?aba=${gestor ? 'contestacoes' : 'links'}`}>Vistoria</Link>
          {gestor && (
            <Link className="btn btn-p btn-marinho" to={`/contestacoes/${c.id}`}>
              {c.situacao === 'aberta' ? 'Responder' : 'Abrir'}
            </Link>
          )}
        </span>
      </div>
    </article>
  );
}

/** Um item contestado no cartão. A equipe Renova edita o texto ali mesmo (português ou conteúdo indevido);
 *  o original fica no histórico, que só a equipe vê (tela da contestação › "ver o original"). */
function ItemCartao({ i, todos, gestor, aoMudar }: { i: ContestacaoQuadro['itens'][number]; todos: boolean; gestor: boolean; aoMudar: () => void }) {
  const aviso = useAviso();
  const [editar, setEditar] = useState(false);
  const [texto, setTexto] = useState(i.texto);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    try {
      const r = await dados.editarApontamento(i.id, texto.trim(), motivo);
      aviso(r.mudou ? 'Texto editado. O original ficou guardado.' : 'O texto já era esse.');
      setEditar(false);
      aoMudar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div style={{ background: 'var(--fundo, #F4F5F9)', borderRadius: 8, padding: '6px 8px' }}>
      <div className="pequeno forte linha" style={{ gap: 6, justifyContent: 'space-between' }}>
        <span className="linha" style={{ gap: 6 }}>
          {i.respondido ? <Icone nome="ok" tam={12} /> : <Icone nome="contestacao" tam={12} />}
          {[i.ambiente, i.item].filter(Boolean).join(' › ') || 'Vistoria inteira'}
        </span>
        {gestor && !editar && (
          <button className="btn btn-fantasma btn-p" style={{ minHeight: 22, padding: '0 6px' }} onClick={() => { setTexto(i.texto); setEditar(true); }}
            title="Editar o texto (português ou conteúdo indevido); o original fica guardado"><Icone nome="lapis" tam={12} />Editar</button>
        )}
      </div>
      {editar ? (
        <div className="pilha" style={{ gap: 6, marginTop: 4 }}>
          <textarea className="entrada" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <select value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo da edição">
            <option value="">Motivo da edição…</option>
            {MOTIVOS_EDICAO.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <div className="linha" style={{ gap: 6 }}>
            <button className="btn btn-marinho btn-p" disabled={salvando || !motivo || !texto.trim() || texto.trim() === i.texto.trim()} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
            <button className="btn btn-p" onClick={() => setEditar(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="pequeno" style={{ display: '-webkit-box', WebkitLineClamp: todos ? undefined : 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          “{i.texto}”{i.editado && <span className="suave mini"> (editado pela Renova)</span>}
        </div>
      )}
    </div>
  );
}

/** "Contestação · Locador / Locatário" (Tiago, 28/11/2026): conferido pelo CPF com as partes do laudo; a equipe Renova
 *  corrige com um toque quando o CPF não bateu ou a pessoa se identificou errado. */
function EtiquetaParte({ c }: { c: ContestacaoQuadro }) {
  const conta = useConta();
  const aviso = useAviso();
  const [parte, setParte] = useState(c.parte ?? null);
  const rot = parte === 'locador' ? 'Contestação · Locador' : parte === 'locatario' ? 'Contestação · Locatário' : 'Contestação · quem?';
  async function trocar(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    if (!conta.gestor) return;
    const nova = parte === 'locador' ? 'locatario' : 'locador';
    if (!window.confirm(`Marcar esta contestação como do ${nova === 'locador' ? 'LOCADOR' : 'LOCATÁRIO'}?`)) return;
    try {
      const { sb } = await import('../dados/supabase');
      const x = await sb().rpc('rv_contestacao_definir_parte', { p_contestacao: c.id, p_parte: nova });
      if (x.error) throw new Error(x.error.message);
      setParte(nova);
      aviso('Quem contestou foi corrigido.');
    } catch (err) { aviso(mensagemErro(err), true); }
  }
  return (
    <button type="button" className={`selo cq-parte ${parte === 'locador' ? 'cq-locador' : parte === 'locatario' ? 'cq-locatario' : 'cq-indef'}`} onClick={trocar}
      title={conta.gestor ? `${c.parte_origem === 'manual' ? 'Definido pela equipe' : parte ? 'Conferido pelo CPF com as partes do laudo' : 'O CPF informado não bateu com as partes do laudo'} · toque para corrigir` : undefined}>
      {rot}
    </button>
  );
}
