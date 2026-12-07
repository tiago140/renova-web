// Apagar vistoria de teste (Tiago, 26/11/2026). Só tiago@renovavistoria.com.br vê e usa (o banco confere de novo,
// rv_apagar_vistoria_teste). Primeiro simula e mostra o que vai sumir e os alertas; para apagar, digita o código.
// Tudo vai antes para a área de backup do banco; PDF do laudo e assinaturas ficam guardados (evidência).
import { useState } from 'react';
import { useConta } from '../conta';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

export const EMAIL_DONO = 'tiago@renovavistoria.com.br';
export function useSouDono(): boolean {
  const conta = useConta();
  return conta.gestor && conta.perfil.email.trim().toLowerCase() === EMAIL_DONO;
}

interface Simulacao {
  codigo: string; endereco: string | null; tipo: string | null; situacao: string | null; total: number;
  contagens: Record<string, number>; alertas: string[]; mantidos: { laudos_pdf: number; assinaturas: number; links: number }; agenda: boolean;
}

const NOMES: Record<string, string> = {
  app_vistorias: 'Vistoria', app_fotos: 'Fotos', app_vistorias_partes: 'Partes (equipe)', rv_revisoes: 'Revisão',
  portal_agenda: 'Agendamento', portal_checkins: 'Check-ins', rv_agenda_atribuicoes: 'Atribuições', rv_agenda_eventos: 'Eventos da agenda',
  rv_posicoes: 'Posições (GPS)', rv_contestacoes: 'Contestações', rv_apontamentos: 'Itens contestados', rv_contestacao_identidade: 'Dados de quem contestou',
  rv_contestacao_laudos: 'Laudos de contestação', rv_ia_achados: 'Apontamentos da IA', rv_ia_execucoes: 'Rodadas da IA', rv_correcoes: 'Correções',
  rv_avisos_fila: 'Avisos', rv_laudos_pdf_reservas: 'PDFs reservados', rv_equipe_vistoria: 'Equipe', rv_nps: 'Avaliações (NPS)',
};

async function rodar(id: string, confirmar: string | null, simular: boolean): Promise<Simulacao> {
  if (DEMO) return { codigo: 'REVIST-2026-00000', endereco: 'Rua de Teste, 1', tipo: 'entrada', situacao: 'em_revisao', total: 42, contagens: { app_vistorias: 1, app_fotos: 40, rv_revisoes: 1 }, alertas: [], mantidos: { laudos_pdf: 0, assinaturas: 0, links: 0 }, agenda: true };
  const r = await sb().rpc('rv_apagar_vistoria_teste', { p_vistoria: id, p_confirmar: confirmar, p_simular: simular });
  if (r.error) throw new Error(r.error.message);
  return r.data as Simulacao;
}

export function ModalApagarVistoria({ vistoriaId, aoFechar, aoApagar }: { vistoriaId: string; aoFechar: () => void; aoApagar: () => void }) {
  const aviso = useAviso();
  const sim = useCarregar(() => rodar(vistoriaId, null, true), [vistoriaId]);
  const [cod, setCod] = useState('');
  const [apagando, setApagando] = useState(false);
  const s = sim.dados;
  const confere = !!s && cod.trim().toUpperCase() === s.codigo.toUpperCase();

  async function apagar() {
    if (!s || !confere || apagando) return;
    setApagando(true);
    try {
      const r = await rodar(vistoriaId, cod.trim(), false);
      aviso(`Vistoria ${r.codigo} apagada (${r.total} registros). A cópia de segurança ficou guardada.`);
      aoApagar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      setApagando(false);
    }
  }

  const linhas = s ? Object.entries(s.contagens).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]) : [];
  return (
    <Modal titulo="Apagar vistoria de teste" largura={560} aoFechar={aoFechar} fixo={apagando}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar} disabled={apagando}>Cancelar</button>
          <button className="btn btn-perigo" disabled={!confere || apagando} onClick={apagar}><Icone nome="lixo" />{apagando ? 'Apagando…' : 'Apagar vistoria'}</button>
        </>
      )}>
      {sim.carregando && !s && <p className="suave">Conferindo o que seria apagado…</p>}
      {!!sim.erro && <div className="aviso aviso-erro">{mensagemErro(sim.erro)}</div>}
      {s && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><b>{s.codigo}</b><br /><span className="suave">{s.endereco ?? 'Sem endereço'}</span></div>
          {s.alertas.length > 0 && (
            <div className="aviso aviso-erro"><Icone nome="alerta" /><span><b>Isto não parece teste.</b> {s.alertas.join(' ')}</span></div>
          )}
          <div>
            <b>{s.total} registros vão ser apagados</b>{s.agenda ? ', incluindo o agendamento' : ''}:
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {linhas.map(([t, n]) => <li key={t}>{NOMES[t] ?? t}: {n}</li>)}
            </ul>
          </div>
          <div className="suave pequeno">
            Antes de apagar, tudo é copiado para a área de backup do banco (dá para restaurar).
            {(s.mantidos.laudos_pdf > 0 || s.mantidos.assinaturas > 0) && ` Ficam guardados como prova: ${s.mantidos.laudos_pdf} PDF(s) do laudo e ${s.mantidos.assinaturas} assinatura(s).`}
            {s.mantidos.links > 0 && ` ${s.mantidos.links} link(s) da vistoria serão cancelados.`}
          </div>
          <label className="campo">
            <span>Para confirmar, digite o código {s.codigo}</span>
            <input className="entrada" value={cod} onChange={(e) => setCod(e.target.value)} placeholder={s.codigo} autoComplete="off" />
          </label>
        </div>
      )}
    </Modal>
  );
}

// ===== Excluir em lote (Tiago, 07/12/2026): só as PENDENTES da Correção, só o Tiago, com a senha dele =====
// Usa a mesma rv_apagar_vistoria_teste, uma por uma: simula todas, mostra o que não parece teste e só apaga depois
// de conferir a senha (login à parte, sem trocar a sessão aberta).

/** Confere a senha de quem está logado sem mexer na sessão do painel (cliente à parte, que não guarda nada). */
async function conferirSenha(email: string, senha: string): Promise<boolean> {
  if (DEMO) return senha.length > 0;
  const { createClient } = await import('@supabase/supabase-js');
  const { SUPABASE_ANON_KEY, SUPABASE_URL } = await import('../config');
  const c = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'rv-confere-senha' } });
  const r = await c.auth.signInWithPassword({ email, password: senha });
  if (r.error || !r.data.session) return false;
  await c.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return true;
}

interface LinhaLote { id: string; sim?: Simulacao; erro?: string; marcada: boolean; feito?: 'ok' | 'falhou'; msg?: string }

export function ModalApagarLote({ ids, aoFechar }: { ids: string[]; aoFechar: (mudou: boolean) => void }) {
  const aviso = useAviso();
  const conta = useConta();
  const [linhas, setLinhas] = useState<LinhaLote[]>(() => ids.map((id) => ({ id, marcada: false })));
  const [pronto, setPronto] = useState(false);
  const [senha, setSenha] = useState(''); const [erroSenha, setErroSenha] = useState('');
  const [fase, setFase] = useState<'conferir' | 'apagando' | 'fim'>('conferir');
  const [feitas, setFeitas] = useState(0);

  // simula todas ao abrir, quatro por vez; as que não parecem teste ficam desmarcadas
  useCarregar(async () => {
    const fila = [...ids]; const saida = new Map<string, LinhaLote>();
    await Promise.all(Array.from({ length: Math.min(4, fila.length) }, async () => {
      for (let id = fila.shift(); id; id = fila.shift()) {
        try { const sim = await rodar(id, null, true); saida.set(id, { id, sim, marcada: sim.alertas.length === 0 }); }
        catch (e) { saida.set(id, { id, erro: mensagemErro(e), marcada: false }); }
      }
    }));
    setLinhas(ids.map((id) => saida.get(id) ?? { id, marcada: false, erro: 'Não foi possível conferir.' }));
    setPronto(true);
    return true;
  }, [ids.join(',')]);

  const marcadas = linhas.filter((l) => l.marcada && l.sim);
  const registros = marcadas.reduce((s, l) => s + (l.sim?.total ?? 0), 0);
  const comAlerta = linhas.filter((l) => l.sim && l.sim.alertas.length > 0);

  async function apagar() {
    if (!marcadas.length || !senha || fase !== 'conferir') return;
    setErroSenha(''); setFase('apagando');
    const okSenha = await conferirSenha(conta.perfil.email.trim().toLowerCase(), senha).catch(() => false);
    setSenha('');
    if (!okSenha) { setErroSenha('Senha incorreta. Nada foi apagado.'); setFase('conferir'); return; }
    let n = 0;
    for (const l of marcadas) {
      try { await rodar(l.id, l.sim!.codigo, false); l.feito = 'ok'; }
      catch (e) { l.feito = 'falhou'; l.msg = mensagemErro(e); }
      n += 1; setFeitas(n); setLinhas((x) => [...x]);
    }
    const okN = marcadas.filter((l) => l.feito === 'ok').length;
    aviso(`${okN} de ${marcadas.length} ${marcadas.length === 1 ? 'vistoria apagada' : 'vistorias apagadas'}. A cópia de segurança ficou guardada.`, okN < marcadas.length);
    setFase('fim');
  }

  const mudou = linhas.some((l) => l.feito === 'ok');
  return (
    <Modal titulo="Excluir vistorias pendentes" largura={680} aoFechar={() => aoFechar(mudou)} fixo={fase === 'apagando'}
      rodape={fase === 'fim' ? <><span className="cresce" /><button className="btn btn-primario" onClick={() => aoFechar(mudou)}>Fechar</button></> : (
        <>
          <span className="cresce" />
          <button className="btn" onClick={() => aoFechar(mudou)} disabled={fase === 'apagando'}>Cancelar</button>
          <button className="btn btn-perigo" disabled={!pronto || !marcadas.length || !senha || fase === 'apagando'} onClick={apagar}>
            <Icone nome="lixo" />{fase === 'apagando' ? `Apagando ${feitas} de ${marcadas.length}…` : `Excluir ${marcadas.length} ${marcadas.length === 1 ? 'vistoria' : 'vistorias'}`}
          </button>
        </>
      )}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!pronto && <p className="suave">Conferindo o que seria apagado em {ids.length} {ids.length === 1 ? 'vistoria' : 'vistorias'}…</p>}
        {pronto && comAlerta.length > 0 && fase === 'conferir' && (
          <div className="aviso aviso-erro"><Icone nome="alerta" /><span><b>{comAlerta.length} {comAlerta.length === 1 ? 'não parece' : 'não parecem'} teste</b> e {comAlerta.length === 1 ? 'ficou desmarcada' : 'ficaram desmarcadas'}. Marque só se tiver certeza.</span></div>
        )}
        {pronto && (
          <div style={{ maxHeight: 300, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 10 }}>
            {linhas.map((l) => (
              <label key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 12px', borderBottom: '1px solid var(--line)', opacity: l.erro ? 0.6 : 1 }}>
                <input type="checkbox" checked={l.marcada} disabled={!l.sim || fase !== 'conferir'} onChange={(e) => setLinhas((x) => x.map((y) => (y.id === l.id ? { ...y, marcada: e.target.checked } : y)))} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{l.sim?.codigo ?? l.id.slice(0, 8)}</b> <span className="suave">{l.sim?.endereco ?? ''}</span>
                  {l.sim && <span className="suave pequeno"> · {l.sim.total} registros</span>}
                  {l.sim && l.sim.alertas.length > 0 && <div className="pequeno" style={{ color: 'var(--ruim, #b3261e)' }}>{l.sim.alertas.join(' ')}</div>}
                  {l.erro && <div className="pequeno" style={{ color: 'var(--ruim, #b3261e)' }}>{l.erro}</div>}
                  {l.feito === 'falhou' && <div className="pequeno" style={{ color: 'var(--ruim, #b3261e)' }}>Não apagou: {l.msg}</div>}
                </span>
                {l.feito === 'ok' && <span className="selo selo-verde">apagada</span>}
              </label>
            ))}
          </div>
        )}
        {pronto && fase !== 'fim' && (
          <>
            <div><b>{marcadas.length} {marcadas.length === 1 ? 'vistoria marcada' : 'vistorias marcadas'}</b> · {registros} registros vão ser apagados, com os agendamentos que forem só delas.</div>
            <div className="suave pequeno">Antes de apagar, tudo é copiado para a área de backup do banco (dá para restaurar). PDFs de vistoria já gerados e assinaturas ficam guardados como prova.</div>
            <label className="campo">
              <span>Sua senha, para confirmar</span>
              <input className="entrada" type="password" value={senha} onChange={(e) => { setSenha(e.target.value); setErroSenha(''); }} autoComplete="current-password" disabled={fase === 'apagando'}
                onKeyDown={(e) => { if (e.key === 'Enter') apagar(); }} />
              {erroSenha && <span style={{ color: 'var(--ruim, #b3261e)' }}>{erroSenha}</span>}
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}
