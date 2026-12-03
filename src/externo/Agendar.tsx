// Agendamento externo (Tiago, 02/12/2026): página pública /agendar, sem login. Corretores, locadores e locatários
// avulsos pedem a vistoria com o CPF/CNPJ; o pedido entra PENDENTE e a equipe Renova confirma no painel
// (Pedidos externos). Servidor: função "agendar-externo" → rv_pedido_externo_criar / rv_pedido_externo_consultar.
// Privacidade: a consulta pelo documento nunca devolve dados de cadastro; só diz se o documento já é conhecido e,
// com o código do pedido, a situação dele.
import { useState, type FormEvent, type ReactNode } from 'react';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';
import type { Parte } from '../dados/tipos';
import { EditorPartes, erroPartes, partesParaSalvar } from '../ui/Partes';
import { formatarDocumento, soDigitos } from '../util';

const URL_FUNCAO = `${SUPABASE_URL}/functions/v1/agendar-externo`;

async function chamar<T>(corpo: Record<string, unknown>): Promise<T> {
  let r: Response;
  try {
    r = await fetch(URL_FUNCAO, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, body: JSON.stringify(corpo) });
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || 'Não foi possível concluir. Tente de novo em instantes.');
  return j as T;
}

interface Alteracao { assunto: string; texto: string; criado_em: string; visto: boolean; resposta: string | null }
interface Situacao {
  codigo: string; status: 'pendente' | 'confirmado' | 'recusado' | 'cancelado'; tipo: string; dia_desejado: string; imovel?: string; motivo?: string | null;
  agendado?: { dia: string; inicio: string } | null; liberada?: boolean; documento?: string | null;
  boleto?: { valor: number; vencimento: string | null; status: string; link: string | null } | null; alteracoes?: Alteracao[];
}
const ASSUNTOS: [string, string][] = [['data', 'Data ou horário'], ['endereco', 'Endereço ou dados do imóvel'], ['partes', 'Nomes das partes'], ['chaves', 'Chaves ou acesso'],
  ['documento', 'Correção no documento da vistoria'], ['cobranca', 'Boleto ou cobrança'], ['cancelar', 'Cancelar o pedido'], ['outro', 'Outro assunto']];
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Exemplo (/agendar?exemplo=1): mostra como o cliente recebe a vistoria e o boleto, com dados fictícios e sem falar com o servidor.
const exemplo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('exemplo') === '1';
const EXEMPLO: Situacao = {
  codigo: 'PE-EXEMPLO', status: 'confirmado', tipo: 'ENTRADA', dia_desejado: '2026-12-08', imovel: 'Rua das Acácias, 120 - Apto 34', agendado: { dia: '2026-12-08', inicio: '2026-12-08T09:00:00' },
  liberada: true, documento: '#exemplo', boleto: { valor: 280, vencimento: '2026-12-14', status: 'cobrada', link: '#exemplo' },
  alteracoes: [{ assunto: 'partes', texto: 'O nome do locatário saiu sem o sobrenome: o correto é João Pereira da Silva.', criado_em: '2026-12-09T10:12:00', visto: true, resposta: 'Corrigido. O documento já está atualizado no mesmo link.' }],
};
const ROT_STATUS: Record<Situacao['status'], string> = { pendente: 'Aguardando a confirmação da Renova', confirmado: 'Confirmado', recusado: 'Não confirmado', cancelado: 'Cancelado' };
const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const amanha = () => { const d = new Date(Date.now() + 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>{titulo}</h2>
      {children}
    </section>
  );
}
const grade = { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' } as const;

export default function Agendar() {
  const [doc, setDoc] = useState('');
  const [etapa, setEtapa] = useState<'doc' | 'form' | 'feito' | 'acompanhar'>(exemplo ? 'acompanhar' : 'doc');
  const [conhecido, setConhecido] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [situacao, setSituacao] = useState<Situacao | null>(exemplo ? EXEMPLO : null);
  const [aba, setAba] = useState<'situacao' | 'alterar'>('situacao');
  const [alt, setAlt] = useState({ assunto: 'data', texto: '' });
  const [altOk, setAltOk] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [f, setF] = useState({
    nome: '', email: '', telefone: '', papel: 'locador', tipo: 'ENTRADA', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: 'SP',
    tipo_imovel: 'apartamento', m2: '', mobilia: 'sem', chaves_local: '', chaves_contato: '', dia_desejado: amanha(), periodo: 'qualquer', obs: '', site: '',
  });
  const [partes, setPartes] = useState<Parte[]>([]);
  const muda = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const docOk = [11, 14].includes(soDigitos(doc).length);

  async function tentar(fn: () => Promise<void>) {
    setErro('');
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível concluir.');
    } finally {
      setOcupado(false);
    }
  }
  const comecar = (e: FormEvent) => {
    e.preventDefault();
    void tentar(async () => {
      const r = await chamar<{ conhecido: boolean }>({ acao: 'consultar', doc: soDigitos(doc) });
      setConhecido(!!r.conhecido);
      setEtapa('form');
    });
  };
  const acompanhar = (e: FormEvent) => {
    e.preventDefault();
    void tentar(async () => {
      const r = await chamar<{ pedido: Situacao | null }>({ acao: 'consultar', doc: soDigitos(doc), codigo: codigo.trim() });
      if (!r.pedido) throw new Error('Não encontrei um pedido com este código para este CPF/CNPJ.');
      setSituacao(r.pedido);
    });
  };
  const pedirAlteracao = (e: FormEvent) => {
    e.preventDefault();
    void tentar(async () => {
      if (!situacao) return;
      if (alt.texto.trim().length < 10) throw new Error('Descreva o que precisa ser alterado.');
      if (exemplo) { setSituacao({ ...situacao, alteracoes: [{ assunto: alt.assunto, texto: alt.texto.trim(), criado_em: new Date().toISOString(), visto: false, resposta: null }, ...(situacao.alteracoes ?? [])] }); }
      else {
        await chamar({ acao: 'alterar', doc: soDigitos(doc), codigo: situacao.codigo, assunto: alt.assunto, texto: alt.texto.trim(), site: f.site });
        const r = await chamar<{ pedido: Situacao | null }>({ acao: 'consultar', doc: soDigitos(doc), codigo: situacao.codigo });
        if (r.pedido) setSituacao(r.pedido);
      }
      setAlt({ assunto: alt.assunto, texto: '' });
      setAltOk(true);
    });
  };
  async function buscarCep(valor: string) {
    const cep = soDigitos(valor);
    if (cep.length !== 8) return;
    try {
      const r = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`)).json();
      if (r && !r.erro) setF((o) => ({ ...o, logradouro: o.logradouro || r.logradouro || '', bairro: o.bairro || r.bairro || '', cidade: r.localidade || o.cidade, uf: r.uf || o.uf }));
    } catch { /* CEP é só ajuda de preenchimento */ }
  }
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void tentar(async () => {
      const m2 = Number(f.m2.replace(',', '.'));
      if (!(m2 > 0)) throw new Error('Informe a área do imóvel em m².');
      const ep = erroPartes(partes);
      if (ep) throw new Error(ep);
      const r = await chamar<{ codigo: string }>({ acao: 'criar', cpf_cnpj: soDigitos(doc), ...f, m2, chaves_local: f.chaves_local || null, partes: partesParaSalvar(partes) });
      setCodigo(r.codigo);
      setEtapa('feito');
      window.scrollTo(0, 0);
    });
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--fundo, #eef0f4)', padding: '24px max(16px, env(safe-area-inset-left, 0px)) 48px' }}>
      <main style={{ maxWidth: 860, margin: '0 auto', display: 'grid', gap: 14 }}>
        <header>
          <div style={{ fontWeight: 900, letterSpacing: '.04em', color: 'var(--brand, #182F50)' }}>RENOVA VISTORIAS</div>
          <h1 style={{ margin: '4px 0 0', fontSize: 26 }}>Agendar vistoria</h1>
          <p className="suave" style={{ margin: '4px 0 0' }}>Para corretores, locadores e locatários. Você pede aqui, a Renova confirma a data por e-mail e, quando a vistoria for liberada, você recebe o documento e o boleto.</p>
        </header>

        {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}

        {etapa === 'doc' && (
          <Bloco titulo="Para começar, informe o seu CPF ou CNPJ">
            <form onSubmit={comecar} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label className="campo" style={{ flex: '1 1 240px' }}><span>CPF ou CNPJ</span>
                <input inputMode="numeric" autoComplete="off" value={doc} onChange={(e) => setDoc(formatarDocumento(e.target.value))} placeholder="000.000.000-00" />
              </label>
              <button className="btn btn-primario" disabled={!docOk || ocupado}>{ocupado ? 'Conferindo…' : 'Continuar'}</button>
            </form>
            <button type="button" className="btn" style={{ justifySelf: 'start' }} onClick={() => { setErro(''); setEtapa('acompanhar'); }}>Já pedi: acompanhar meu pedido</button>
            <p className="suave pequeno" style={{ margin: 0 }}>Usamos o documento para identificar você, emitir o boleto e avisar quando a vistoria estiver liberada.</p>
          </Bloco>
        )}

        {etapa === 'acompanhar' && (
          <Bloco titulo="Acompanhar pedido">
            <form onSubmit={acompanhar} style={{ ...grade, display: exemplo ? 'none' : 'grid' }}>
              <label className="campo"><span>CPF ou CNPJ</span><input inputMode="numeric" value={doc} onChange={(e) => setDoc(formatarDocumento(e.target.value))} /></label>
              <label className="campo"><span>Código do pedido</span><input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="PE-XXXXXX" /></label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <button className="btn btn-primario" disabled={!docOk || codigo.trim().length < 6 || ocupado}>Consultar</button>
                <button type="button" className="btn" onClick={() => { setSituacao(null); setErro(''); setEtapa('doc'); }}>Voltar</button>
              </div>
            </form>
            {situacao && (
              <div style={{ display: 'grid', gap: 12 }}>
                {exemplo && <div className="aviso"><b>Exemplo.</b>&nbsp;Dados fictícios, só para mostrar como o cliente recebe a vistoria e o boleto.</div>}
                <div role="tablist" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" role="tab" aria-selected={aba === 'situacao'} className={`btn ${aba === 'situacao' ? 'btn-marinho' : ''}`} onClick={() => setAba('situacao')}>Meu pedido</button>
                  <button type="button" role="tab" aria-selected={aba === 'alterar'} className={`btn ${aba === 'alterar' ? 'btn-marinho' : ''}`} onClick={() => { setAba('alterar'); setAltOk(false); }}>Solicitar alteração{situacao.alteracoes?.length ? ` (${situacao.alteracoes.length})` : ''}</button>
                </div>
                {aba === 'situacao' && (
                  <>
                    <div className="aviso aviso-info" style={{ display: 'grid', gap: 4 }}>
                      <b>{situacao.codigo}: {situacao.liberada ? 'Vistoria liberada' : ROT_STATUS[situacao.status]}</b>
                      <span>Vistoria de {situacao.tipo.toLowerCase()}{situacao.imovel ? ` · ${situacao.imovel}` : ''} · data pedida: {dataBr(situacao.dia_desejado)}</span>
                      {situacao.agendado && <span>Agendada para <b>{dataBr(situacao.agendado.dia)}</b>{/^\d{4}-/.test(situacao.agendado.inicio) ? ` às ${situacao.agendado.inicio.slice(11, 16)}` : ` (${situacao.agendado.inicio.toLowerCase()})`}</span>}
                      {situacao.motivo && <span>Motivo: {situacao.motivo}</span>}
                    </div>
                    <ol style={{ display: 'grid', gap: 6, margin: 0, paddingLeft: 20 }}>
                      {([['Pedido recebido', true], ['Data confirmada pela Renova', situacao.status === 'confirmado'], ['Vistoria realizada e liberada', !!situacao.liberada], ['Boleto emitido', !!situacao.boleto?.link]] as [string, boolean][]).map(([t, ok]) => (
                        <li key={t} style={{ color: ok ? 'inherit' : 'var(--suave, #5E6B7E)', fontWeight: ok ? 600 : 400 }}>{t}{ok ? ' ✓' : ' (aguardando)'}</li>
                      ))}
                    </ol>
                    <div style={grade}>
                      <section className="card" style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
                        <b>Documento da vistoria</b>
                        {situacao.documento
                          ? <><span className="suave pequeno">Texto, fotos com data e hora e a folha de assinaturas. Dá para ler no celular e baixar em PDF.</span><a className="btn btn-primario" style={{ justifySelf: 'start' }} href={situacao.documento} target="_blank" rel="noreferrer" onClick={(e) => { if (exemplo) e.preventDefault(); }}>Abrir a vistoria</a></>
                          : <span className="suave pequeno">{situacao.liberada ? 'O link do documento está sendo preparado. Consulte de novo em instantes.' : 'Fica disponível aqui assim que a vistoria for liberada. Você também recebe por e-mail.'}</span>}
                      </section>
                      <section className="card" style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
                        <b>Boleto</b>
                        {situacao.boleto?.link
                          ? <><span><b style={{ fontSize: 20 }}>{reais(+situacao.boleto.valor)}</b>{situacao.boleto.vencimento ? ` · vence em ${dataBr(situacao.boleto.vencimento)}` : ''}</span><span className="suave pequeno">Pagamento por boleto ou Pix, na página segura do banco Asaas.</span><a className="btn btn-primario" style={{ justifySelf: 'start' }} href={situacao.boleto.link} target="_blank" rel="noreferrer" onClick={(e) => { if (exemplo) e.preventDefault(); }}>Abrir o boleto</a></>
                          : <span className="suave pequeno">O boleto, com vencimento em 5 dias, aparece aqui e chega por e-mail quando a vistoria for liberada.</span>}
                      </section>
                    </div>
                  </>
                )}
                {aba === 'alterar' && (
                  <>
                    {['pendente', 'confirmado'].includes(situacao.status) ? (
                      <form onSubmit={pedirAlteracao} style={{ display: 'grid', gap: 12 }}>
                        <label className="campo" style={{ maxWidth: 360 }}><span>O que precisa mudar *</span>
                          <select value={alt.assunto} onChange={(e) => setAlt({ ...alt, assunto: e.target.value })}>{ASSUNTOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
                        </label>
                        <label className="campo"><span>Descreva a alteração *</span>
                          <textarea value={alt.texto} maxLength={1500} rows={4} onChange={(e) => { setAlt({ ...alt, texto: e.target.value }); setAltOk(false); }} placeholder="Ex.: preciso mudar a data para 10/12 de manhã; o nome correto do locatário é…" />
                        </label>
                        <div><button className="btn btn-primario" disabled={ocupado || alt.texto.trim().length < 10}>{ocupado ? 'Enviando…' : 'Enviar solicitação'}</button></div>
                        {altOk && <div className="aviso aviso-info" role="status">Solicitação enviada. A equipe da Renova recebe na hora e responde por e-mail.</div>}
                      </form>
                    ) : <div className="aviso">Este pedido não aceita mais alterações. Faça um novo pedido ou fale com a Renova.</div>}
                    {!!situacao.alteracoes?.length && (
                      <div style={{ display: 'grid', gap: 8 }}>
                        <b>Suas solicitações</b>
                        {situacao.alteracoes.map((t, i) => (
                          <section key={i} className="card" style={{ display: 'grid', gap: 4 }}>
                            <span className="suave pequeno">{(ASSUNTOS.find(([v]) => v === t.assunto) ?? ['', 'Outro'])[1]} · {dataBr(t.criado_em)} · {t.visto ? 'tratada pela Renova' : 'aguardando a equipe'}</span>
                            <span>{t.texto}</span>
                            {t.resposta && <span><b>Resposta da Renova:</b> {t.resposta}</span>}
                          </section>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </Bloco>
        )}

        {etapa === 'form' && (
          <form onSubmit={enviar} style={{ display: 'grid', gap: 14 }}>
            <Bloco titulo={conhecido ? 'Seus dados (confirme)' : 'Seus dados'}>
              <div style={grade}>
                <label className="campo"><span>CPF ou CNPJ</span><input value={doc} disabled /></label>
                <label className="campo"><span>Nome completo ou razão social *</span><input required minLength={5} maxLength={120} autoComplete="name" value={f.nome} onChange={muda('nome')} /></label>
                <label className="campo"><span>E-mail *</span><input required type="email" autoComplete="email" value={f.email} onChange={muda('email')} /></label>
                <label className="campo"><span>WhatsApp com DDD *</span><input required inputMode="tel" autoComplete="tel" value={f.telefone} onChange={muda('telefone')} placeholder="(15) 99999-9999" /></label>
                <label className="campo"><span>Você é *</span>
                  <select value={f.papel} onChange={muda('papel')}><option value="corretor">Corretor(a)</option><option value="locador">Locador (proprietário)</option><option value="locatario">Locatário</option><option value="outro">Outro</option></select>
                </label>
              </div>
            </Bloco>

            <Bloco titulo="Vistoria">
              <div style={grade}>
                <label className="campo"><span>Tipo *</span>
                  <select value={f.tipo} onChange={muda('tipo')}><option value="ENTRADA">Entrada (início da locação)</option><option value="SAIDA">Saída (fim da locação)</option><option value="CONSTATACAO">Constatação</option></select>
                </label>
                <label className="campo"><span>Data desejada *</span><input required type="date" min={amanha()} value={f.dia_desejado} onChange={muda('dia_desejado')} /></label>
                <label className="campo"><span>Período *</span>
                  <select value={f.periodo} onChange={muda('periodo')}><option value="qualquer">Tanto faz</option><option value="manha">Manhã</option><option value="tarde">Tarde</option></select>
                </label>
              </div>
              <span className="suave pequeno">A data é um pedido: a Renova confirma por e-mail conforme a agenda da região.</span>
            </Bloco>

            <Bloco titulo="Imóvel">
              <div style={grade}>
                <label className="campo"><span>CEP *</span><input required inputMode="numeric" maxLength={9} value={f.cep} onChange={muda('cep')} onBlur={(e) => void buscarCep(e.target.value)} placeholder="00000-000" /></label>
                <label className="campo" style={{ gridColumn: 'span 2' }}><span>Rua / avenida *</span><input required maxLength={160} value={f.logradouro} onChange={muda('logradouro')} /></label>
                <label className="campo"><span>Número *</span><input required maxLength={20} value={f.numero} onChange={muda('numero')} /></label>
                <label className="campo"><span>Complemento</span><input maxLength={80} value={f.complemento} onChange={muda('complemento')} placeholder="Apto, bloco, casa" /></label>
                <label className="campo"><span>Bairro *</span><input required maxLength={80} value={f.bairro} onChange={muda('bairro')} /></label>
                <label className="campo"><span>Cidade *</span><input required maxLength={80} value={f.cidade} onChange={muda('cidade')} /></label>
                <label className="campo"><span>UF *</span><input required maxLength={2} value={f.uf} onChange={(e) => setF((o) => ({ ...o, uf: e.target.value.toUpperCase() }))} /></label>
                <label className="campo"><span>Tipo do imóvel *</span>
                  <select value={f.tipo_imovel} onChange={muda('tipo_imovel')}><option value="apartamento">Apartamento</option><option value="casa">Casa</option><option value="sobrado">Sobrado</option><option value="comercial">Comercial</option><option value="terreno">Terreno</option><option value="outro">Outro</option></select>
                </label>
                <label className="campo"><span>Área (m²) *</span><input required inputMode="decimal" value={f.m2} onChange={(e) => setF((o) => ({ ...o, m2: e.target.value.replace(/[^\d.,]/g, '') }))} placeholder="Ex.: 75" /></label>
                <label className="campo"><span>Mobília *</span>
                  <select value={f.mobilia} onChange={muda('mobilia')}><option value="sem">Sem móveis</option><option value="semi">Semimobiliado</option><option value="mobiliado">Mobiliado</option></select>
                </label>
              </div>
            </Bloco>

            <Bloco titulo="Chaves">
              <div style={grade}>
                <label className="campo"><span>Onde estão as chaves</span>
                  <select value={f.chaves_local} onChange={muda('chaves_local')}><option value="">Não sei / combinar</option><option value="inquilino">Com o locatário</option><option value="portaria">Na portaria</option><option value="cofre">Em cofre de chaves</option><option value="condominio">No condomínio</option><option value="imobiliaria">Na imobiliária</option><option value="outro">Outro</option></select>
                </label>
                <label className="campo" style={{ gridColumn: 'span 2' }}><span>Contato para retirar as chaves ou acompanhar</span><input maxLength={120} value={f.chaves_contato} onChange={muda('chaves_contato')} placeholder="Nome e telefone" /></label>
              </div>
            </Bloco>

            <Bloco titulo="Partes do contrato (quem assina a vistoria)">
              <span className="suave pequeno">Locador, locatário, fiador… Só o nome é obrigatório. Sem nomes, a folha de assinaturas sai com as linhas em branco.</span>
              <EditorPartes valor={partes} aoMudar={setPartes} />
            </Bloco>

            <Bloco titulo="Observações">
              <label className="campo"><span>Algo que a equipe precisa saber</span><textarea maxLength={1000} value={f.obs} onChange={muda('obs')} placeholder="Ponto de referência, animais no imóvel, horário do porteiro…" /></label>
              {/* campo-isca contra robôs: invisível para pessoas */}
              <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.site} onChange={muda('site')} style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 }} />
            </Bloco>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn" onClick={() => { setErro(''); setEtapa('doc'); }} disabled={ocupado}>Voltar</button>
              <button className="btn btn-primario" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar pedido'}</button>
            </div>
            <p className="suave pequeno" style={{ margin: 0 }}>O valor da vistoria é informado pela Renova. O boleto, com vencimento em 5 dias, chega por e-mail quando a vistoria for liberada.</p>
          </form>
        )}

        {etapa === 'feito' && (
          <Bloco titulo="Pedido enviado">
            <p style={{ margin: 0 }}>Anote o código do seu pedido: <b style={{ fontSize: 20, letterSpacing: '.06em' }}>{codigo}</b></p>
            <p style={{ margin: 0 }}>A Renova vai conferir a agenda e confirmar a data por e-mail. Com o código e o seu CPF/CNPJ você acompanha o pedido nesta mesma página.</p>
            <div><button className="btn" onClick={() => { setSituacao(null); setEtapa('acompanhar'); }}>Acompanhar meu pedido</button></div>
          </Bloco>
        )}
      </main>
    </div>
  );
}
