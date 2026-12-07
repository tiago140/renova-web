// Páginas externas /l/:token (sem login): fotos, contestação e assinatura.
// Leves para celular: não carregam o cliente do Supabase; tudo passa pela função painel-publico.
import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { compactarFoto } from '../dados/compactar';
import { ErroPublico, publico } from '../dados/publico';
import type { DadosPublicos, ItemPublico } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { Carregando, Modal, Visualizador, type FotoVer } from '../ui/comum';
import { ROTULO_PAPEL, cpfValido, dataBr, dataHoraBr, formatarDocumento, mensagemErro, prazoRestante, rotuloTipo, soDigitos } from '../util';

type Estado = { fase: 'carregando' } | { fase: 'erro'; erro: unknown } | { fase: 'ok'; d: DadosPublicos };

// Link `fotos` = laudo web externo (BACKEND.md): mesmo documento do PDF, em pacote separado (só quem abre baixa).
const LaudoWebPublico = lazy(() => import('./LaudoWeb'));

export default function Externo() {
  const { token = '' } = useParams();
  const [e, setE] = useState<Estado>({ fase: 'carregando' });
  const carregar = useCallback(async () => {
    setE({ fase: 'carregando' });
    try {
      const d = await (await publico(token)).carregar(token);
      setE({ fase: 'ok', d });
    } catch (erro) {
      setE({ fase: 'erro', erro });
    }
  }, [token]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  if (e.fase === 'carregando') return <Carregando texto="Abrindo a vistoria…" />;
  if (e.fase === 'erro') return <Fim erro={e.erro} tentar={carregar} />;
  const d = e.d;
  const titulo = d.link.tipo === 'fotos' ? 'Fotos da vistoria' : d.link.tipo === 'contestacao' ? 'Contestação da vistoria' : 'Assinatura do laudo';
  const pagina = (
    <>
      <header className="ext-topo">
        <div className="ext-inner">
          <div className="linha-entre">
            <span className="linha" style={{ gap: 10 }}><span className="marca">RENOVA</span>{d.vistoria.codigo_rv && <span className="codigo-ext">{d.vistoria.codigo_rv}</span>}</span>
            {d.imobiliaria?.nome && <span className="pequeno" style={{ color: '#cdd3f2' }}>{d.imobiliaria.nome}</span>}
          </div>
          <h1>{titulo}</h1>
          <p><b style={{ color: '#fff' }}>{d.vistoria.endereco}</b></p>
          <p>Vistoria de {rotuloTipo(d.vistoria.tipo).toLowerCase()} · {dataBr(d.vistoria.data)}</p>{/* o vistoriador nunca aparece no cabeçalho (Tiago, 07/12/2026) */}
          <div className="ext-prazo"><Icone nome="relogio" tam={16} />{d.link.vencido ? `Prazo encerrado em ${dataHoraBr(d.link.expira_em)} · consulta do que foi enviado` : `Este link vale até ${dataHoraBr(d.link.expira_em)} (${prazoRestante(d.link.expira_em)})`}</div>
        </div>
      </header>
      <main className="ext">
        {d.link.tipo === 'fotos' && <Ambientes d={d} />}
        {d.link.tipo === 'contestacao' && <AjudaContestacao />}
        {d.link.tipo === 'contestacao' && <Contestar d={d} token={token} recarregar={carregar} />}
        {d.link.tipo === 'assinatura' && <Assinar d={d} token={token} />}
        <p className="suave mini" style={{ textAlign: 'center', marginTop: 28 }}>Renova Vistorias · suporte@renovavistoria.com.br</p>
      </main>
    </>
  );
  // Laudo web; se o gerador do laudo não responder, a lista de fotos de antes continua valendo.
  if (d.link.tipo === 'fotos') return <LaudoWebPublico token={token} alternativa={pagina} />;
  return pagina;
}

function Fim({ erro, tentar }: { erro: unknown; tentar: () => void }) {
  const st = erro instanceof ErroPublico ? erro.status : 0;
  const fechado = st === 410;
  const titulo = fechado ? 'Este link não está mais disponível' : st === 404 ? 'Link não encontrado' : st === 403 ? 'Vistoria ainda em revisão' : 'Não foi possível abrir';
  return (
    <div className="ext-fim">
      <div>
        <div className="icone-grande" style={{ background: fechado || st === 404 ? 'var(--pendente-claro)' : 'var(--aviso-claro)', color: fechado || st === 404 ? 'var(--pendente)' : 'var(--aviso)' }}>
          <Icone nome={fechado ? 'relogio' : st === 403 ? 'info' : 'alerta'} tam={34} />
        </div>
        <div className="marca" style={{ marginBottom: 6 }}>RENOVA</div>
        <h1 style={{ fontSize: '1.3rem' }}>{titulo}</h1>
        <p style={{ maxWidth: 420, margin: '10px auto 0' }}>{mensagemErro(erro)}</p>
        {fechado && <p className="suave pequeno" style={{ maxWidth: 420, margin: '10px auto 0' }}>Os links da Renova valem por até 10 dias. Peça um link novo para a imobiliária ou para a Renova.</p>}
        {!fechado && st !== 404 && <button className="btn btn-primario" style={{ marginTop: 18 }} onClick={tentar}>Tentar de novo</button>}
      </div>
    </div>
  );
}

// ---------- lista de ambientes ----------

function Ambientes({ d, extra, abertoInicial = true }: { d: DadosPublicos; extra?: (i: ItemPublico, ambiente: { id: string; nome: string }) => React.ReactNode; abertoInicial?: boolean }) {
  const [ver, setVer] = useState<{ fotos: FotoVer[]; i: number } | null>(null);
  return (
    <>
      {d.ambientes.map((a, k) => (
        <details key={a.id} className="card ext-amb" open={abertoInicial && k === 0}>
          <summary>
            <span className="num-amb">{a.numero}</span>
            <span className="cresce">{a.nome}<span className="suave mini" style={{ display: 'block', fontFamily: 'var(--corpo)', fontWeight: 400 }}>{a.itens.length} itens · {a.itens.reduce((n, i) => n + i.fotos.length, 0)} fotos</span></span>
            <Icone nome="baixo" className="seta" />
          </summary>
          {a.itens.map((i) => {
            const fotos: FotoVer[] = i.fotos.map((f, n) => ({ url: f.url, legenda: f.legenda || `${i.nome} · foto ${n + 1}`, video: f.midia === 'video' }));
            return (
              <div key={i.id} className="item" id={`i-${i.id}`}>
                <div><span className="item-num">{a.numero}.{i.numero}</span><span className="item-nome">{i.nome}</span></div>
                <p className={`item-texto${i.texto ? '' : ' vazio-texto'}`}>{i.texto || 'Sem descrição.'}</p>
                {(i.classificacao || i.reparo) && (
                  <div className="linha" style={{ gap: 8, marginTop: 6 }}>
                    {i.classificacao && <span className="selo selo-vermelho">{i.classificacao}</span>}
                    {i.reparo && <span className="pequeno forte">{i.reparo}</span>}
                  </div>
                )}
                {fotos.length > 0 && (
                  <div className="fotos">
                    {fotos.map((f, n) => (
                      <button key={n} className="foto" onClick={() => setVer({ fotos, i: n })} aria-label={`Abrir ${f.legenda}`}>
                        {/* vídeo: só o quadro com ▶ — baixa ao abrir no visualizador (egress, 30/10/2026) */}
                        {f.video ? <span className="foto-video-vazio">▶ VÍDEO</span> : <img src={f.url} alt="" loading="lazy" />}
                        <span className="marca-foto">{n + 1}</span>
                      </button>
                    ))}
                  </div>
                )}
                {extra?.(i, a)}
              </div>
            );
          })}
        </details>
      ))}
      {ver && <Visualizador fotos={ver.fotos} inicio={ver.i} aoFechar={() => setVer(null)} />}
    </>
  );
}

// ---------- contestação ----------

const MAX_FOTOS = 5;
/** Foto obrigatória em todo item contestado (Tiago 12/11/2026). */
const MIN_FOTOS = 1;
interface Rascunho {
  ambiente_id: string;
  texto: string;
  fotos: { blob: Blob; url: string }[];
}

interface Identidade { nome: string; cpf: string; email: string; cpf_mascarado?: string; parte?: string | null }

function lerIdentidade(chave: string): Identidade | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(chave) || 'null') as Identidade | null;
    return v?.cpf && v.nome && v.email ? v : null;
  } catch {
    return null;
  }
}

/** AJUDA do link de contestação (Tiago, 28/11/2026): vídeo e guia rápido de como contestar, sem sair do link.
 *  O link reconhece o aparelho: no celular toca o vídeo em pé; no computador, o vídeo deitado (paisagem), numa janela larga. */
function useTelaLarga(minimo = 900) {
  const ler = () => typeof window !== 'undefined' && window.innerWidth >= minimo && window.innerWidth > window.innerHeight;
  const [larga, setLarga] = useState(ler);
  useEffect(() => {
    const f = () => setLarga(ler());
    window.addEventListener('resize', f);
    window.addEventListener('orientationchange', f);
    return () => { window.removeEventListener('resize', f); window.removeEventListener('orientationchange', f); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return larga;
}

function AjudaContestacao() {
  const [aberto, setAberto] = useState(false);
  const larga = useTelaLarga();
  const base = `${import.meta.env.BASE_URL}ajuda/`;
  const video = larga ? 'como-contestar-computador' : 'como-contestar-celular';
  return (
    <>
      <button type="button" className="ext-ajuda" onClick={() => setAberto(true)}>
        <Icone nome="info" tam={18} /><span><b>AJUDA</b> · Clique aqui: vídeo e guia de como contestar</span>
      </button>
      {aberto && (
        <Modal titulo="Como contestar a vistoria" aoFechar={() => setAberto(false)} largura={larga ? 980 : 460}>
          <div className="pilha-p">
            <video key={video} src={`${base}${video}.mp4`} poster={`${base}${video}.jpg`} controls playsInline preload="metadata"
              style={{ width: '100%', aspectRatio: larga ? '16 / 9' : '9 / 16', maxHeight: larga ? '70vh' : '62vh', borderRadius: 10, background: '#0f1f36' }} />
            <span className="suave pequeno">Vídeo de 1 minuto, com música de fundo e o passo a passo escrito na tela.</span>
            <a className="btn btn-primario" href={`${base}guia-como-contestar.pdf`} target="_blank" rel="noreferrer"><Icone nome="baixo" tam={16} />Abrir o guia rápido (PDF)</a>
          </div>
        </Modal>
      )}
    </>
  );
}

function Contestar({ d, token, recarregar }: { d: DadosPublicos; token: string; recarregar: () => void }) {
  const chave = `rv_rasc_${token.slice(0, 16)}`;
  const chaveId = `rv_ident_${token.slice(0, 16)}`;
  const [ident, setIdent] = useState<Identidade | null>(() => lerIdentidade(chaveId));
  const guardarIdent = (i: Identidade | null) => {
    try {
      if (i) sessionStorage.setItem(chaveId, JSON.stringify(i));
      else sessionStorage.removeItem(chaveId);
    } catch {
      /* sem armazenamento */
    }
    setIdent(i);
  };
  const [rasc, setRasc] = useState<Record<string, Rascunho>>(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(chave) || '{}') as Record<string, { ambiente_id: string; texto: string }>;
      return Object.fromEntries(Object.entries(salvo).map(([k, v]) => [k, { ...v, fotos: [] }]));
    } catch {
      return {};
    }
  });
  const [abrirItem, setAbrirItem] = useState<string | null>(null);
  const [enviar, setEnviar] = useState(false);
  // Locador e locatário pelo mesmo link (Tiago, 28/11/2026): cada um com a sua contestação. 'outra' = a outra parte quer
  // contestar num laudo que já tem contestação enviada; 'consulta' = já enviei e quero acompanhar pelo CPF.
  const chaveEnv = `rv_env_${token.slice(0, 16)}`;
  const ler = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };
  const gravar = (k: string, v: string | null) => { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch { /* sem armazenamento */ } };
  const [enviei, setEnviei] = useState(() => ler(chaveEnv) === '1');
  const [modo, setModoBruto] = useState<'auto' | 'outra' | 'consulta'>(() => (ler(`${chaveEnv}_m`) === 'outra' ? 'outra' : 'auto'));
  const setModo = (m: 'auto' | 'outra' | 'consulta') => { gravar(`${chaveEnv}_m`, m === 'outra' ? 'outra' : null); setModoBruto(m); };
  const maxFotos = d.limites?.fotos_por_apontamento ?? MAX_FOTOS;
  const enviada = d.contestacao?.enviada_em;
  const nomesItens = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of d.ambientes) for (const i of a.itens) m.set(i.id, `${a.nome} › ${i.nome}`);
    return m;
  }, [d]);

  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify(Object.fromEntries(Object.entries(rasc).map(([k, v]) => [k, { ambiente_id: v.ambiente_id, texto: v.texto }]))));
    } catch {
      /* sem armazenamento */
    }
  }, [rasc, chave]);

  if (modo === 'consulta' || (modo === 'auto' && (enviei || (enviada && d.contestacao)))) {
    return <ConsultaContestacao d={d} token={token} cpfSalvo={ident?.cpf}
      aoVoltar={modo === 'consulta' && !enviada ? () => setModo('auto') : undefined}
      aoOutraParte={() => { guardarIdent(null); gravar(chaveEnv, null); setEnviei(false); setModo('outra'); }} />;
  }
  if (!ident) return <Identificacao d={d} token={token} aoIdentificar={guardarIdent} outraParte={modo === 'outra'} aoConsultar={() => setModo('consulta')} />;

  const itensContestados = Object.entries(rasc).filter(([, r]) => r.texto.trim().length > 0 || r.fotos.length > 0);
  const atualizar = (id: string, r: Rascunho | null) => setRasc((x) => {
    const n = { ...x };
    if (r) n[id] = r;
    else delete n[id];
    return n;
  });

  return (
    <>
      {/* Computador: tela cheia, com a identificação e o passo a passo fixos à esquerda e os ambientes à direita. */}
      <div className="ext-cont">
      <aside className="ext-lado">
      <div className="card linha-entre" style={{ marginTop: 16, gap: 10, flexWrap: 'wrap' }}>
        <span className="pequeno"><Icone nome="ok" tam={14} /> Contestando como <b>{ident.nome}</b> · CPF {ident.cpf_mascarado ?? formatarDocumento(ident.cpf)} · {ident.email}</span>
        <button className="btn btn-p btn-fantasma" onClick={() => guardarIdent(null)}>Corrigir meus dados</button>
      </div>
      <div className="card" style={{ marginTop: 10 }}>
        <h2 style={{ fontSize: '1.05rem' }}>Como contestar</h2>
        <ol className="passos">
          <li>Abra os ambientes e confira o texto e as fotos de cada item.</li>
          <li>No item com que não concorda, toque em <b>Contestar este item</b>, explique e junte de {MIN_FOTOS} a {maxFotos} fotos (a foto é obrigatória).</li>
          <li>No fim, toque em <b>Enviar contestação</b>. Prazo: {prazoRestante(d.link.expira_em)}.</li>
          <li>Você recebe no e-mail o comprovante e, depois, as respostas. Acompanhe também por este link, com o seu CPF.</li>
        </ol>
      </div>
      </aside>
      <div className="ext-ambs">
      <Ambientes d={d} extra={(i, a) => {
        const r = rasc[i.id];
        if (!r && abrirItem !== i.id) {
          return <button className="btn btn-p" style={{ marginTop: 10 }} onClick={() => setAbrirItem(i.id)}><Icone nome="contestacao" tam={16} />Contestar este item</button>;
        }
        return (
          <FormItem
            r={r ?? { ambiente_id: a.id, texto: '', fotos: [] }}
            max={maxFotos}
            aoMudar={(n) => atualizar(i.id, n)}
            aoRemover={() => { r?.fotos.forEach((f) => URL.revokeObjectURL(f.url)); atualizar(i.id, null); setAbrirItem(null); }}
          />
        );
      }} />
      </div>
      </div>
      <div className="ext-barra">
        <div>
          <span className="cresce pequeno">{itensContestados.length ? <><b>{itensContestados.length}</b> {itensContestados.length === 1 ? 'item contestado' : 'itens contestados'}</> : 'Nenhum item contestado ainda'}</span>
          <button className="btn btn-primario" disabled={!itensContestados.length} onClick={() => setEnviar(true)}>Enviar contestação</button>
        </div>
      </div>
      {enviar && (
        <EnviarContestacao token={token} d={d} ident={ident} itens={itensContestados} nomes={nomesItens}
          aoFechar={() => setEnviar(false)}
          aoEnviar={() => {
            try { localStorage.removeItem(chave); } catch { /* sem armazenamento */ }
            setEnviar(false);
            gravar(chaveEnv, '1');
            setEnviei(true);
            setModo('auto');
            recarregar();
          }}
        />
      )}
    </>
  );
}

function FormItem({ r, max, aoMudar, aoRemover }: { r: Rascunho; max: number; aoMudar: (r: Rascunho) => void; aoRemover: () => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [preparando, setPreparando] = useState(false);
  const [erro, setErro] = useState('');
  async function adicionar(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    setErro('');
    const vagas = max - r.fotos.length;
    const lista = Array.from(arquivos).slice(0, vagas);
    if (arquivos.length > vagas) setErro(`No máximo ${max} fotos por item.`);
    setPreparando(true);
    const novas: Rascunho['fotos'] = [];
    for (const a of lista) {
      try {
        const blob = await compactarFoto(a);
        novas.push({ blob, url: URL.createObjectURL(blob) });
      } catch (e) {
        setErro(mensagemErro(e));
      }
    }
    setPreparando(false);
    aoMudar({ ...r, fotos: [...r.fotos, ...novas] });
    if (entrada.current) entrada.current.value = '';
  }
  return (
    <div className="card contestado" style={{ marginTop: 10, boxShadow: 'none' }}>
      <label className="campo">
        <span>O que não está certo neste item?</span>
        <textarea rows={3} value={r.texto} maxLength={2000} onChange={(e) => aoMudar({ ...r, texto: e.target.value })} placeholder="Ex.: a mancha na parede já existia quando entrei no imóvel" />
      </label>
      <div className="miniaturas" style={{ marginTop: 10 }}>
        {r.fotos.map((f, k) => (
          <div key={f.url} className="m">
            <img src={f.url} alt={`Foto ${k + 1}`} />
            <button onClick={() => { URL.revokeObjectURL(f.url); aoMudar({ ...r, fotos: r.fotos.filter((_, j) => j !== k) }); }} aria-label="Tirar esta foto"><Icone nome="fechar" tam={14} /></button>
          </div>
        ))}
      </div>
      <div className="linha" style={{ marginTop: 10, gap: 8 }}>
        {r.fotos.length < max && (
          <button type="button" className="btn btn-p" disabled={preparando} onClick={() => entrada.current?.click()}>
            <Icone nome="camera" tam={16} />{preparando ? 'Preparando…' : `Juntar foto (${r.fotos.length}/${max})`}
          </button>
        )}
        {r.fotos.length < MIN_FOTOS && !preparando && <span className="pequeno" style={{ color: 'var(--pendente, #b42318)' }}>Foto obrigatória</span>}
        <button type="button" className="btn btn-fantasma btn-p btn-perigo" onClick={aoRemover}>Desistir deste item</button>
        <input ref={entrada} type="file" accept="image/*" multiple hidden onChange={(e) => adicionar(e.target.files)} />
      </div>
      {erro && <div className="aviso aviso-erro" style={{ marginTop: 8 }}><Icone nome="alerta" />{erro}</div>}
    </div>
  );
}

function EnviarContestacao({ token, d, ident, itens, nomes, aoFechar, aoEnviar }: { token: string; d: DadosPublicos; ident: Identidade; itens: [string, Rascunho][]; nomes: Map<string, string>; aoFechar: () => void; aoEnviar: () => void }) {
  const [etapa, setEtapa] = useState('');
  const [erro, setErro] = useState('');
  const [pronto, setPronto] = useState(false);
  const faltaTexto = itens.filter(([, r]) => r.texto.trim().length < 3);
  const faltaFoto = itens.filter(([, r]) => r.fotos.length < MIN_FOTOS);
  async function enviar() {
    setErro('');
    if (faltaTexto.length) return setErro('Explique o que contesta em todos os itens (pelo menos algumas palavras).');
    if (faltaFoto.length) return setErro(`Falta a foto em ${faltaFoto.length === 1 ? 'um item' : `${faltaFoto.length} itens`}: ${faltaFoto.map(([id]) => nomes.get(id)).join('; ')}. Volte e junte pelo menos uma foto em cada item contestado.`);
    try {
      const api = await publico(token);
      const total = itens.reduce((n, [, r]) => n + r.fotos.length, 0);
      let enviadas = 0;
      const aps = [];
      for (const [itemId, r] of itens) {
        const caminhos: string[] = [];
        if (r.fotos.length) {
          const prep = await api.prepararFotos(token, r.fotos.length, ident.cpf);
          for (let k = 0; k < r.fotos.length; k++) {
            setEtapa(`Enviando fotos: ${++enviadas} de ${total}`);
            await api.enviarFoto(prep.uploads[k].url_assinada_upload, r.fotos[k].blob);
            caminhos.push(prep.uploads[k].caminho);
          }
        }
        aps.push({ ambiente_id: r.ambiente_id, item_id: itemId, texto: r.texto.trim(), fotos: caminhos });
      }
      setEtapa('Registrando a contestação…');
      await api.contestar(token, ident.nome, ident.cpf, aps);
      setPronto(true);
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEtapa('');
    }
  }
  if (pronto) {
    return (
      <Modal titulo="Contestação enviada" aoFechar={aoEnviar} rodape={<button className="btn btn-primario" onClick={aoEnviar}>Ver o que enviei</button>}>
        <div className="aviso aviso-ok"><Icone nome="ok" /><span>Recebemos {itens.length} {itens.length === 1 ? 'item' : 'itens'}. A Renova vai analisar e responder. O comprovante vai para <b>{ident.email}</b>, e o andamento fica neste link (com o seu CPF).</span></div>
      </Modal>
    );
  }
  return (
    <Modal titulo="Enviar contestação" aoFechar={() => !etapa && aoFechar()}
      rodape={<><button className="btn" disabled={!!etapa} onClick={aoFechar}>Voltar</button><button className="btn btn-primario" disabled={!!etapa} onClick={enviar}>{etapa ? 'Enviando…' : 'Enviar agora'}</button></>}>
      <div className="pilha-p">
        {itens.map(([id, r]) => (
          <div key={id} className="pequeno"><b>{nomes.get(id)}</b> · {r.fotos.length < MIN_FOTOS ? <b style={{ color: 'var(--pendente, #b42318)' }}>falta a foto</b> : <>{r.fotos.length} {r.fotos.length === 1 ? 'foto' : 'fotos'}</>}<div className="suave cortar">{r.texto || 'sem explicação'}</div></div>
        ))}
      </div>
      <div className="aviso aviso-info"><Icone nome="info" /><span>Enviando como <b>{ident.nome}</b> ({ROTULO_PAPEL[d.link.papel]?.toLowerCase()}) · CPF {ident.cpf_mascarado ?? formatarDocumento(ident.cpf)}. Depois de enviada, a contestação não pode ser alterada.</span></div>
      {etapa && <div className="aviso aviso-info"><div className="giro" style={{ width: 18, height: 18, borderWidth: 2 }} /><span>{etapa}</span></div>}
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Antes de contestar: nome completo, CPF e e-mail de quem contesta (o CPF libera a consulta depois). */
function Identificacao({ d, token, aoIdentificar, outraParte, aoConsultar }: { d: DadosPublicos; token: string; aoIdentificar: (i: Identidade) => void; outraParte?: boolean; aoConsultar?: () => void }) {
  const [nome, setNome] = useState(outraParte || d.contestacao?.enviada_em ? '' : d.contestacao?.nome ?? '');
  const [parte, setParte] = useState<'' | 'locador' | 'locatario'>('');
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState('');
  const [declaro, setDeclaro] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function continuar() {
    setErro('');
    const dig = soDigitos(cpf);
    const n = nome.trim().replace(/\s+/g, ' ');
    const e = email.trim().toLowerCase();
    if (n.split(' ').length < 2) return setErro('Escreva seu nome completo (nome e sobrenome).');
    if (dig.length !== 11 || !cpfValido(dig)) return setErro('Confira o CPF: os números não batem.');
    if (!parte) return setErro('Diga se você é o locador ou o locatário.');
    if (!EMAIL_OK.test(e)) return setErro('Confira o e-mail.');
    if (!declaro) return setErro('Marque a declaração para continuar.');
    setEnviando(true);
    try {
      const r = await (await publico(token)).identificar(token, n, dig, e, parte);
      aoIdentificar({ nome: n, cpf: dig, email: e, cpf_mascarado: r.cpf_mascarado, parte: r.parte ?? parte });
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <div className="ext-ident">
    {/* Computador: a tela é larga, então o passo a passo fica ao lado do formulário (Tiago, 28/11/2026). No celular some. */}
    <aside className="ext-passos card">
      <span className="ext-passos-rot">COMO FUNCIONA</span>
      <h2>Contestar leva poucos minutos</h2>
      <ol>
        <li><b>Identifique-se</b><span>Diga se é locador ou locatário e informe nome, CPF e e-mail.</span></li>
        <li><b>Confira o laudo</b><span>Abra os ambientes e veja o texto e as fotos de cada item.</span></li>
        <li><b>Conteste o item</b><span>Explique o que não está certo e junte de {MIN_FOTOS} a {d.limites?.fotos_por_apontamento ?? MAX_FOTOS} fotos.</span></li>
        <li><b>Envie e acompanhe</b><span>O comprovante vai para o seu e-mail e a resposta aparece neste mesmo link.</span></li>
      </ol>
      {!d.link.vencido && <div className="ext-passos-prazo"><Icone nome="relogio" tam={16} /><span>Prazo para contestar: <b>{prazoRestante(d.link.expira_em)}</b></span></div>}
    </aside>
    <div className="card ext-form">
      <h2 style={{ fontSize: '1.05rem' }}>Antes de começar, identifique-se</h2>
      <p className="suave pequeno" style={{ marginTop: 4 }}>
        Locador e locatário contestam por este mesmo link, cada um com a sua contestação. No e-mail chegam o comprovante do que você enviar e,
        depois, as respostas da Renova. O andamento também fica neste link: é só informar o seu CPF.
      </p>
      <div className="pilha-p" style={{ marginTop: 12 }}>
        <div className="ext-campos">
        <label className="campo"><span>Você é</span>
          <select value={parte} onChange={(e) => setParte(e.target.value as '' | 'locador' | 'locatario')}>
            <option value="">Escolha…</option><option value="locatario">Locatário (inquilino)</option><option value="locador">Locador (proprietário)</option>
          </select></label>
        <label className="campo"><span>Nome completo</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" maxLength={120} /></label>
        <label className="campo"><span>CPF</span><input value={cpf} onChange={(e) => setCpf(formatarDocumento(e.target.value))} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" maxLength={14} /></label>
        <label className="campo"><span>E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={200} /></label>
        </div>
        <label className="check">
          <input type="checkbox" checked={declaro} onChange={(e) => setDeclaro(e.target.checked)} />
          <span>Declaro que os dados são verdadeiros e que sou a pessoa que vai contestar este laudo.</span>
        </label>
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
        <button className="btn btn-primario" disabled={enviando} onClick={continuar}>{enviando ? 'Conferindo…' : 'Começar a contestação'}</button>
        <span className="suave mini">Seus dados ficam só com a Renova e a imobiliária deste imóvel; na tela aparece o CPF mascarado. O CPF é conferido com as partes do laudo.</span>
        {aoConsultar && <button type="button" className="btn btn-fantasma" style={{ whiteSpace: 'normal', height: 'auto', padding: '8px 12px' }} onClick={aoConsultar}>Já enviei a minha contestação: acompanhar pelo CPF</button>}
      </div>
    </div>
    </div>
  );
}

const SIT_CONSULTA: Record<string, [string, string]> = {
  aberta: ['Em análise pela Renova', 'selo-aviso'], respondida: ['Respondida', 'selo-verde'], encerrada: ['Encerrada', ''],
};

/** Depois de enviada: o mesmo link só consulta. Itens e respostas aparecem com o CPF de quem enviou. */
/** Cada parte vê só a própria: nada do resumo do link (nome, CPF mascarado de quem enviou primeiro) aparece aqui. */
function ConsultaContestacao({ d, token, cpfSalvo, aoOutraParte, aoVoltar }: { d: DadosPublicos; token: string; cpfSalvo?: string; aoOutraParte?: () => void; aoVoltar?: () => void }) {
  const [cpf, setCpf] = useState(cpfSalvo ? formatarDocumento(cpfSalvo) : '');
  const [c, setC] = useState<NonNullable<DadosPublicos['contestacao']> | null>(null);
  const [erro, setErro] = useState('');
  const [buscando, setBuscando] = useState(false);
  async function consultar(v: string) {
    setErro('');
    const dig = soDigitos(v);
    if (dig.length !== 11) return setErro('Informe o CPF de quem enviou a contestação.');
    setBuscando(true);
    try {
      setC(await (await publico(token)).consultar(token, dig));
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setBuscando(false);
    }
  }
  useEffect(() => {
    if (cpfSalvo) void consultar(cpfSalvo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [rot, cor] = c ? SIT_CONSULTA[c.situacao] ?? [c.situacao, ''] : ['', ''];
  const respondidos = c ? c.apontamentos.filter((a) => a.resposta_situacao).length : 0;
  return (
    <div className="pilha" style={{ marginTop: 16 }}>
      <div className="card pilha-p">
        <div className="linha-entre" style={{ gap: 8, flexWrap: 'wrap' }}>
          <b>{c ? `Contestação enviada${c.enviada_em ? ` em ${dataHoraBr(c.enviada_em)}` : ''}` : 'Acompanhar a contestação'}</b>
          {c && <span className={`selo ${cor}`}>{rot}</span>}
        </div>
        <span className="suave pequeno">{c ? `${c.nome ? `Por ${c.nome}` : ''}${c.cpf_mascarado ? ` · CPF ${c.cpf_mascarado}` : ''}. ` : ''}Locador e locatário acompanham por este mesmo link, cada um com o seu CPF.</span>
        {c && <span className="pequeno"><b>{respondidos}</b> de <b>{c.apontamentos.length}</b> {c.apontamentos.length === 1 ? 'item respondido' : 'itens respondidos'}</span>}
      </div>
      {!c ? (
        <div className="card pilha-p">
          <h2 style={{ fontSize: '1.05rem' }}>Acompanhar o andamento</h2>
          <p className="suave pequeno" style={{ margin: 0 }}>Para proteger os dados, informe o CPF de quem enviou a contestação.</p>
          <label className="campo"><span>CPF</span><input value={cpf} onChange={(e) => setCpf(formatarDocumento(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" maxLength={14} onKeyDown={(e) => e.key === 'Enter' && consultar(cpf)} /></label>
          {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
          <button className="btn btn-primario" disabled={buscando} onClick={() => consultar(cpf)}>{buscando ? 'Consultando…' : 'Ver andamento'}</button>
          {aoVoltar && <button type="button" className="btn btn-fantasma" onClick={aoVoltar}>Voltar</button>}
          {aoOutraParte && !aoVoltar && !d.link.vencido && <button type="button" className="btn btn-fantasma" style={{ whiteSpace: 'normal', height: 'auto', padding: '8px 12px' }} onClick={aoOutraParte}>Ainda não contestei: sou a outra parte (locador ou locatário)</button>}
        </div>
      ) : c.apontamentos.map((a) => (
        <div key={a.id} className="card pilha-p">
          <div className="forte">{a.ambiente} › {a.item}</div>
          <div>{a.texto}</div>
          {a.fotos.some((f) => f.url) && <div className="miniaturas">{a.fotos.filter((f) => f.url).map((f) => <div key={f.caminho} className="m"><img src={f.url!} alt="" /></div>)}</div>}
          {a.resposta_situacao ? (
            <div className="aviso aviso-info" style={{ borderColor: a.resposta_situacao === 'mantido' ? 'var(--pendente)' : a.resposta_situacao === 'manutencao' ? 'var(--azul)' : 'var(--ok)', color: a.resposta_situacao === 'mantido' ? 'var(--pendente)' : a.resposta_situacao === 'manutencao' ? 'var(--azul)' : 'var(--ok)' }}><Icone nome={a.resposta_situacao === 'mantido' ? 'joinha_baixo' : a.resposta_situacao === 'manutencao' ? 'ferramenta' : 'joinha'} /><span style={{ color: 'var(--texto)' }}><b>Resposta da Renova: {a.resposta_situacao === 'mantido' ? 'não procede' : a.resposta_situacao === 'corrigido' ? 'procede' : a.resposta_situacao === 'manutencao' ? 'manutenção, de responsabilidade do locador' : 'procede, este item vai ser conferido de novo'}.</b> {a.resposta}{a.respondido_em ? <span className="suave"> · {dataHoraBr(a.respondido_em)}</span> : null}</span></div>
          ) : <span className="selo selo-aviso" style={{ alignSelf: 'flex-start' }}>Aguardando resposta</span>}
        </div>
      ))}
    </div>
  );
}

// ---------- assinatura ----------

function Assinar({ d, token }: { d: DadosPublicos; token: string }) {
  const [nome, setNome] = useState('');
  const [doc, setDoc] = useState('');
  const [li, setLi] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [feita, setFeita] = useState<{ aceite_em: string; nome: string } | null>(d.assinatura ?? null);
  const [verLaudo, setVerLaudo] = useState(false);
  const itens = d.ambientes.reduce((n, a) => n + a.itens.length, 0);
  const fotos = d.ambientes.reduce((n, a) => n + a.itens.reduce((m, i) => m + i.fotos.length, 0), 0);

  async function assinar() {
    setErro('');
    const dig = soDigitos(doc);
    if (nome.trim().split(/\s+/).length < 2) return setErro('Escreva seu nome completo (nome e sobrenome).');
    if (dig.length === 11 ? !cpfValido(dig) : dig.length !== 14) return setErro('Confira o CPF: os números não batem.');
    if (!li) return setErro('Marque “Li e concordo” para assinar.');
    setEnviando(true);
    try {
      const r = await (await publico(token)).assinar(token, nome.trim(), dig);
      setFeita({ aceite_em: r.aceite_em, nome: nome.trim() });
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }

  if (feita) {
    return (
      <div className="card" style={{ marginTop: 16, textAlign: 'center' }}>
        <div className="icone-grande" style={{ background: 'var(--ok-claro)', color: 'var(--ok)', margin: '8px auto 12px', width: 64, height: 64, borderRadius: '50%', display: 'grid', placeItems: 'center' }}><Icone nome="ok" tam={32} /></div>
        <h2>Laudo assinado</h2>
        <p style={{ margin: '8px 0 0' }}>Assinado por <b>{feita.nome}</b> em {dataHoraBr(feita.aceite_em)}.</p>
        <p className="suave pequeno">Guardamos a data, a hora, o endereço de internet e o navegador usados, junto com um código do laudo como estava no momento da assinatura (se o laudo for corrigido depois, fica registrado que você assinou a versão anterior).</p>
      </div>
    );
  }

  return (
    <>
      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: '1.05rem' }}>Resumo do laudo</h2>
        <div className="resumo-ia" style={{ marginTop: 10 }}>
          <div><b>{d.ambientes.length}</b><span>ambientes</span></div>
          <div><b>{itens}</b><span>itens</span></div>
          <div><b>{fotos}</b><span>fotos</span></div>
        </div>
        <button className="btn btn-bloco" style={{ marginTop: 12 }} onClick={() => setVerLaudo(!verLaudo)}>
          <Icone nome={verLaudo ? 'fechar' : 'olho'} />{verLaudo ? 'Esconder o laudo' : 'Ler o laudo completo antes de assinar'}
        </button>
      </div>
      {verLaudo && <Ambientes d={d} abertoInicial={false} />}
      <div className="card pilha" style={{ marginTop: 12 }}>
        <h2 style={{ fontSize: '1.05rem' }}>Assinar como {ROTULO_PAPEL[d.link.papel]?.toLowerCase()}</h2>
        <label className="campo"><span>Nome completo</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></label>
        <label className="campo"><span>CPF</span><input inputMode="numeric" value={formatarDocumento(doc)} onChange={(e) => setDoc(soDigitos(e.target.value).slice(0, 14))} placeholder="000.000.000-00" /></label>
        <label className="check">
          <input type="checkbox" checked={li} onChange={(e) => setLi(e.target.checked)} />
          <span><b>Li e concordo</b> com o conteúdo deste laudo de vistoria, ambientes, itens e fotos.</span>
        </label>
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
        <button className="btn btn-primario btn-g btn-bloco" disabled={enviando} onClick={assinar}><Icone nome="caneta" />{enviando ? 'Assinando…' : 'Assinar o laudo'}</button>
        <p className="suave mini" style={{ margin: 0 }}>Ao assinar, registramos data, hora, endereço de internet e navegador, e um código (hash) do laudo como está agora. Se a Renova corrigir o laudo depois, fica registrado que você assinou a versão anterior.</p>
      </div>
    </>
  );
}
