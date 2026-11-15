// Ficha da imobiliária: dados e acessos (usuários que entram no painel reduzido).
import { useState } from 'react';
import { URL_PAINEL } from '../config';
import { useParams } from 'react-router-dom';
import { dados } from '../dados';
import type { AcessoImob } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, copiar, useAviso, useCarregar } from '../ui/comum';
import { dataHoraBr, mensagemErro } from '../util';
import { PadraoEscrita } from '../ui/PadraoEscrita';
import PersonalizacaoLaudo from './PersonalizacaoLaudo';

/** Senha aleatória de 12 caracteres, sem letras que confundem (0/O, 1/l/I). */
export function gerarSenha() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = new Uint32Array(12);
  crypto.getRandomValues(b);
  let s = Array.from(b, (n) => letras[n % letras.length]).join('');
  if (!/\d/.test(s)) s = s.slice(0, 11) + '7';
  return s;
}

export default function ImobiliariaFicha() {
  const { id: idUrl = '' } = useParams();
  const id = decodeURIComponent(idUrl);
  const aviso = useAviso();
  const imobs = useCarregar(() => dados.imobiliarias(), []);
  const acessos = useCarregar(() => dados.acessosImob(id), [id]);
  const [novo, setNovo] = useState(false);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [senhaMostrada, setSenhaMostrada] = useState<{ email: string; senha: string; titulo: string } | null>(null);
  const imob = imobs.dados?.find((i) => i.id === id);

  async function novaSenha(a: AcessoImob) {
    if (!confirm(`Gerar uma senha nova para ${a.email}? A senha atual para de funcionar.`)) return;
    const senha = gerarSenha();
    try {
      await dados.novaSenhaImob(id, a, senha);
      setSenhaMostrada({ email: a.email, senha, titulo: 'Senha nova criada' });
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  async function remover(a: AcessoImob) {
    if (removendo || !confirm(`Remover o acesso de ${a.email} a esta imobiliária? A pessoa deixa de ver esta imobiliária no painel.`)) return;
    setRemovendo(a.user_id);
    try {
      await dados.removerAcessoImob(id, a.user_id);
      aviso('Acesso removido.');
      acessos.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      acessos.recarregar(); // "Acesso não encontrado": a lista mostra como ficou
    } finally {
      setRemovendo(null);
    }
  }

  if (imobs.erro && !imobs.dados) return <Erro erro={imobs.erro} tentar={imobs.recarregar} />;
  if (!imobs.dados) return <Carregando />;
  if (!imob) return <Vazio texto="Imobiliária não encontrada." icone="predio" />;

  return (
    <>
      <Topo titulo={imob.nome} sub={[imob.cidade, imob.regiao].filter(Boolean).join(' · ')} voltar={{ para: '/imobiliarias', texto: 'Imobiliárias' }} />
      <section className="card pilha">
        <div className="linha-entre">
          <div>
            <h2>Acessos ao painel</h2>
            <div className="suave pequeno">Quem entra aqui vê só os imóveis, a agenda e as vistorias liberadas desta imobiliária, e pode pedir agendamentos.</div>
          </div>
          <button className="btn btn-primario" onClick={() => setNovo(true)}><Icone nome="mais_" />Novo acesso</button>
        </div>
        <FalhaAtualizar erro={acessos.erro} dados={acessos.dados} tentar={acessos.recarregar} />
        {acessos.erro && !acessos.dados ? <Erro erro={acessos.erro} tentar={acessos.recarregar} /> : !acessos.dados ? <Carregando /> : !acessos.dados.length ? (
          <Vazio texto="Esta imobiliária ainda não tem acesso ao painel." icone="chave" />
        ) : (
          <div>
            {acessos.dados.map((a) => (
              <div key={a.user_id} className="link-linha linha">
                <div className="cresce">
                  <div className="forte">{a.nome || a.email}</div>
                  <div className="suave pequeno">{a.email} · {a.ultimo_login ? `último acesso ${dataHoraBr(a.ultimo_login)}` : 'nunca entrou'}</div>
                </div>
                <button className="btn btn-p" onClick={() => novaSenha(a)}><Icone nome="chave" tam={16} />Nova senha</button>
                <button className="btn btn-p btn-perigo" onClick={() => remover(a)} disabled={removendo === a.user_id}><Icone nome="lixo" tam={16} />{removendo === a.user_id ? 'Removendo…' : 'Remover'}</button>
              </div>
            ))}
          </div>
        )}
      </section>
      <PersonalizacaoLaudo imobId={id} nomeImob={imob.nome} />
      <PadraoEscrita imobId={id} />
      {novo && (
        <NovoAcesso imobId={id} aoFechar={() => setNovo(false)} aoCriar={(email, senha) => { setNovo(false); acessos.recarregar(); setSenhaMostrada({ email, senha, titulo: 'Acesso criado' }); }} />
      )}
      {senhaMostrada && <SenhaUmaVez {...senhaMostrada} aoFechar={() => setSenhaMostrada(null)} />}
    </>
  );
}

function NovoAcesso({ imobId, aoFechar, aoCriar }: { imobId: string; aoFechar: () => void; aoCriar: (email: string, senha: string) => void }) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function criar() {
    setErro('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErro('Confira o e-mail.');
    setSalvando(true);
    const senha = gerarSenha();
    try {
      const r = await dados.criarAcessoImob(imobId, email, nome, senha);
      aoCriar(email.trim().toLowerCase(), r === 'vinculado' ? '' : senha);
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Novo acesso" aoFechar={aoFechar} sujo={!!(nome.trim() || email.trim())}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-marinho" disabled={salvando} onClick={criar}>{salvando ? 'Criando…' : 'Criar acesso'}</button></>}>
      <label className="campo"><span>Nome de quem vai usar</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus /></label>
      <label className="campo"><span>E-mail (é o login)</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="atendimento@imobiliaria.com.br" /></label>
      <div className="suave pequeno">A senha é criada automaticamente e aparece uma vez só na próxima tela, para você copiar e enviar.</div>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" />{erro}</div>}
    </Modal>
  );
}

function SenhaUmaVez({ email, senha, titulo, aoFechar }: { email: string; senha: string; titulo: string; aoFechar: () => void }) {
  const aviso = useAviso();
  const texto = `Acesso ao painel Renova Vistoria\nEndereço: ${URL_PAINEL}\nE-mail: ${email}\nSenha: ${senha}`;
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} fixo={!!senha} rodape={<button className="btn btn-marinho" onClick={aoFechar}>Pronto, já copiei</button>}>
      {!senha ? (
        <div className="aviso aviso-info"><Icone nome="info" /><span>Este e-mail já tinha uma conta, que foi ligada a esta imobiliária <b>sem trocar a senha</b>. A pessoa entra com a senha que já usa (ou toque em “Nova senha”).</span></div>
      ) : (
      <>
      <div className="aviso"><Icone nome="alerta" /><span><b>Esta senha aparece só agora.</b> Copie e envie para a pessoa. Depois, só gerando uma nova.</span></div>
      <div className="pilha-p">
        <span className="suave pequeno">E-mail</span>
        <div className="forte">{email}</div>
        <span className="suave pequeno">Senha</span>
        <div className="senha-grande">{senha}</div>
      </div>
      <div className="linha">
        <button className="btn btn-primario" onClick={async () => aviso((await copiar(senha)) ? 'Senha copiada.' : 'Não foi possível copiar.')}><Icone nome="copiar" />Copiar senha</button>
        <button className="btn" onClick={async () => aviso((await copiar(texto)) ? 'Mensagem copiada.' : 'Não foi possível copiar.')}><Icone nome="copiar" />Copiar mensagem completa</button>
      </div>
      </>
      )}
    </Modal>
  );
}
