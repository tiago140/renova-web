// Vistoria em equipe (até 3 vistoriadores na mesma vistoria) — ver painel/EQUIPE_VISTORIA.md.
// - EquipeDoAgendamento: o gestor monta a equipe (o vistoriador do agendamento lidera; + até 2).
// - EquipeDaVistoria: na revisão, a equipe, a divisão por ambientes, o relatório da junção e "Juntar agora".
// O app nunca cria equipe: o sistema manda.
import { useState } from 'react';
import { DEMO } from '../config';
import { dados } from '../dados';
import { sb } from '../dados/supabase';
import { Icone } from '../ui/Icone';
import { Erro, useAviso, useCarregar } from '../ui/comum';
import { dataHoraBr, mensagemErro } from '../util';

interface MembroEq { email: string; nome: string }
interface DivisaoEq { chave: string; responsavel: string | null; situacao: 'livre' | 'em_andamento' | 'concluido'; atualizado_em: string }
interface AmbienteEq { chave: string; nome: string; complemento?: string; ordem: number }
interface ParteEq { membro: string; atualizado_em: string; concluida: boolean; status: string | null; fotos: number; ambientes: Record<string, { itens: number; prontos: number; fotos: number }> }
interface ConflitoEq { ambiente_chave: string; ambiente: string; usado: string; membro: string; fotos: number; itens: { id: string; nome: string; descricao: string; situacao: string }[] }
interface RelatorioEq { ok: boolean; juntada_em: string; ambientes: number; itens: number; fotos: number; conflitos: ConflitoEq[]; avisos: string[]; faltam: string[]; mensagem?: string }
export interface EstadoEquipe {
  vistoria_id: string;
  agenda_id: string;
  lider: string;
  situacao: 'ativa' | 'cancelada';
  membros: MembroEq[];
  estrutura: AmbienteEq[];
  divisao: DivisaoEq[];
  partes: ParteEq[];
  juntada_em: string | null;
  relatorio: RelatorioEq | null;
}

const CORES = ['#255EC9', '#F26B1D', '#0E8C9B'];
const MAX_AJUDANTES = 2;

class ErroRpc extends Error {
  constructor(message: string, public codigo?: string) {
    super(message);
  }
}
async function rpc<T>(nome: string, params: Record<string, unknown>): Promise<T> {
  const r = await sb().rpc(nome, params);
  if (r.error) throw new ErroRpc(r.error.message, r.error.code);
  return r.data as T;
}
/** Função ainda não publicada no banco (PostgREST PGRST202 / Postgres 42883). */
const semFuncao = (e: unknown) => e instanceof ErroRpc && (e.codigo === 'PGRST202' || e.codigo === '42883');

function iniciais(nome: string) {
  const t = (nome.includes('@') ? nome.split('@')[0].replace(/[._\-+]+/g, ' ') : nome).trim().split(/\s+/).filter(Boolean);
  if (!t.length) return '?';
  return (t.length === 1 ? t[0].slice(0, 2) : t[0][0] + t[t.length - 1][0]).toUpperCase();
}

function Avatar({ m, i, tam = 28 }: { m: MembroEq; i: number; tam?: number }) {
  return (
    <span title={m.nome} aria-hidden style={{ width: tam, height: tam, borderRadius: '50%', background: CORES[i] ?? '#7B4FD6', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: tam * 0.38, flex: 'none' }}>
      {iniciais(m.nome || m.email)}
    </span>
  );
}

const nomeDe = (e: EstadoEquipe, email: string | null) => (email ? e.membros.find((m) => m.email === email)?.nome ?? email : '—');
const indiceDe = (e: EstadoEquipe, email: string | null) => Math.max(0, e.membros.findIndex((m) => m.email === email));

/** Agendamento: definir a equipe. O vistoriador do agendamento é o líder. */
export function EquipeDoAgendamento({ agendaId, vistEmail }: { agendaId: string; vistEmail: string }) {
  const aviso = useAviso();
  const membros = useCarregar(() => dados.membros(), []);
  const atual = useCarregar(() => (DEMO ? Promise.resolve(null) : rpc<EstadoEquipe | null>('rv_equipe_painel', { p_agenda_id: agendaId })), [agendaId, vistEmail]);   // trocar o vistoriador troca o líder (equipe_troca_lider.sql)
  const [ajudantes, setAjudantes] = useState<string[] | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const eq = atual.dados && atual.dados.situacao === 'ativa' ? atual.dados : null;
  const lider = vistEmail.toLowerCase();
  const lista = ajudantes ?? (eq ? eq.membros.map((m) => m.email).filter((m) => m !== lider && m !== eq.lider) : []);
  const nome = (email: string) => membros.dados?.find((m) => m.email.toLowerCase() === email)?.nome ?? email;
  const opcoes = (membros.dados ?? []).filter((m) => m.email.toLowerCase() !== lider && !lista.includes(m.email.toLowerCase()));
  const mudou = ajudantes !== null;

  async function salvar(novos: string[]) {
    setErro('');
    setSalvando(true);
    try {
      await rpc('rv_equipe_definir', { p_agenda_id: agendaId, p_ajudantes: novos });
      aviso(novos.length ? `Equipe salva: ${novos.length + 1} vistoriadores. Já aparece no app de todos.` : 'Equipe desfeita: a vistoria volta a ser de um vistoriador.');
      setAjudantes(null);
      atual.recarregar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  if (DEMO) return null;
  return (
    <section className="card pilha" aria-labelledby="titulo-equipe">
      <div className="linha-entre">
        <h2 id="titulo-equipe">Equipe <span className="suave pequeno">(opcional, até 3 vistoriadores na mesma vistoria)</span></h2>
        {eq && <span className="selo selo-azul">{eq.membros.length} vistoriadores</span>}
      </div>
      {!lider ? (
        <div className="aviso aviso-info pequeno"><Icone nome="info" />Escolha o vistoriador do agendamento: ele lidera a equipe.</div>
      ) : (
        <>
          <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="linha" style={{ gap: 6 }}><Avatar m={{ email: lider, nome: nome(lider) }} i={0} /> <b>{nome(lider)}</b> <span className="suave pequeno">líder</span></span>
            {lista.map((e, i) => (
              <span key={e} className="linha" style={{ gap: 6 }}>
                <Avatar m={{ email: e, nome: nome(e) }} i={i + 1} /> {nome(e)}
                <button type="button" className="btn btn-icone btn-fantasma" title="Tirar da equipe" aria-label={`Tirar ${nome(e)} da equipe`} onClick={() => setAjudantes(lista.filter((x) => x !== e))}><Icone nome="fechar" tam={14} /></button>
              </span>
            ))}
          </div>
          {lista.length < MAX_AJUDANTES && (
            <label className="campo" style={{ maxWidth: 360 }}>
              <span>+ vistoriador</span>
              <select value="" onChange={(ev) => ev.target.value && setAjudantes([...lista, ev.target.value])}>
                <option value="">Escolher…</option>
                {opcoes.map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
              </select>
            </label>
          )}
          {eq && eq.lider && eq.lider !== lider && (
            <div className="aviso aviso-erro pequeno" role="alert"><Icone nome="alerta" />
              <span>No app, quem lidera esta equipe ainda é <b>{nome(eq.lider)}</b>: a vistoria já começou e a equipe não foi trocada, para não perder o que foi feito. Para passar a liderança a {nome(lider)}, clique em <b>Salvar equipe</b>.</span>
            </div>
          )}
          <p className="suave pequeno" style={{ margin: 0 }}>
            Cada um faz os ambientes que pegar no app e envia a sua parte; o sistema junta tudo numa vistoria só. Medidores, chaves e dados gerais ficam com o líder.
          </p>
          {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
          {(mudou || (eq && lista.length === 0) || (eq && eq.lider !== lider)) && (
            <div className="linha">
              <button type="button" className="btn btn-primario" disabled={salvando} onClick={() => salvar(lista)}>{salvando ? 'Salvando…' : lista.length ? 'Salvar equipe' : 'Desfazer equipe'}</button>
              {mudou && <button type="button" className="btn" onClick={() => setAjudantes(null)}>Cancelar</button>}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Revisão: equipe, divisão, relatório da junção e "Juntar agora". Sem equipe, não aparece. */
export function EquipeDaVistoria({ vistoriaId, aoJuntar }: { vistoriaId: string; aoJuntar?: () => void }) {
  const aviso = useAviso();
  // Sem equipe (null) ou função ainda não publicada: o cartão não aparece. Outro erro aparece (com "Tentar de novo")
  // em vez de o cartão sumir calado.
  const c = useCarregar(() => (DEMO ? Promise.resolve(null) : rpc<EstadoEquipe | null>('rv_equipe_painel', { p_vistoria: vistoriaId }).catch((err) => {
    if (semFuncao(err)) return null;
    throw err;
  })), [vistoriaId]);
  const [juntando, setJuntando] = useState(false);
  const e = c.dados;
  if (c.erro && !e) return <section className="card pilha"><h2 className="linha" style={{ gap: 8 }}><Icone nome="pessoas" />Vistoria em equipe</h2><Erro erro={c.erro} tentar={c.recarregar} /></section>;
  if (!e) return null;

  async function juntar() {
    setJuntando(true);
    try {
      const r = await rpc<RelatorioEq>('rv_juntar_vistoria', { p_vistoria: vistoriaId });
      aviso(r.ok ? `Vistoria juntada: ${r.ambientes} ambientes, ${r.fotos} fotos${r.conflitos.length ? `, ${r.conflitos.length} divergência(s)` : ''}.` : r.mensagem ?? 'Nada para juntar ainda.');
      c.recarregar();
      aoJuntar?.();
    } catch (err) {
      aviso(mensagemErro(err), true);
    } finally {
      setJuntando(false);
    }
  }

  const rel = e.relatorio;
  const parte = (email: string) => e.partes.find((p) => p.membro === email);
  const amb = [...e.estrutura].sort((a, b) => a.ordem - b.ordem);
  return (
    <section className="card pilha" aria-labelledby="titulo-equipe-rev">
      <div className="linha-entre" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 id="titulo-equipe-rev" className="linha" style={{ gap: 8 }}><Icone nome="pessoas" />Vistoria em equipe · {e.membros.length} vistoriadores</h2>
        <button type="button" className="btn" onClick={juntar} disabled={juntando}><Icone nome="refazer" />{juntando ? 'Juntando…' : 'Juntar agora'}</button>
      </div>
      <div className="linha" style={{ gap: 14, flexWrap: 'wrap' }}>
        {e.membros.map((m, i) => {
          const p = parte(m.email);
          return (
            <span key={m.email} className="linha" style={{ gap: 6 }}>
              <Avatar m={m} i={i} />
              <span>
                <b>{m.nome}</b>{m.email === e.lider && <span className="suave pequeno"> · líder</span>}
                <br />
                <span className="suave pequeno">{p ? `${p.concluida ? 'parte concluída' : 'enviando'} · ${dataHoraBr(p.atualizado_em)}` : 'nada enviado ainda'}</span>
              </span>
            </span>
          );
        })}
      </div>

      {amb.length > 0 && (
        <div className="card-tabela">
          <table className="tabela">
            <thead><tr><th>Ambiente</th><th>Com</th><th>Situação</th><th>Itens prontos</th><th>Fotos</th></tr></thead>
            <tbody>
              {amb.map((a) => {
                const d = e.divisao.find((x) => x.chave === a.chave);
                const resp = d?.responsavel ?? null;
                const pr = resp ? parte(resp)?.ambientes?.[a.chave] : undefined;
                return (
                  <tr key={a.chave}>
                    <td>{a.nome}{a.complemento ? ` – ${a.complemento}` : ''}</td>
                    <td>{resp ? <span className="linha" style={{ gap: 6 }}><Avatar m={{ email: resp, nome: nomeDe(e, resp) }} i={indiceDe(e, resp)} tam={22} />{nomeDe(e, resp)}</span> : <span className="suave">livre</span>}</td>
                    <td>{d?.situacao === 'concluido' ? <span className="selo selo-verde">concluído</span> : d?.situacao === 'em_andamento' ? <span className="selo selo-azul">em andamento</span> : <span className="selo">livre</span>}</td>
                    <td>{pr ? `${pr.prontos}/${pr.itens}` : '—'}</td>
                    <td>{pr ? pr.fotos : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rel ? (
        <div className="pilha" style={{ gap: 8 }}>
          <div className={`aviso ${rel.conflitos.length ? '' : 'aviso-ok'}`}>
            <Icone nome={rel.conflitos.length ? 'alerta' : 'ok'} />
            <span>
              Juntada em {dataHoraBr(rel.juntada_em)}: {rel.ambientes} ambientes, {rel.itens} itens, {rel.fotos} fotos.
              {rel.faltam?.length ? ` Ainda sem parte: ${rel.faltam.map((m) => nomeDe(e, m)).join(', ')}.` : ''}
              {rel.conflitos.length ? ` ${rel.conflitos.length} divergência(s): usada a versão do responsável; a outra está abaixo (nada foi apagado).` : ''}
            </span>
          </div>
          {rel.avisos.map((t, i) => <div key={i} className="aviso aviso-info pequeno"><Icone nome="info" />{t}</div>)}
          {rel.conflitos.map((cf, i) => (
            <details key={i} className="card" style={{ padding: 12 }}>
              <summary><b>{cf.ambiente}</b>: também feito por {nomeDe(e, cf.membro)} (usado: {nomeDe(e, cf.usado)}) · {cf.itens.length} itens · {cf.fotos} fotos</summary>
              <ul className="pequeno" style={{ margin: '8px 0 0' }}>
                {cf.itens.map((it) => <li key={it.id}><b>{it.nome}:</b> {it.descricao || it.situacao}</li>)}
              </ul>
            </details>
          ))}
        </div>
      ) : (
        <p className="suave pequeno" style={{ margin: 0 }}>Ainda não juntada: junta sozinha quando o líder concluir (ou todos concluírem as partes).</p>
      )}
    </section>
  );
}
