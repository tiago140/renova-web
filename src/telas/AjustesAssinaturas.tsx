// Assinaturas (Tiago 16/11/2026): a assinatura da Renova (desenhada aqui, só o master) e quem da equipe já cadastrou
// a sua no app. O vistoriador assina cada vistoria ao concluir; a Renova, na liberação do laudo. Ver
// backend/supabase/sql/assinatura_desenhada.sql.
import { useEffect, useRef, useState } from 'react';
import { DEMO } from '../config';
import { useConta } from '../conta';
import { sb } from '../dados/supabase';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { dataBr, mensagemErro } from '../util';

type Tracos = number[][][];
interface AssRenova { tem: boolean; versao?: number; criada_em?: string; tracos?: Tracos; por?: string; termo_versao: string; nome?: string; cargo?: string }
interface LinhaVist { email: string; nome: string; tem: boolean; versao: number | null; criada_em: string | null; laudos_assinados: number }

async function rpc<T>(nome: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb().rpc(nome, params);
  if (error) throw new Error(error.message);
  return data as T;
}

export const TERMO_ASSINATURA_RENOVA =
  'Autorizo o uso desta assinatura, em nome da Renova Vistorias, nos laudos de vistoria liberados pela empresa. A assinatura é aplicada automaticamente no momento da liberação de cada laudo e fica registrada com data e hora.';

/** Desenho da assinatura (traços com x e y entre 0 e 1, caixa 3:1). */
export function DesenhoAssinatura({ tracos, altura = 70 }: { tracos: Tracos; altura?: number }) {
  return (
    <svg viewBox="0 0 300 100" style={{ height: altura, width: altura * 3, maxWidth: '100%' }} role="img" aria-label="Assinatura">
      {tracos.map((t, i) => <polyline key={i} fill="none" stroke="#14233F" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" points={t.map(([x, y]) => `${(x * 300).toFixed(1)},${(y * 100).toFixed(1)}`).join(' ')} />)}
    </svg>
  );
}

/** Quadro para assinar com o mouse ou com o dedo. Devolve os traços a cada mudança. */
export function QuadroAssinatura({ aoMudar }: { aoMudar: (t: Tracos) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tracos = useRef<Tracos>([]);
  const desenhando = useRef(false);

  function redesenhar() {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineWidth = cv.width / 180;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#14233F';
    for (const t of tracos.current) {
      ctx.beginPath();
      t.forEach(([x, y], i) => (i ? ctx.lineTo(x * cv.width, y * cv.height) : ctx.moveTo(x * cv.width, y * cv.height)));
      if (t.length === 1) ctx.lineTo(t[0][0] * cv.width + 0.5, t[0][1] * cv.height);
      ctx.stroke();
    }
  }
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = 900;
    cv.height = 300;
    redesenhar();
  }, []);
  function ponto(e: React.PointerEvent<HTMLCanvasElement>): number[] {
    const r = e.currentTarget.getBoundingClientRect();
    const lim = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
    return [lim((e.clientX - r.left) / r.width), lim((e.clientY - r.top) / r.height)];
  }
  return (
    <div className="pilha" style={{ gap: 6 }}>
      <canvas ref={ref} style={{ width: '100%', maxWidth: 540, aspectRatio: '3 / 1', border: '1px dashed var(--line)', borderRadius: 8, background: '#fff', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desenhando.current = true; tracos.current.push([ponto(e)]); redesenhar(); }}
        onPointerMove={(e) => { if (!desenhando.current) return; tracos.current[tracos.current.length - 1].push(ponto(e)); redesenhar(); }}
        onPointerUp={() => { desenhando.current = false; aoMudar(tracos.current.map((t) => t.slice())); }}
        onPointerLeave={() => { if (desenhando.current) { desenhando.current = false; aoMudar(tracos.current.map((t) => t.slice())); } }} />
      <div><button type="button" className="btn btn-p" onClick={() => { tracos.current = []; redesenhar(); aoMudar([]); }}><Icone nome="fechar" tam={14} />Limpar</button></div>
    </div>
  );
}

export default function AjustesAssinaturas() {
  const conta = useConta();
  const aviso = useAviso();
  const renova = useCarregar(() => (DEMO ? Promise.resolve<AssRenova>({ tem: false, termo_versao: 'demo' }) : rpc<AssRenova>('rv_assinatura_renova')), []);
  const equipe = useCarregar(() => (DEMO ? Promise.resolve<LinhaVist[]>([]) : rpc<LinhaVist[]>('rv_assinaturas_painel')), []);
  const [refazer, setRefazer] = useState(false);
  const [tracos, setTracos] = useState<Tracos>([]);
  const [aceito, setAceito] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const pontos = tracos.reduce((n, t) => n + t.length, 0);
  // Quem assina pela Renova em todos os laudos (Tiago, 26/11/2026): nome e cargo, embaixo de "Renova Vistorias".
  const [sigNome, setSigNome] = useState('');
  const [sigCargo, setSigCargo] = useState('');
  const [salvandoSig, setSalvandoSig] = useState(false);
  useEffect(() => { if (renova.dados) { setSigNome(renova.dados.nome ?? ''); setSigCargo(renova.dados.cargo ?? ''); } }, [renova.dados]);
  const sigMudou = !!renova.dados && (sigNome.trim() !== (renova.dados.nome ?? '') || sigCargo.trim() !== (renova.dados.cargo ?? ''));
  async function salvarSignatario() {
    setSalvandoSig(true);
    try {
      await rpc('rv_assinatura_renova_signatario_salvar', { p_nome: sigNome.trim(), p_cargo: sigCargo.trim() });
      aviso(sigNome.trim() ? 'Pronto: o nome entra na assinatura da Renova em todos os laudos.' : 'Nome removido: a assinatura volta a mostrar só a empresa.');
      renova.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvandoSig(false);
    }
  }

  async function salvar() {
    if (!renova.dados) return;
    setSalvando(true);
    try {
      await rpc('rv_assinatura_renova_cadastrar', { p_tracos: tracos, p_termo: renova.dados.termo_versao });
      aviso('Assinatura da Renova salva. Entra nos laudos liberados daqui para a frente.');
      setRefazer(false); setTracos([]); setAceito(false);
      renova.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  const faltam = (equipe.dados ?? []).filter((v) => !v.tem);
  return (
    <section className="card pilha" style={{ maxWidth: 920 }}>
      <div>
        <h2>Assinaturas no laudo</h2>
        <div className="suave pequeno">O vistoriador cadastra a assinatura uma vez, no aplicativo, e assina cada vistoria ao concluir. A Renova assina na liberação do laudo. Ninguém assina por outra pessoa.</div>
      </div>

      <div className="pilha" style={{ gap: 8 }}>
        <div className="forte">Assinatura da Renova Vistorias</div>
        {renova.erro ? <Erro erro={renova.erro} tentar={renova.recarregar} /> : !renova.dados ? <Carregando /> : (
          <>
            {renova.dados.tem && renova.dados.tracos && !refazer && (
              <div className="linha" style={{ gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ borderBottom: '1px solid var(--texto)' }}><DesenhoAssinatura tracos={renova.dados.tracos} /></div>
                <div className="suave pequeno">Versão {renova.dados.versao}, de {renova.dados.criada_em ? dataBr(renova.dados.criada_em) : '—'}{renova.dados.por ? `, por ${renova.dados.por}` : ''}</div>
              </div>
            )}
            {!renova.dados.tem && !refazer && <div className="aviso aviso-info pequeno"><Icone nome="info" />Ainda não há assinatura da empresa: o laudo sai com “Assinado digitalmente” e a data, sem o desenho.</div>}
            <div className="pilha" style={{ gap: 6, marginTop: 4 }}>
              <div className="forte pequeno">Quem assina pela Renova (sai em todos os laudos)</div>
              <div className="linha" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label className="campo" style={{ flex: '1 1 220px' }}><span className="suave pequeno">Nome</span>
                  <input className="entrada" value={sigNome} maxLength={80} disabled={!conta.master || salvandoSig} onChange={(e) => setSigNome(e.target.value)} placeholder="Seu nome completo" /></label>
                <label className="campo" style={{ flex: '1 1 180px' }}><span className="suave pequeno">Cargo</span>
                  <input className="entrada" value={sigCargo} maxLength={60} disabled={!conta.master || salvandoSig} onChange={(e) => setSigCargo(e.target.value)} placeholder="Ex.: Diretor" /></label>
                {conta.master && <button className="btn btn-primario" disabled={!sigMudou || salvandoSig} onClick={salvarSignatario}>{salvandoSig ? 'Salvando…' : 'Salvar nome'}</button>}
              </div>
              <div className="suave pequeno">No laudo: <b>{sigNome.trim() || "Renova Vistorias"}</b> · {sigNome.trim() ? `${sigCargo.trim() || "Responsável"} · Renova Vistorias` : "Empresa responsável pelo laudo"} · Assinado digitalmente em …</div>
            </div>
            {conta.master ? (
              refazer ? (
                <div className="pilha" style={{ gap: 8 }}>
                  <QuadroAssinatura aoMudar={setTracos} />
                  <label className="check"><input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} /><span className="pequeno">{TERMO_ASSINATURA_RENOVA}</span></label>
                  <div className="linha" style={{ gap: 8 }}>
                    <button className="btn btn-primario" disabled={salvando || !aceito || pontos < 12} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar assinatura'}</button>
                    <button className="btn" disabled={salvando} onClick={() => { setRefazer(false); setTracos([]); setAceito(false); }}>Cancelar</button>
                  </div>
                </div>
              ) : <div><button className="btn btn-p" onClick={() => setRefazer(true)}><Icone nome="lapis" tam={14} />{renova.dados.tem ? 'Refazer a assinatura' : 'Desenhar a assinatura'}</button></div>
            ) : <div className="suave pequeno">Só o administrador master cadastra ou refaz a assinatura da empresa.</div>}
          </>
        )}
      </div>

      <div className="pilha" style={{ gap: 8 }}>
        <div className="linha-entre">
          <div className="forte">Vistoriadores</div>
          {equipe.dados && <span className={`selo ${faltam.length ? 'selo-laranja' : 'selo-verde'}`}>{faltam.length ? `${faltam.length} sem assinatura` : 'Todos com assinatura'}</span>}
        </div>
        {equipe.erro ? <Erro erro={equipe.erro} tentar={equipe.recarregar} /> : !equipe.dados ? <Carregando /> : !equipe.dados.length ? <div className="suave pequeno">Nenhum vistoriador ativo.</div> : (
          <div className="card-tabela">
            <table className="tabela">
              <thead><tr><th>Vistoriador</th><th>Assinatura</th><th>Vistorias assinadas</th></tr></thead>
              <tbody>
                {equipe.dados.map((v) => (
                  <tr key={v.email}>
                    <td className="forte">{v.nome}</td>
                    <td>{v.tem ? <span className="selo selo-verde">Cadastrada em {v.criada_em ? dataBr(v.criada_em) : '—'}{v.versao && v.versao > 1 ? ` · versão ${v.versao}` : ''}</span> : <span className="selo selo-laranja">Pendente</span>}</td>
                    <td>{v.laudos_assinados}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="suave pequeno">Quem está pendente cadastra pelo aplicativo (versão nova): o app pede a assinatura antes de concluir a primeira vistoria.</div>
      </div>
    </section>
  );
}
