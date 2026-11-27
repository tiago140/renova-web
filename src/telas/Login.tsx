import { useState, type FormEvent } from 'react';
import { dados, iniciarDados } from '../dados';
import { Icone } from '../ui/Icone';
import { PORTAL } from '../config';
import { mensagemErro } from '../util';

/** Mesma caixa de entrada do portal Gestão Renova (logo + "Painel de Gestão" + título). */
export function Marca({ sub }: { sub: string }) {
  return (
    <div className="gate-marca">
      <div className="gb"><img src={PORTAL.logoClaro} alt="" /><b>Painel de Gestão</b></div>
      <h1>{sub}</h1>
    </div>
  );
}

export function Login({ aoEntrar }: { aoEntrar: () => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setAviso('');
    setEnviando(true);
    try {
      await dados.entrar(email, senha);
      aoEntrar();
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setEnviando(false);
    }
  }

  async function esqueci() {
    setErro('');
    if (!email.includes('@')) return setErro('Escreva o seu e-mail acima e toque de novo em "Esqueci a senha".');
    try {
      await dados.recuperarSenha(email);
      setAviso('Enviamos um link para o seu e-mail. Abra e escolha uma senha nova.');
    } catch (x) {
      setErro(mensagemErro(x));
    }
  }

  return (
    <div className="tela-login">
      <form className="card pilha" onSubmit={entrar}>
        <Marca sub="Entrar" />
        <label className="campo">
          <span>E-mail</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com.br" />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        {aviso && <div className="aviso aviso-ok"><Icone nome="ok" />{aviso}</div>}
        <button className="btn btn-primario btn-g btn-bloco go" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" className="btn btn-fantasma" onClick={esqueci}>Esqueci a senha</button>
        <p className="suave pequeno" style={{ margin: 0, textAlign: 'center' }}>Equipe Renova e imobiliárias parceiras usam o mesmo acesso.</p>
      </form>
    </div>
  );
}

export function NovaSenha() {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [pronto, setPronto] = useState(false);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (senha.length < 8) return setErro('Use pelo menos 8 caracteres.');
    try {
      await (await iniciarDados()).definirSenha(senha);
      setPronto(true);
    } catch (x) {
      setErro(mensagemErro(x));
    }
  }
  return (
    <div className="tela-login">
      <form className="card pilha" onSubmit={salvar}>
        <Marca sub="Nova senha" />
        {pronto ? (
          <>
            <div className="aviso aviso-ok"><Icone nome="ok" />Senha trocada.</div>
            <a className="btn btn-primario btn-bloco" href={import.meta.env.BASE_URL}>Ir para o painel</a>
          </>
        ) : (
          <>
            <label className="campo">
              <span>Escolha a nova senha</span>
              <input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
              <span className="ajuda">Pelo menos 8 caracteres.</span>
            </label>
            {erro && <div className="aviso aviso-erro"><Icone nome="alerta" />{erro}</div>}
            <button className="btn btn-primario btn-bloco btn-g">Salvar senha</button>
          </>
        )}
      </form>
    </div>
  );
}

export function SemAcesso({ email, aoSair }: { email: string; aoSair: () => void }) {
  return (
    <div className="tela-login">
      <div className="card pilha">
        <Marca sub="Sem acesso" />
        <p style={{ margin: 0 }}>
          O e-mail <b>{email}</b> entrou, mas ainda não tem acesso ao painel.
        </p>
        <p className="suave" style={{ margin: 0 }}>Peça à Renova para liberar o seu acesso (equipe Renova ou imobiliária parceira).</p>
        <button className="btn btn-bloco" onClick={aoSair}><Icone nome="sair" /> Sair e entrar com outro e-mail</button>
        <span className="suave pequeno">Sair encerra a sessão na Gestão Renova inteira (portal, Universidade e Comparativo).</span>
      </div>
    </div>
  );
}
