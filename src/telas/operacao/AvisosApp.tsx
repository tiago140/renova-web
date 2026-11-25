// Avisos para os vistoriadores (Tiago, 25/11/2026): a equipe escreve aqui e o aviso chega como pop-up no app e
// notificação no celular ("Não esqueça a foto das chaves"). Para todos ou para alguns; a lista mostra quem recebeu e
// quem tocou em "Entendi". Banco: backend/supabase/sql/avisos_app.sql (rv_aviso_app_enviar, rv_avisos_app_lista,
// rv_aviso_app_cancelar; o app usa rv_app_avisos e rv_app_aviso_visto).
import { useState } from 'react';
import { DEMO } from '../../config';
import { dados } from '../../dados';
import { sb } from '../../dados/supabase';
import { Icone } from '../../ui/Icone';
import { Carregando, Modal, useAviso, useCarregar } from '../../ui/comum';
import { mensagemErro } from '../../util';

interface QuemViu { email: string; nome: string | null; recebido_em: string; visto_em: string | null }
interface AvisoApp {
  id: string; titulo: string; texto: string; para: string[]; criado_por: string; criado_em: string; expira_em: string;
  cancelado_em: string | null; ativo: boolean; recebidos: number; vistos: number; quem: QuemViu[];
}

const PRONTAS = [
  'Não esqueça de fotografar as chaves e informar com quem ficaram.',
  'Fotografe os medidores (água, luz e gás) com a leitura visível.',
  'Tire foto de todos os cômodos, inclusive teto e piso.',
  'Confira se todas as fotos subiram antes de sair do imóvel.',
];
const VALIDADES: [number, string][] = [[4, 'Só agora (4 horas)'], [24, '24 horas'], [72, '3 dias']];

// ---------- dados (demonstração: lista em memória) ----------
const demo: AvisoApp[] = [{
  id: 'demo-1', titulo: 'Aviso da Renova', texto: PRONTAS[0]!, para: [], criado_por: 'tiago@exemplo.com',
  criado_em: new Date(Date.now() - 42 * 60_000).toISOString(), expira_em: new Date(Date.now() + 23 * 3600_000).toISOString(),
  cancelado_em: null, ativo: true, recebidos: 3, vistos: 2,
  quem: [
    { email: 'fernando@exemplo.com', nome: 'Fernando Lima', recebido_em: new Date(Date.now() - 41 * 60_000).toISOString(), visto_em: new Date(Date.now() - 40 * 60_000).toISOString() },
    { email: 'carla@exemplo.com', nome: 'Carla Mendes', recebido_em: new Date(Date.now() - 39 * 60_000).toISOString(), visto_em: new Date(Date.now() - 30 * 60_000).toISOString() },
    { email: 'joao@exemplo.com', nome: 'João Prado', recebido_em: new Date(Date.now() - 12 * 60_000).toISOString(), visto_em: null },
  ],
}];

async function listar(): Promise<AvisoApp[]> {
  if (DEMO) return [...demo];
  const r = await sb().rpc('rv_avisos_app_lista', { p_limite: 30 });
  if (r.error) throw r.error;
  return (r.data ?? []) as AvisoApp[];
}
async function enviar(titulo: string, texto: string, para: string[], horas: number): Promise<void> {
  if (DEMO) {
    demo.unshift({ id: `demo-${Date.now()}`, titulo: titulo.trim() || 'Aviso da Renova', texto: texto.trim(), para, criado_por: 'voce@exemplo.com',
      criado_em: new Date().toISOString(), expira_em: new Date(Date.now() + horas * 3600_000).toISOString(), cancelado_em: null, ativo: true, recebidos: 0, vistos: 0, quem: [] });
    return;
  }
  const r = await sb().rpc('rv_aviso_app_enviar', { p_titulo: titulo, p_texto: texto, p_para: para, p_horas: horas });
  if (r.error) throw r.error;
}
async function cancelar(id: string): Promise<void> {
  if (DEMO) {
    const a = demo.find((x) => x.id === id);
    if (a) Object.assign(a, { cancelado_em: new Date().toISOString(), ativo: false });
    return;
  }
  const r = await sb().rpc('rv_aviso_app_cancelar', { p_id: id });
  if (r.error) throw r.error;
}

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Botão do topo da Operação: abre a janela de enviar aviso e ver os enviados. */
export function BotaoAvisosApp() {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn btn-p btn-primario" onClick={() => setAberto(true)} title="Mandar um aviso que aparece como pop-up no app dos vistoriadores">
        <Icone nome="sino" tam={16} /> Enviar aviso
      </button>
      {aberto && <JanelaAvisos aoFechar={() => setAberto(false)} />}
    </>
  );
}

function JanelaAvisos({ aoFechar }: { aoFechar: () => void }) {
  const aviso = useAviso();
  const membros = useCarregar(() => dados.membros(), []);
  const lista = useCarregar(listar, []);
  const [titulo, setTitulo] = useState('Aviso da Renova');
  const [texto, setTexto] = useState('');
  const [todos, setTodos] = useState(true);
  const [para, setPara] = useState<string[]>([]);
  const [horas, setHoras] = useState(24);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);

  async function mandar() {
    setErro('');
    if (!texto.trim()) return setErro('Escreva a mensagem (ou toque em uma das prontas).');
    if (!todos && !para.length) return setErro('Escolha pelo menos um vistoriador, ou marque "Todos".');
    setEnviando(true);
    try {
      await enviar(titulo, texto, todos ? [] : para, horas);
      aviso(todos ? 'Aviso enviado para todos os vistoriadores.' : `Aviso enviado para ${para.length} ${para.length === 1 ? 'vistoriador' : 'vistoriadores'}.`);
      setTexto('');
      lista.recarregar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }
  async function parar(a: AvisoApp) {
    if (!confirm('Cancelar este aviso? Quem ainda não recebeu não vai mais receber.')) return;
    try {
      await cancelar(a.id);
      lista.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  const nomeDe = (email: string) => membros.dados?.find((m) => m.email.toLowerCase() === email)?.nome ?? email;

  return (
    <Modal titulo="Aviso para os vistoriadores" aoFechar={aoFechar} largura={640} sujo={!!texto.trim()}>
      <div className="aviso aviso-info pequeno">
        <Icone nome="info" />
        <span>Chega como <b>pop-up no app</b> e <b>notificação no celular</b>. Com o app aberto aparece em até 1 minuto; com o app fechado pode levar uns 15 minutos.</span>
      </div>

      <div className="campo">
        <span>Mensagens prontas</span>
        <div className="opcoes">
          {PRONTAS.map((p) => <button key={p} type="button" className="opcao" aria-pressed={texto === p} onClick={() => setTexto(p)} style={{ textAlign: 'left' }}>{p}</button>)}
        </div>
      </div>
      <label className="campo"><span>Título</span><input value={titulo} maxLength={80} onChange={(e) => setTitulo(e.target.value)} /></label>
      <label className="campo">
        <span>Mensagem *</span>
        <textarea value={texto} maxLength={600} rows={3} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: Não esqueçam de tirar foto das chaves." />
        <span className="ajuda">{texto.length}/600</span>
      </label>

      <div className="campo">
        <span>Para quem</span>
        <div className="opcoes">
          <button type="button" className="opcao" aria-pressed={todos} onClick={() => setTodos(true)}>Todos os vistoriadores</button>
          <button type="button" className="opcao" aria-pressed={!todos} onClick={() => setTodos(false)}>Escolher{!todos && para.length ? ` (${para.length})` : ''}</button>
        </div>
        {!todos && (membros.carregando ? <Carregando /> : (
          <div className="av-lista-vist">
            {(membros.dados ?? []).map((m) => {
              const e = m.email.toLowerCase();
              return (
                <label key={e} className="check">
                  <input type="checkbox" checked={para.includes(e)} onChange={(ev) => setPara(ev.target.checked ? [...para, e] : para.filter((x) => x !== e))} />
                  <span>{m.nome}{m.regiao ? <span className="suave pequeno"> · {m.regiao}</span> : null}</span>
                </label>
              );
            })}
          </div>
        ))}
      </div>
      <div className="campo">
        <span>Fica valendo por</span>
        <div className="opcoes">
          {VALIDADES.map(([h, r]) => <button key={h} type="button" className="opcao" aria-pressed={horas === h} onClick={() => setHoras(h)}>{r}</button>)}
        </div>
        <span className="ajuda">Quem abrir o app dentro desse prazo ainda recebe. Depois, o aviso some sozinho.</span>
      </div>

      {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
      <div className="linha">
        <button className="btn btn-primario btn-g" onClick={mandar} disabled={enviando}><Icone nome="sino" tam={16} />{enviando ? 'Enviando…' : 'Enviar aviso'}</button>
      </div>

      <h3 style={{ margin: '8px 0 0' }}>Enviados</h3>
      {lista.carregando ? <Carregando /> : lista.erro ? <div className="aviso aviso-erro pequeno"><Icone nome="alerta" />{mensagemErro(lista.erro)}</div>
        : !(lista.dados ?? []).length ? <div className="suave pequeno">Nenhum aviso enviado ainda.</div> : (
          <div className="pilha" style={{ gap: 8 }}>
            {(lista.dados ?? []).map((a) => (
              <div key={a.id} className={`av-item${a.ativo ? '' : ' av-fim'}`}>
                <div className="linha-entre" style={{ alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <b>{a.titulo}</b>
                    <div>{a.texto}</div>
                    <div className="suave pequeno">
                      {quando(a.criado_em)} · {a.para.length ? `para ${a.para.map(nomeDe).join(', ')}` : 'para todos'} ·{' '}
                      {a.cancelado_em ? 'cancelado' : a.ativo ? `vale até ${quando(a.expira_em)}` : 'encerrado'}
                    </div>
                  </div>
                  {a.ativo && <button className="btn btn-p" onClick={() => parar(a)}>Cancelar</button>}
                </div>
                <button type="button" className="av-contagem" onClick={() => setAberta(aberta === a.id ? null : a.id)} aria-expanded={aberta === a.id}>
                  <Icone nome="olho" tam={14} /> Recebido por {a.recebidos} · visto por {a.vistos}
                </button>
                {aberta === a.id && (
                  <div className="av-quem">
                    {a.quem.length ? a.quem.map((q) => (
                      <div key={q.email} className="linha-entre pequeno">
                        <span>{q.nome ?? q.email}</span>
                        <span className={q.visto_em ? '' : 'suave'}>{q.visto_em ? `Viu às ${quando(q.visto_em)}` : `Recebeu às ${quando(q.recebido_em)} · ainda não tocou em "Entendi"`}</span>
                      </div>
                    )) : <span className="suave pequeno">Ninguém abriu o app desde o envio.</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
    </Modal>
  );
}
