// Código no celular (MFA por aplicativo autenticador: Google Authenticator, Microsoft Authenticator…), Tiago 27/11/2026.
// - CodigoMfa: depois da senha, quem tem o código cadastrado digita os 6 números (a sessão sobe para "aal2").
// - AjustesSeguranca: cadastrar o código (QR), confirmar, exigir sempre o código para a própria conta, remover.
// Com "exigir" ligado (rv_mfa_obrigatorio), o banco só libera os poderes da equipe/master com a sessão confirmada
// pelo código: senha vazada sozinha não abre nada da equipe.
import { useEffect, useState, type FormEvent } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { mensagemErro } from '../util';
import { Marca } from './Login';

/** O login precisa do código? (tem código cadastrado e a sessão ainda é só com senha) */
export async function precisaCodigo(): Promise<boolean> {
  if (DEMO) return false;
  try {
    const { data } = await sb().auth.mfa.getAuthenticatorAssuranceLevel();
    return !!data && data.currentLevel === 'aal1' && data.nextLevel === 'aal2';
  } catch {
    return false;
  }
}

async function confirmarCodigo(codigo: string, fatorId?: string) {
  let id = fatorId;
  if (!id) {
    const f = await sb().auth.mfa.listFactors();
    if (f.error) throw f.error;
    id = f.data?.totp?.find((x) => x.status === 'verified')?.id;
    if (!id) throw new Error('Nenhum código cadastrado nesta conta.');
  }
  const r = await sb().auth.mfa.challengeAndVerify({ factorId: id, code: codigo.replace(/\D/g, '') });
  if (r.error) throw new Error(/invalid|expired/i.test(r.error.message) ? 'Código errado ou vencido. Confira no aplicativo e digite de novo.' : r.error.message);
}

export function CodigoMfa({ aoOk, aoSair }: { aoOk: () => void; aoSair: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await confirmarCodigo(codigo);
      aoOk();
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <div className="tela-login">
      <form className="card pilha" onSubmit={enviar}>
        <Marca sub="Código do celular" />
        <p style={{ margin: 0 }}>Abra o aplicativo autenticador no seu celular e digite o código de 6 números da Renova.</p>
        <label className="campo">
          <span>Código</span>
          <input inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={8} required value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/[^\d]/g, ''))} placeholder="000000" style={{ letterSpacing: '.3em', fontSize: 20 }} />
        </label>
        {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        <button className="btn btn-primario btn-g btn-bloco go" disabled={enviando || codigo.length < 6}>{enviando ? 'Conferindo…' : 'Entrar'}</button>
        <button type="button" className="btn btn-fantasma" onClick={aoSair}>Sair</button>
      </form>
    </div>
  );
}

interface Situacao { exigido: boolean; aal: string; fatores: number }

export default function AjustesSeguranca() {
  const aviso = useAviso();
  const sit = useCarregar(async () => {
    if (DEMO) return { exigido: false, aal: 'aal1', fatores: 0 } as Situacao;
    const r = await sb().rpc('rv_mfa_situacao');
    if (r.error) throw r.error;
    return r.data as Situacao;
  }, []);
  const [novo, setNovo] = useState<{ id: string; qr: string; segredo: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => () => {
    // cadastro começado e não confirmado: tira o rascunho (senão fica um fator pendente)
    if (novo) sb().auth.mfa.unenroll({ factorId: novo.id }).catch(() => {});
  }, [novo]);

  async function comecar() {
    setErro('');
    setOcupado(true);
    try {
      // rascunhos antigos (não confirmados) saem antes
      const l = await sb().auth.mfa.listFactors();
      for (const f of l.data?.all ?? []) if (f.status !== 'verified') await sb().auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
      const r = await sb().auth.mfa.enroll({ factorType: 'totp', friendlyName: `Renova ${new Date().toLocaleDateString('pt-BR')}` });
      if (r.error) throw r.error;
      setNovo({ id: r.data.id, qr: r.data.totp.qr_code, segredo: r.data.totp.secret });
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  }
  async function confirmar() {
    if (!novo) return;
    setErro('');
    setOcupado(true);
    try {
      await confirmarCodigo(codigo, novo.id);
      setNovo(null);
      setCodigo('');
      aviso('Código do celular cadastrado. Agora ligue "Exigir sempre o código".');
      sit.recarregar();
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  }
  async function exigir(ligar: boolean) {
    setErro('');
    setOcupado(true);
    try {
      const r = await sb().rpc('rv_mfa_exigir', { p_ligar: ligar });
      if (r.error) throw r.error;
      aviso(ligar ? 'Pronto: a sua conta só abre com senha + código do celular.' : 'O código deixou de ser exigido na sua conta.');
      sit.recarregar();
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  }
  async function remover() {
    if (sit.dados?.exigido) return setErro('Desligue "Exigir sempre o código" antes de remover.');
    setOcupado(true);
    try {
      const l = await sb().auth.mfa.listFactors();
      for (const f of l.data?.all ?? []) await sb().auth.mfa.unenroll({ factorId: f.id });
      aviso('Código do celular removido desta conta.');
      sit.recarregar();
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  }

  const s = sit.dados;
  return (
    <section className="card pilha" style={{ maxWidth: 920 }}>
      <div>
        <h2>Segurança da sua conta</h2>
        <div className="suave pequeno">Código do celular (verificação em duas etapas): além da senha, um código de 6 números que muda a cada 30 segundos no aplicativo autenticador (Google Authenticator, Microsoft Authenticator…). Com ele ligado, quem descobrir a sua senha não entra.</div>
      </div>
      {sit.erro ? <Erro erro={sit.erro} tentar={sit.recarregar} /> : !s ? <Carregando /> : (
        <>
          <div className="linha" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className={`chip ${s.fatores ? 'chip-ok' : ''}`}>{s.fatores ? 'Código cadastrado' : 'Sem código cadastrado'}</span>
            <span className={`chip ${s.exigido ? 'chip-ok' : ''}`}>{s.exigido ? 'Código exigido para entrar' : 'Código não exigido'}</span>
            <span className="chip">{s.aal === 'aal2' ? 'Esta sessão entrou com o código' : 'Esta sessão entrou só com a senha'}</span>
          </div>
          {!s.fatores && !novo && (
            <div><button className="btn btn-primario" disabled={ocupado} onClick={comecar}><Icone nome="mais" />Cadastrar o código no celular</button></div>
          )}
          {novo && (
            <div className="pilha" style={{ gap: 8 }}>
              <div className="forte">1. No aplicativo autenticador do celular, toque em "+" e leia este QR code:</div>
              <img src={novo.qr} alt="QR code do código do celular" width={200} height={200} style={{ background: '#fff', padding: 8, borderRadius: 8 }} />
              <div className="suave pequeno">Sem câmera? Digite a chave no aplicativo: <code style={{ userSelect: 'all' }}>{novo.segredo}</code></div>
              <div className="forte">2. Digite o código de 6 números que apareceu:</div>
              <div className="linha" style={{ gap: 8 }}>
                <input className="entrada" inputMode="numeric" maxLength={8} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/[^\d]/g, ''))} placeholder="000000" style={{ width: 140, letterSpacing: '.3em' }} />
                <button className="btn btn-primario" disabled={ocupado || codigo.length < 6} onClick={confirmar}>{ocupado ? 'Conferindo…' : 'Confirmar'}</button>
                <button className="btn" disabled={ocupado} onClick={() => setNovo(null)}>Cancelar</button>
              </div>
            </div>
          )}
          {s.fatores > 0 && (
            <div className="pilha" style={{ gap: 8 }}>
              {s.aal !== 'aal2' && <div className="aviso aviso-info pequeno"><Icone nome="info" />Para ligar ou desligar a exigência, saia e entre de novo usando o código.</div>}
              <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
                {s.exigido
                  ? <button className="btn" disabled={ocupado || s.aal !== 'aal2'} onClick={() => exigir(false)}>Deixar de exigir o código</button>
                  : <button className="btn btn-primario" disabled={ocupado || s.aal !== 'aal2'} onClick={() => exigir(true)}><Icone nome="ok" />Exigir sempre o código para entrar</button>}
                {!s.exigido && <button className="btn btn-fantasma" disabled={ocupado} onClick={remover}>Remover o código</button>}
              </div>
              <div className="suave pequeno">Com a exigência ligada, o painel e o portal pedem o código a cada entrada. No aplicativo do vistoriador (celular), as funções de gestor ficam bloqueadas para esta conta.</div>
            </div>
          )}
          {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        </>
      )}
    </section>
  );
}
