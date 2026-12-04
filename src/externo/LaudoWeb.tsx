// Versão web do laudo FINAL — o mesmo documento do PDF (tools/laudo_pdf.py / saida_pdf.py), no mesmo visual:
// banner e faixa RENOVA, cartão de destaque, barras dos ambientes, numeração dos itens, selos, grade de fotos com
// legenda e rodapé. Os dados vêm prontos da função painel/api/laudo_pdf.py ({acao:"web"}) — o mesmo conversor do
// PDF —, então tela e PDF dizem exatamente a mesma coisa. Responsivo para celular.
//
// - <LaudoWeb laudo={…} />: o documento (usado também no painel em /vistorias/:id/laudo e na prévia da
//   personalização, telas/PersonalizacaoLaudo.tsx);
// White-label (docs/WHITE_LABEL.md): laudo.marca troca as cores de marca (--marca, --azul = destaque) e, com logo, o
// cabeçalho; a cor do TIPO (laudo.cor) é fixa: título, selo, filete do cartão, nº dos ambientes, legenda das fotos.
// - default <LaudoWebPublico token />: a página externa /l/:token (link `fotos`, sem login), com "Baixar PDF".
import { ICONES_DICAS, iconeDaDica } from './iconesDicas';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icone } from '../ui/Icone';
import { Carregando, Visualizador, useAviso, type FotoVer } from '../ui/comum';
import { mensagemErro } from '../util';
import CabecalhoRenova from './CabecalhoRenova';   // o mesmo cabeçalho do PDF (logo, menu, tipo e código da vistoria)
import './laudoWeb.css';
import { alterarAssinaturasDoLaudo, assinaturasDoLaudo, baixar, carregarLaudoWeb, pdfDoLaudo, type Alvo, type VariantePdf } from './laudoWebApi';
import { escolherOnde, gravarEm, nomeDoLink, TIPO_PDF } from '../dados/salvarComo';
import type { PdfLaudo } from './laudoWebTipos';
import { ehItemSaida, type AmbienteCompletoWeb, type AmbienteWeb, type AssinaturasWeb, type BlocoAssinaturaWeb, type FotoWeb, type ItemLaudoWeb, type ItemSaidaWeb, type LaudoWebDados, type MarcaWeb, type Par, type SeloWeb } from './laudoWebTipos';

const html = (h: string) => ({ __html: h });
const qrUrl = (svg?: string) => (svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : undefined);

type AbrirFotos = (fotos: FotoWeb[], i: number) => void;
/** Vídeo no JSON (snapshot_para_laudo._video_web): nº do "VÍDEO n" do PDF e duração ("0:42"). */
type FotoVideoWeb = FotoWeb & { video_n?: number | null; duracao?: string | null };
const rotuloVideo = (f: FotoVideoWeb) => `VÍDEO${f.video_n ? ` ${f.video_n}` : ''}${f.duracao ? ` · ${f.duracao}` : ''}`;

/** Igual a laudo_pdf.titulo_exibicao: sem "LAUDO DE" ("VISTORIA DE ENTRADA"…) e "REVISTORIA" sozinha. */
export function tituloExibicao(titulo: string | null | undefined, tipo?: string | null): string {
  let t = (titulo ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (t.startsWith('LAUDO DE ')) t = t.slice('LAUDO DE '.length);
  else if (t === 'LAUDO') t = '';
  if ((t === '' || t === 'VISTORIA') && tipo) t = `VISTORIA DE ${tipo.toUpperCase()}`;
  if (t === 'VISTORIA DE REVISTORIA') t = 'REVISTORIA';
  return t || 'VISTORIA';
}

// ---------------------------------------------------------------- documento

/** `renovar`: busca o laudo de novo (URLs assinadas novas) — o vídeo aberto depois de 1 h pega a URL nova no clique. */
export function LaudoWeb({ laudo, renovar }: { laudo: LaudoWebDados; renovar?: () => Promise<LaudoWebDados> }) {
  const [ver, setVer] = useState<{ fotos: FotoVer[]; i: number } | null>(null);
  const abrir = useCallback<AbrirFotos>((fotos, i) => {
    const comUrl = fotos.filter((f) => f.url);
    const idx = Math.max(0, comUrl.indexOf(fotos[i]));
    // vídeo: nada baixa até abrir; no clique, a URL que veio (ou uma nova, se a de 1 h venceu)
    if (comUrl.length) setVer({ fotos: comUrl.map((f) => (f.video
      ? { url: '', legenda: legendaCurta(f), video: true, carregar: () => urlDoVideoAgora(f, renovar) }
      : { url: f.url!, legenda: legendaCurta(f) })), i: idx });
  }, [renovar]);
  const saida = laudo.layout === 'saida';
  // ?m=<início do id>: o vídeo clicado (ou o QR dele) no PDF — abre a galeria no ambiente dele, já no visualizador
  const [alvo] = useState(() => midiaDoLink(laudo));
  const [modo, setModo] = useState<'laudo' | 'fotos'>(() => {
    if (alvo) return 'fotos';
    try { return new URLSearchParams(window.location.search).get('v') === 'fotos' ? 'fotos' : 'laudo'; } catch { return 'laudo'; }
  });
  const abriuAlvo = useRef(false);
  useEffect(() => {
    if (!alvo || abriuAlvo.current) return;
    abriuAlvo.current = true;
    const g = gruposGaleria(laudo)[alvo.grupo];
    if (g?.fotos[alvo.i]?.url) abrir(g.fotos, alvo.i);
  }, [alvo, laudo, abrir]);
  const nMidias = midiasDoLaudo(laudo).length;
  const marca = laudo.marca;
  // Cabeçalho Renova sempre em destaque (Tiago, 15/11/2026): o logo da imobiliária entra pequeno, ao lado do nome
  // dela, no cartão. A faixa white-label (CabecalhoMarca) fica desligada.
  const comLogo = false as boolean;
  const vars = {
    '--tipo': laudo.cor,
    ...(marca ? { '--marca': marca.cor_primaria, '--azul': marca.cor_destaque } : {}),
  } as CSSProperties;
  const titulo = tituloExibicao(laudo.titulo, laudo.tipo_rotulo);
  const finaisLegal = laudo.texto_legal_html ?? (laudo.texto_legal ? escaparHtml(laudo.texto_legal) : '');
  const blocoMedidores = laudo.medidores.length > 0 && (
    <>
      <TituloSecao>Medidores</TituloSecao>
      <Medidores laudo={laudo} />
      {laudo.medidores_fotos.length > 0 && <GradeMini fotos={laudo.medidores_fotos} abrir={abrir} />}
    </>
  );
  return (
    <article className="lw" style={vars} aria-label={`${titulo} ${laudo.codigo}`}>
      {comLogo ? (
        <>
          <CabecalhoMarca marca={marca!} titulo={titulo} />
          <div className="lw-faixa">
            <span className="marca-lw marca-imob">{marca!.nome_exibicao}</span>
            <span className="dir"><span className="tit">{titulo} ·</span><span className="cod">{laudo.codigo}</span></span>
          </div>
        </>
      ) : <CabecalhoRenova titulo={titulo} codigo={laudo.codigo} />}
      {nMidias > 0 && (
        <div className="lw-modos nao-imprimir" role="tablist" aria-label="Como ver">
          <button role="tab" aria-selected={modo === 'laudo'} className={modo === 'laudo' ? 'on' : ''} onClick={() => setModo('laudo')}>Laudo completo</button>
          <button role="tab" aria-selected={modo === 'fotos'} className={modo === 'fotos' ? 'on' : ''} onClick={() => setModo('fotos')}>Fotos e vídeos <span>{nMidias}</span></button>
        </div>
      )}
      {modo === 'fotos' ? <Galeria laudo={laudo} abrir={abrir} inicial={alvo?.grupo} /> : (
      <div className="lw-corpo">
        {comLogo && (
          <div className="lw-titulo">
            <h1 style={{ color: laudo.cor }}>{titulo}</h1>
          </div>
        )}
        {laudo.liberada_chaves && (
          <div className="lw-liberada" role="status">
            <span className="lw-liberada-ic" aria-hidden>✓</span>
            <div>
              <b>{laudo.liberada_chaves.titulo}</b>
              <span>{laudo.liberada_chaves.texto}</span>
            </div>
          </div>
        )}
        <Cartao laudo={laudo} logo={marca?.logo_url} />
        {saida && <RelacaoPendencias laudo={laudo} />}
        <CartoesVistoria laudo={laudo} parte="fotos" />

        {laudo.consideracoes_iniciais_html && (
          <>
            <TituloSecao>Considerações iniciais</TituloSecao>
            <p className="lw-corrido" dangerouslySetInnerHTML={html(laudo.consideracoes_iniciais_html)} />
          </>
        )}
        {!!laudo.glossario_constatacao?.length && <Glossario itens={laudo.glossario_constatacao} titulo="NA CONSTATAÇÃO: O QUE CADA TERMO SIGNIFICA" />}
        {!!laudo.cuidados?.length && (
          <>
            <section className="lw-cuide" aria-label="Dicas para uma locação tranquila">
              <div className="lw-cuide-tit">DICAS PARA UMA LOCAÇÃO TRANQUILA</div>
              <div className="lw-cuidados">{laudo.cuidados.map(([r, t]) => <div key={r}><IconeDica nome={iconeDaDica(r)} /><span><b>{r}:</b> {t}</span></div>)}</div>
            </section>
            {laudo.aviso_telas && <p className="lw-corrido" style={{ marginTop: 10 }}>{laudo.aviso_telas}</p>}
          </>
        )}

        {/* Medidores no começo ou no fim: escolha da imobiliária na Personalização do laudo (padrão: no fim) */}
        {laudo.medidores_posicao === 'inicio' && blocoMedidores}
        {/* sem a linha antes do 1º ambiente (Tiago, 30/10/2026) */}
        <TituloSecao semFilete>Ambientes</TituloSecao>
        {saida && laudo.ambientes_completos?.length
          ? laudo.ambientes_completos.map((c) => <AmbienteCompleto key={c.id ?? c.numero} c={c} laudo={laudo} abrir={abrir} />)
          : laudo.ambientes.map((a) => (saida ? <AmbienteSaida key={a.id ?? a.numero} a={a} laudo={laudo} abrir={abrir} /> : <AmbienteLaudo key={a.id ?? a.numero} a={a} laudo={laudo} abrir={abrir} />))}
        {saida && <QuadroFaxinas laudo={laudo} />}
        {saida && laudo.conclusao && <div style={{ marginTop: 12 }}><LinhaSelo s={laudo.conclusao} /></div>}
        {saida && !!laudo.reparos_resp?.length && <ReparosPorResponsavel laudo={laudo} />}
        {/* opcional (01/12/2026): fica escondida até marcar em Opções, ou sempre visível se a imobiliária ligou */}
        {!saida && (laudo.mostrar_reparos === true || (laudo.reparos?.length ?? 0) > 0) && <Reparos laudo={laudo} />}

        {laudo.medidores_posicao !== 'inicio' && blocoMedidores}
        {laudo.chaves && (
          <>
            <TituloSecao>Chaves</TituloSecao>
            <LinhaSelo s={laudo.chaves} />
            {laudo.chaves.fotos.length > 0 && <GradeMini fotos={laudo.chaves.fotos} abrir={abrir} />}
          </>
        )}

        {/* sem o título "Considerações finais" (Tiago, 28/11/2026) */}
        <div style={{ height: 18 }} />
        {laudo.glossario && (
          <>
            <Glossario itens={laudo.glossario} />
            <div style={{ height: 12 }} />
          </>
        )}
        {!!laudo.contestacao_entrada?.length && (
          <>
            <TituloSecao>Contestação da vistoria de entrada</TituloSecao>
            <p className="lw-corrido">Itens contestados na vistoria de entrada e a resposta da Renova. Valem como parte do registro da entrada na comparação desta saída.</p>
            {laudo.contestacao_entrada.map((c, n) => (
              <p key={n} className="lw-corrido"><b>{n + 1}. {c.local}</b> · {c.parte}: {c.texto} <b>Resposta da Renova ({c.situacao}):</b> {c.resposta || '—'}</p>
            ))}
          </>
        )}
        {laudo.consideracoes_finais_html && <p className="lw-corrido" dangerouslySetInnerHTML={html(laudo.consideracoes_finais_html)} />}
        {finaisLegal && <p className="lw-corrido" dangerouslySetInnerHTML={html(finaisLegal)} />}
        <CartoesVistoria laudo={laudo} parte="contestacao" />
        <p className="lw-fecho">{laudo.fecho}</p>
        {!!laudo.assinaturas?.grupos?.length && <Assinaturas a={laudo.assinaturas} />}
      </div>
      )}
      <footer className="lw-rodape">
        {marca?.rodape ? (
          <span className="imob"><b>{marca.rodape}</b><small>Vistoria realizada por {laudo.rodape}</small></span>
        ) : (
          <span>{laudo.rodape}</span>
        )}
        <span className="dir">Laudo <b>{laudo.codigo}</b></span>
      </footer>
      {ver && <Visualizador fotos={ver.fotos} inicio={ver.i} aoFechar={() => setVer(null)} />}
    </article>
  );
}

const escaparHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Cabeçalho white-label (só com logo): faixa na cor principal, logo numa placa branca, nome de exibição e a
 *  atribuição discreta "Vistoria realizada por RENOVA" (sempre presente). */
function CabecalhoMarca({ marca, titulo }: { marca: MarcaWeb; titulo: string }) {
  return (
    <header className="lw-cab-marca">
      <div className="placa"><img src={marca.logo_url!} alt={`Logo ${marca.nome_exibicao}`} /></div>
      <div className="txt">
        <div className="nome">{marca.nome_exibicao}</div>
        <div className="sub">{titulo}</div>
      </div>
      <div className="renova">Vistoria realizada por <b>RENOVA</b></div>
    </header>
  );
}

function TituloSecao({ children, semFilete }: { children: ReactNode; semFilete?: boolean }) {
  return <h2 className={`lw-secao${semFilete ? ' sem-filete' : ''}`}>{children}</h2>;
}

function Rot({ children }: { children: ReactNode }) {
  return <span className="lw-rot">{children}</span>;
}

function Cartao({ laudo, logo }: { laudo: LaudoWebDados; logo?: string | null }) {
  const c = laudo.cabecalho;
  // cartão: código do CONTRATO (o da imobiliária); o código da Renova fica no título e no rodapé (Tiago, 25/11/2026)
  const codigo = <div className="cod"><Rot>{c.rotulo_codigo ?? 'Código do laudo'}</Rot><div className="lw-codigo">{c.codigo || '—'}</div></div>;
  return (
    <section className="lw-cartao" aria-label="Dados do laudo">
      {c.imobiliaria ? (
        <>
          <div className="lw-cab1">
            <div className="lw-imob">
              <Rot>Imobiliária</Rot>
              <div className="linha-imob"><span>{c.imobiliaria}</span>{logo && <img src={logo} alt="" />}</div>
            </div>
            {codigo}
          </div>
          <div className="lw-div" />
          <div><Rot>{c.rotulo_imovel}</Rot><div className="lw-endereco">{c.imovel || '—'}</div></div>
        </>
      ) : (
        <div className="lw-cab1">
          <div><Rot>{c.rotulo_imovel}</Rot><div className="lw-endereco">{c.imovel || '—'}</div></div>
          {codigo}
        </div>
      )}
      {c.linhas.map((linha, k) => (
        <div key={k}>
          <div className="lw-div" />
          <div className="lw-g3">
            {linha.map(([r, v]) => {
              // partes do contrato: um nome por linha, com a cor do papel (locador azul, locatário verde, fiador laranja)
              const papel = /^locador/i.test(r) ? 'locador' : /^locat/i.test(r) ? 'locatario' : /^fiador/i.test(r) ? 'fiador' : /^outras? parte/i.test(r) ? 'outra' : '';
              if (papel) return <div key={r} className={`lw-papel lw-papel-${papel}`}><Rot>{r}</Rot>{String(v || '—').split('\n').filter(Boolean).map((n, i) => <div key={i} className="lw-val lw-nome">{n}</div>)}</div>;
              return <div key={r}><Rot>{r}</Rot><div className={`lw-val${r === 'Metragem' ? ' grande' : ''}`}>{v || '—'}</div></div>;
            })}
          </div>
        </div>
      ))}
      {c.numeros.length > 0 && (
        <>
          <div className="lw-div" />
          <div className="lw-base">
            <div className="lw-prazo"><Rot>Prazo de contestação</Rot><b>{c.prazo || '—'}</b>{c.prazo_obs && <span>{c.prazo_obs}</span>}</div>
            <div className="lw-numeros">{c.numeros.map(([r, v]) => <div key={r}><Rot>{r}</Rot><b>{v}</b></div>)}</div>
          </div>
        </>
      )}
      {c.faxinado !== null && c.faxinado !== undefined && (
        <>
          <div className="lw-div" />
          <div className="lw-fax">
            <b className="lw-fax-rot">{c.faxinado ? 'FAXINADO' : 'NÃO FAXINADO'}</b>
            <span className="frase">· {c.faxinado ? 'Este imóvel foi faxinado para a realização da vistoria.' : 'Este imóvel não foi faxinado para a realização da vistoria.'}</span>
          </div>
        </>
      )}
      {c.extras.length > 0 && (
        <>
          <div className="lw-div" />
          <div className="lw-extras">{c.extras.map(([r, v]: Par) => <div key={r}><Rot>{r}</Rot><div className="lw-val">{v || '—'}</div></div>)}</div>
        </>
      )}
      {c.fora_local && (<><div className="lw-div" /><div className="lw-fora">{c.fora_local}</div></>)}
    </section>
  );
}

/** Ícones dos cartões (mesmo desenho do PDF): câmera e balão de contestação. */
function IconeCartao({ nome }: { nome: 'foto' | 'contestacao' }) {
  return (
    <span className="lw-cart-ic" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {nome === 'foto' ? (
          <><rect x="4.5" y="7.5" width="15" height="10.5" rx="1.8" /><path d="M9 7.5l1.2-2h3.6l1.2 2" /><circle cx="12" cy="12.7" r="2.9" /></>
        ) : (
          <><rect x="4.5" y="5" width="15" height="10.5" rx="2" /><path d="M8 15.5l-.8 3.5 3.8-3.5" /><path d="M12 8.2v3.6" /><circle cx="12" cy="13.6" r=".4" fill="currentColor" /></>
        )}
      </svg>
    </span>
  );
}

function QrRotulo({ svg, url, rotulo }: { svg?: string; url: string; rotulo: string }) {
  if (!svg) return null;
  return (
    <a className="lw-cart-qr" href={url} target="_blank" rel="noreferrer" aria-label={`QR code ${rotulo.toLowerCase()}: ${url}`}>
      <img src={qrUrl(svg)} alt="" />
      <span>{rotulo}</span>
    </a>
  );
}

/** Cartões iguais aos do PDF: "Fotos e vídeos" (QR VISTORIA + QR FOTOS) no topo e "Contestação" no fim, antes das assinaturas. */
function CartoesVistoria({ laudo, parte }: { laudo: LaudoWebDados; parte: 'fotos' | 'contestacao' }) {
  const fotos = laudo.link_fotos || laudo.link_externo;
  const prazo = /\d+/.exec(laudo.cabecalho?.prazo || '')?.[0];
  return (
    <>
      {parte === 'fotos' && laudo.link_externo && fotos && (
        <div className="lw-cartlink">
          <div className="lw-cart-tx">
            <div className="lw-cart-tit"><IconeCartao nome="foto" />Fotos e vídeos</div>
            {laudo.n_midias != null && <div className="lw-cart-num"><b>{laudo.n_midias.toLocaleString('pt-BR')}</b><span>fotos e vídeos nesta vistoria</span></div>}
            <p>As fotos e os vídeos em resolução cheia estão no link abaixo; o laudo completo, no QR VISTORIA.</p>
            <a href={fotos} target="_blank" rel="noreferrer">{fotos}</a>
          </div>
          <div className="lw-cart-qrs">
            <QrRotulo svg={laudo.qr?.externo} url={laudo.link_externo} rotulo="VISTORIA" />
            <QrRotulo svg={laudo.qr?.fotos} url={fotos} rotulo="FOTOS" />
          </div>
        </div>
      )}
      {parte === 'contestacao' && laudo.link_contestacao && (
        <div className="lw-cartlink destaque">
          <div className="lw-cart-tx">
            <div className="lw-cart-tit"><IconeCartao nome="contestacao" />Contestação</div>
            <p>{prazo ? `Você tem ${prazo} ${prazo === '1' ? 'dia' : 'dias'}` : 'Você tem o prazo indicado neste laudo'} para revisar as informações e, se necessário, registrar a sua contestação pelo link abaixo ou pelo QR code.</p>
            <a href={laudo.link_contestacao} target="_blank" rel="noreferrer">{laudo.link_contestacao}</a>
          </div>
          <div className="lw-cart-qrs"><QrRotulo svg={laudo.qr?.contestacao} url={laudo.link_contestacao} rotulo="CONTESTAÇÃO" /></div>
        </div>
      )}
    </>
  );
}

/** Cor do número e do nome do ambiente (e do nº dos itens). Vem do servidor (cor_titulo); sem ela, a do tipo:
 *  entrada verde escuro, constatação azul escuro; saída e revistoria dependem das pendências (só o servidor sabe). */
function corDoAmbiente(a: AmbienteWeb, laudo: LaudoWebDados): string | undefined {
  if (a.cor_titulo) return a.cor_titulo;
  const t = (laudo.tipo || '').toLowerCase();
  return t.startsWith('entrada') ? '#0E5E35' : t.startsWith('constata') ? '#1C4BA6' : undefined;
}

function BarraAmbiente({ numero, nome, resumo, cor }: { numero: string | number; nome: string; resumo?: string; cor?: string }) {
  const n = String(numero);
  return (
    <div className="lw-amb">
      {n && <span className="n" style={cor ? { color: cor } : undefined}>{/^\d$/.test(n) ? n.padStart(2, '0') : n}</span>}
      <span className="nome" style={cor ? { color: cor } : undefined}>{nome}</span>
      {resumo && <span className="res">{resumo}</span>}
    </div>
  );
}

function AmbienteLaudo({ a, laudo, abrir }: { a: AmbienteWeb; laudo: LaudoWebDados; abrir: AbrirFotos }) {
  return (
    <section className="lw-ambiente" style={{ '--numero': corDoAmbiente(a, laudo) } as CSSProperties}>
      <BarraAmbiente numero={a.numero} nome={a.nome} resumo={a.resumo} cor={corDoAmbiente(a, laudo)} />
      {(a.itens as ItemLaudoWeb[]).map((i) => (
        <p key={i.numero} className={`lw-corrido${i.nivel >= 2 ? ' lw-sub' : ''}`}>
          <span className="lw-num">{i.numero}</span> <b>{i.nome}:</b> {i.texto}
        </p>
      ))}
      {!!a.fotos?.length && <GradeFotos fotos={a.fotos} ambiente={a.nome} tipo={laudo.tipo_rotulo} abrir={abrir} />}
    </section>
  );
}

/** Só reparos: toda pendência do ambiente aparece com o texto, inclusive a faxina sem foto (Tiago, 04/12/2026). */
function AmbienteSaida({ a, laudo, abrir }: { a: AmbienteWeb; laudo: LaudoWebDados; abrir: AbrirFotos }) {
  const itens = a.itens.filter(ehItemSaida);
  if (!itens.length) return null;
  return (
    <section className="lw-ambiente" style={{ '--numero': corDoAmbiente(a, laudo) } as CSSProperties}>
      <BarraAmbiente numero={a.numero} nome={a.nome} resumo={a.resumo} cor={corDoAmbiente(a, laudo)} />
      {itens.map((i) => <QuadroSaida key={i.numero + i.nome} i={i} a={a} laudo={laudo} abrir={abrir} />)}
    </section>
  );
}

/** Versão completa (01/12/2026): todos os itens do ambiente na ordem da vistoria; os sem pendência com o selo verde. */
function AmbienteCompleto({ c, laudo, abrir }: { c: AmbienteCompletoWeb; laudo: LaudoWebDados; abrir: AbrirFotos }) {
  const base = laudo.ambientes.find((x) => (c.id ? x.id === c.id : x.numero === c.numero && x.nome === c.nome));
  const apont = (base?.itens ?? []).filter(ehItemSaida);
  const itens = c.itens.map((x) => ('ref' in x ? apont[x.ref] : x)).filter((x): x is ItemSaidaWeb => !!x);
  if (!itens.length) return null;
  const a: AmbienteWeb = { numero: c.numero, nome: c.nome, id: c.id, resumo: c.resumo, cor_titulo: c.cor_titulo, itens };
  return (
    <section className={`lw-ambiente${c.tem_apontamento ? '' : ' lw-sem-apont'}`} style={{ '--numero': corDoAmbiente(a, laudo) } as CSSProperties}>
      {/* a barra muda com a versão: completa conta todos os itens; "só reparos", só os apontamentos (CSS) */}
      <div className="lw-so-completo"><BarraAmbiente numero={c.numero} nome={c.nome} resumo={c.resumo} cor={corDoAmbiente(a, laudo)} /></div>
      {base && <div className="lw-so-reparo"><BarraAmbiente numero={c.numero} nome={c.nome} resumo={base.resumo} cor={corDoAmbiente(a, laudo)} /></div>}
      {itens.map((i) => <QuadroSaida key={i.numero + i.nome} i={i} a={a} laudo={laudo} abrir={abrir} />)}
    </section>
  );
}

function QuadroFaxinas({ laudo }: { laudo: LaudoWebDados }) {
  // dados antigos (sem "faxinas"): monta como antes, com as faxinas de ambiente sem foto
  const soltas = laudo.ambientes.flatMap((a) => a.itens.filter(ehItemSaida).filter((i) => i.faxina && !i.fotos.length).map((i) => ({ a, i })));
  const antigos = new Map<string, { numero: string; nome: string }[]>();
  soltas.forEach(({ a, i }) => antigos.set(i.reparo, [...(antigos.get(i.reparo) ?? []), { numero: String(a.numero).padStart(2, '0'), nome: a.nome }]));
  const fx = laudo.faxinas ?? { resumo: `${soltas.length} ${soltas.length === 1 ? 'ambiente' : 'ambientes'}`, grupos: [...antigos.entries()].map(([texto, linhas]) => ({ texto, linhas })) };
  if (!fx.grupos.length) return null;
  return (
    <section className="lw-ambiente">
      <BarraAmbiente numero="—" nome="Faxina" resumo={fx.resumo} />
      <div className="lw-faxinas">
        {fx.grupos.map((g) => (
          <div key={g.texto}>
            <div className="rep"><SeloAlerta selo="Faxina necessária" cor="var(--escuro)" /><b>{g.texto}</b></div>
            <ul>{g.linhas.map((l) => <li key={l.numero + l.nome}><span className="lw-num">{l.numero}</span> {l.nome}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Saída: lista de reparos por responsável no fim do laudo (Tiago, 26/11/2026). Sai com a opção "Lista de reparos". */
function ReparosPorResponsavel({ laudo }: { laudo: LaudoWebDados }) {
  return (
    <section className="lw-sec-reparos lw-resp" style={{ marginTop: 22 }}>
      <h2 className="lw-resp-h">Reparos por responsável</h2>
      {laudo.reparos_resp!.map((g) => (
        <div key={g.chave} className="lw-resp-grupo" style={{ ['--cor' as string]: g.cor }}>
          <div className="lw-resp-tit"><b style={{ color: g.cor }}>{g.titulo}</b> <span>({g.artigos}) · {g.itens.length}</span></div>
          <table className="lw-resp-tab">
            <thead><tr><th>Nº</th><th>Ambiente · item</th><th>Reparo</th></tr></thead>
            <tbody>
              {g.itens.map((r, k) => (
                <tr key={k}><td className="n">{r.numero}</td><td className="l">{r.ambiente} · {r.item}</td><td>{r.reparo}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {laudo.reparos_resp_nota && <p className="lw-resp-nota">{laudo.reparos_resp_nota}</p>}
    </section>
  );
}

/** "! REPARO NECESSÁRIO": círculo com "!" e o rótulo em caixa alta, na cor do selo (sem fundo). */
function SeloAlerta({ selo, cor }: { selo: string; cor: string }) {
  // Selo positivo (conforme a entrada, aprovado): ✓ no círculo em vez do "!" (Tiago, 03/12/2026).
  const ok = /^(conforme|aprovado)/i.test(semPontuacaoSimples(selo));
  return <span className="lw-alerta" style={{ color: cor }}><i style={{ background: cor }}>{ok ? '✓' : '!'}</i>{selo}</span>;
}
const semPontuacaoSimples = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const semPontuacao = (t: string | null | undefined) => (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
const mesmoTexto = (a: string | null | undefined, b: string | null | undefined) => semPontuacao(a) === semPontuacao(b);

/** Relação de pendências (Tiago, 01/12/2026): a lista simples para o prestador — ambiente e, em cada linha, o
 *  quadrinho de marcar, o número, o item e o que fazer. Só aparece com a versão "Relação de pendências" escolhida
 *  (laudoWeb.css esconde o resto). Revistoria: só o que foi reprovado. */
function RelacaoPendencias({ laudo }: { laudo: LaudoWebDados }) {
  const blocos = laudo.ambientes.map((a) => ({ a, itens: a.itens.filter(ehItemSaida).filter((i) => semPontuacao(i.selo) !== 'aprovado') })).filter((b) => b.itens.length);
  const total = blocos.reduce((s, b) => s + b.itens.length, 0);
  const texto = (i: ItemSaidaWeb) => (!i.atual ? i.reparo : mesmoTexto(i.reparo, i.atual) || !i.reparo ? i.atual : `${i.atual.replace(/[.\s]+$/, '')}. Reparo: ${i.reparo}`);
  return (
    <section className="lw-pend" aria-label="Relação de pendências">
      <h2>Relação de pendências</h2>
      <p className="lw-pend-sub">{total} {total === 1 ? 'pendência' : 'pendências'} em {blocos.length} {blocos.length === 1 ? 'ambiente' : 'ambientes'}</p>
      <p className="lw-pend-nota">Lista do que precisa ser feito no imóvel, por ambiente. Marque o quadrinho de cada item concluído. As fotos e os detalhes estão no laudo completo.</p>
      {!blocos.length && <p>Nenhuma pendência nesta vistoria.</p>}
      {blocos.map(({ a, itens }) => (
        <div key={a.id ?? a.numero} className="lw-pend-amb">
          <h3>{Number(a.numero) || a.numero} - {a.nome}</h3>
          {itens.map((i) => <div key={i.numero + i.nome} className="lw-pend-linha"><i aria-hidden /><span><span className="n">{i.numero}</span> - <b>{i.nome}:</b> {texto(i)}</span></div>)}
        </div>
      ))}
    </section>
  );
}

function QuadroSaida({ i, a, laudo, abrir }: { i: ItemSaidaWeb; a: AmbienteWeb; laudo: LaudoWebDados; abrir: AbrirFotos }) {
  const ant = laudo.rotulo_anterior ?? 'Entrada';
  const fotos = [...i.fotos, ...i.fotos_anteriores];
  return (
    <div style={{ marginBottom: 14 }} className={i.conforme ? 'lw-conforme' : i.faxina && !i.fotos.length ? 'lw-fax-solta' : undefined}>
      <div className="lw-quadro">
        <div className="tit"><span className="lw-num">{i.numero}</span> {i.nome}{i.novo && <span className="novo">ITEM NOVO</span>}</div>
        {i.anterior && <p className="ant"><span className="rot">{ant.toUpperCase()}:</span> {i.anterior}</p>}
        {i.atual !== null && <p className="atu"><span className="rot">{laudo.tipo_rotulo.toUpperCase()}:</span> {i.atual}</p>}
        {/* Sem redundância (Tiago, 01/12/2026): reparo igual ao texto da saída não é escrito duas vezes; fica o selo. */}
        <div className="rep"><SeloAlerta selo={i.selo} cor={i.selo_cor} />{!!i.reparo && !mesmoTexto(i.reparo, i.atual) && <b>{i.reparo}</b>}</div>
      </div>
      {fotos.length > 0 && <GradeFotos fotos={fotos} ambiente={a.nome} tipo={laudo.tipo_rotulo} abrir={abrir} inicioAnteriores={i.fotos.length} rotuloAnterior={ant} />}
    </div>
  );
}

/** Nome do laudo em arquivo, igual ao do PDF baixado (snapshot_para_laudo.nome_do_arquivo, Tiago 26/11/2026):
 *  "<Imobiliária>_<endereço completo>_<código>". Vira o título da página, que o "Salvar como PDF"
 *  da impressão sugere como nome. */
export function nomeDoArquivoLaudo(l: LaudoWebDados): string {
  const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const vistas = new Set<string>();
  const partes: string[] = [];
  for (const p0 of (l.cabecalho?.imovel || '').replace(/^\s*\d{3,}\s*-\s*/, '').split(/\s*,\s*/)) {
    const p = p0.replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '');
    if (p && !vistas.has(semAcento(p))) { vistas.add(semAcento(p)); partes.push(p); }
  }
  let end = partes.join(', ');
  if (end && end === end.toUpperCase()) {
    end = end.toLowerCase().replace(/(^|[\s.\-/(])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
      .replace(/(?<=\s)(De|Da|Do|Das|Dos|E|Em|Na|No|Nas|Nos|A|O)(?=\s)/g, (x) => x.toLowerCase());
  }
  const limpa = (t: string) => t.replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s.-]+$/g, '');
  return [limpa(l.cabecalho?.imobiliaria || ''), limpa(end), limpa(l.codigo || '')].filter(Boolean).join('_');
}

/** Todas as fotos e vídeos do laudo, por ambiente (galeria "Fotos e vídeos"). Os medidores entram no fim, como mais
 *  um "ambiente" (pedido do Tiago, 30/10/2026), com a situação, o número e a leitura de cada um. */
function midiasPorAmbiente(laudo: LaudoWebDados): { amb: AmbienteWeb; fotos: FotoWeb[] }[] {
  const grupos = laudo.ambientes.map((amb) => {
    const fotos: FotoWeb[] = [...(amb.fotos ?? [])];
    for (const it of amb.itens) {
      if (ehItemSaida(it)) fotos.push(...(it.fotos ?? []));
    }
    return { amb, fotos: fotos.filter((f) => f.url || f.mini) };
  });
  const fotosMed = (laudo.medidores_fotos ?? []).filter((f) => f.url || f.mini);
  if (fotosMed.length) {
    const n = laudo.ambientes.length + 1;
    const vazio = (v: unknown) => { const t = String(v ?? '').trim(); return !t || /^NÃO INFORMAD/i.test(t); };
    const itens: ItemLaudoWeb[] = (laudo.medidores ?? []).map((m, k) => ({
      numero: `${n}.${k + 1}`,
      nome: (m.tipo || 'Medidor').replace(/^./, (c) => c.toUpperCase()),
      nivel: 0,
      texto: m.nao_possui ? 'Não possui.' : [
        m.situacao ? m.situacao.charAt(0) + m.situacao.slice(1).toLowerCase() : '',
        `nº do medidor ${vazio(m.numero) ? 'não informado' : m.numero}`,
        laudo.medidores_saida
          ? `leitura na entrada ${vazio(m.leitura_entrada) ? 'não informada' : m.leitura_entrada}, na saída ${vazio(m.leitura_saida) ? 'não informada' : m.leitura_saida}`
          : `leitura ${vazio(m.leitura) ? 'não informada' : m.leitura}`,
      ].filter(Boolean).join(' · ') + '.',
    }));
    grupos.push({ amb: { numero: n, nome: 'Medidores', resumo: '', itens }, fotos: fotosMed });
  }
  return grupos;
}
function midiasDoLaudo(laudo: LaudoWebDados) {
  return midiasPorAmbiente(laudo).flatMap((x) => x.fotos);
}
/** Ambientes da galeria (só os que têm mídia), na ordem do seletor. */
const gruposGaleria = (laudo: LaudoWebDados) => midiasPorAmbiente(laudo).filter((g) => g.fotos.length);

/** Mídia pedida no link (`?m=` = início do id; laudo_pdf.link_video põe os 8 primeiros caracteres): grupo da galeria
 *  e posição nele. Procura o id exato, depois um VÍDEO que comece assim, depois qualquer mídia. Sem `m` ou sem
 *  achar: null (a página abre como antes). */
function midiaDoLink(laudo: LaudoWebDados): { grupo: number; i: number } | null {
  let m = '';
  try { m = (new URLSearchParams(window.location.search).get('m') || '').trim(); } catch { return null; }
  if (!m) return null;
  const grupos = gruposGaleria(laudo);
  const testes: ((f: FotoWeb) => boolean)[] = [(f) => f.id === m, (f) => !!f.video && !!f.id?.startsWith(m), (f) => !!f.id?.startsWith(m)];
  for (const t of testes) {
    for (let g = 0; g < grupos.length; g++) {
      const i = grupos[g].fotos.findIndex(t);
      if (i >= 0) return { grupo: g, i };
    }
  }
  return null;
}

/** Galeria "Fotos e vídeos": escolhe o ambiente, lê a descrição dos itens e vê as fotos grandes (sem recorte).
 *  `inicial`: ambiente aberto de início (link de um vídeo do PDF). */
function Galeria({ laudo, abrir, inicial }: { laudo: LaudoWebDados; abrir: AbrirFotos; inicial?: number }) {
  const grupos = gruposGaleria(laudo);
  const [sel, setSel] = useState(inicial ?? 0);
  const g = grupos[Math.min(sel, grupos.length - 1)];
  if (!g) return <div className="lw-corpo"><p className="lw-corrido">Este laudo não tem fotos.</p></div>;
  const tipo = (laudo.tipo_rotulo || laudo.tipo || '').toUpperCase();
  return (
    <div className="lw-galeria">
      <div className="lw-gal-topo">
        <label className="lw-gal-sel"><span>Ambiente</span>
          <select value={sel} onChange={(e) => setSel(Number(e.target.value))}>
            {grupos.map((x, k) => <option key={k} value={k}>{x.amb.numero} - {x.amb.nome} ({x.fotos.length})</option>)}
          </select>
        </label>
        <div className="lw-gal-nav">
          <button disabled={sel <= 0} onClick={() => setSel(sel - 1)} aria-label="Ambiente anterior"><Icone nome="voltar" tam={16} /></button>
          <button disabled={sel >= grupos.length - 1} onClick={() => setSel(sel + 1)} aria-label="Próximo ambiente"><Icone nome="avancar" tam={16} /></button>
        </div>
      </div>
      {/* número e nome do ambiente, e nº dos itens, na cor do ambiente (igual ao laudo) */}
      <h3 className="lw-gal-amb" style={{ color: corDoAmbiente(g.amb, laudo) }}>{g.amb.numero} - {g.amb.nome}</h3>
      <div className="lw-gal-itens" style={{ '--numero': corDoAmbiente(g.amb, laudo) } as CSSProperties}>
        {g.amb.itens.map((it, k) => (
          <p key={k}><b>{it.numero}</b> - {it.nome}: {ehItemSaida(it) ? (it.atual || it.anterior || '') : (it as ItemLaudoWeb).texto}</p>
        ))}
      </div>
      <div className="lw-gal-grade">
        {g.fotos.map((f, k) => (
          <figure key={`${f.id}-${k}`}>
            <button type="button" onClick={() => abrir(g.fotos, k)} aria-label={`Abrir ${f.video ? 'vídeo' : 'foto'} ${f.item} ${f.nome}`}>
              <div className={`lw-img${f.video ? ' lw-video' : ''}`}>
                <MidiaDaFoto f={f} />
              </div>
            </button>
            <figcaption><b>{f.item ? `${f.item} - ` : ''}{(f.nome || '').toUpperCase()}</b><span>{f.video ? `${rotuloVideo(f)} · ` : ''}{(f.rotulo || tipo)}</span></figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

/** Expiração (ms) do token da URL assinada do Storage (`?token=<jwt>`); null = não dá para saber. */
function expiraEm(url: string): number | null {
  try {
    const t = new URL(url).searchParams.get('token');
    const p = t?.split('.')[1];
    if (!p) return null;
    const j = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof j.exp === 'number' ? j.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Procura o vídeo de mesmo id no laudo (re)carregado. */
function acharVideo(dados: unknown, id: string): string | null {
  if (!dados || typeof dados !== 'object') return null;
  if (Array.isArray(dados)) {
    for (const x of dados) { const u = acharVideo(x, id); if (u) return u; }
    return null;
  }
  const o = dados as Record<string, unknown>;
  if (o.id === id && o.video && typeof o.url === 'string') return o.url;
  for (const v of Object.values(o)) { if (v && typeof v === 'object') { const u = acharVideo(v, id); if (u) return u; } }
  return null;
}

/** URL do vídeo no clique: a que veio, se ainda vale por mais de 1 min; senão a do laudo buscado de novo. */
async function urlDoVideoAgora(f: FotoWeb, renovar?: () => Promise<LaudoWebDados>): Promise<string> {
  const exp = f.url ? expiraEm(f.url) : null;
  if (f.url && (exp === null || exp - Date.now() > 60_000)) return f.url;
  if (!renovar) {
    if (f.url) return f.url;
    throw new Error('Vídeo indisponível.');
  }
  const u = acharVideo(await renovar(), f.id);
  if (!u) throw new Error('Não foi possível abrir o vídeo agora. Atualize a página.');
  return u;
}

/** Poster do vídeo: a miniatura `.mini.jpg`; quando ela não existe o servidor manda a URL do próprio vídeo — aí não. */
const posterDoVideo = (f: FotoWeb) => (f.mini && f.mini !== f.url && !/\.mp4(\?|$)/i.test(f.mini) ? f.mini : null);

/** Foto (ou vídeo) inteira no quadro 4:3, sem cortar, com a data e a hora em branco SOBRE a imagem (marca d'água),
 *  no canto inferior direito da área real da foto — o carimbo acompanha a borda da foto, não a do quadro (foto em pé
 *  deixa faixas dos lados; deitada, em cima e embaixo). */
function MidiaDaFoto({ f, pequena }: { f: FotoWeb; pequena?: boolean }) {
  const [prop, setProp] = useState<number | null>(null);
  const medir = (w: number, h: number) => { if (w > 0 && h > 0) setProp(w / h); };
  let midia: ReactNode;
  if (f.video) {
    const poster = posterDoVideo(f);
    midia = (
      <>
        {/* só o poster (a miniatura `.mini.jpg`) ou um quadro escuro: o vídeo baixa ao abrir no visualizador (egress) */}
        {!f.url ? <span className="indisp">vídeo indisponível</span>
          : poster ? <img src={poster} alt="" loading="lazy" onLoad={(e) => medir(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          : <span className="lw-video-vazio" aria-hidden="true" />}
        <span className="lw-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span>
      </>
    );
  } else if (f.mini || f.url) {
    midia = <img src={f.mini || f.url!} alt="" loading="lazy" onLoad={(e) => medir(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} onError={(e) => { if (f.url && e.currentTarget.src !== f.url) e.currentTarget.src = f.url; }} />;
  } else {
    return <span className="indisp">{pequena ? 'indisponível' : 'foto indisponível'}</span>;
  }
  const Q = 4 / 3;
  let dx = 0, dy = 0;
  if (prop) { if (prop > Q) dy = (100 - (Q / prop) * 100) / 2; else dx = (100 - (prop / Q) * 100) / 2; }
  return (
    <>
      {midia}
      {f.data_hora && (
        <span className={`lw-carimbo${pequena ? ' p' : ''}`} style={{ right: `calc(${dx.toFixed(2)}% + ${pequena ? 4 : 6}px)`, bottom: `calc(${dy.toFixed(2)}% + ${pequena ? 3 : 5}px)`, opacity: prop ? 1 : 0 }}>{f.data_hora}</span>
      )}
    </>
  );
}

function legendaCurta(f: FotoWeb) {
  return [f.rotulo, f.item ? `${f.item} ${f.nome}` : f.nome || f.legenda, f.data_hora].filter(Boolean).join(' · ');
}

/** `inicioAnteriores`: a partir desse índice as fotos são da vistoria anterior (somem na versão "só reparos"). */
function GradeFotos({ fotos, ambiente, tipo, abrir, inicioAnteriores, rotuloAnterior }: { fotos: FotoWeb[]; ambiente: string; tipo: string; abrir: AbrirFotos; inicioAnteriores?: number; rotuloAnterior?: string }) {
  // Versão "Entrada × Saída, lado a lado" (Tiago, 26/11/2026): a mesma grade, reordenada só pelo CSS (order) em pares:
  // a k-ésima foto da vistoria anterior à esquerda e a k-ésima desta vistoria à direita. Lado sem foto: quadro
  // tracejado, que só aparece nessa versão. Nas outras versões a ordem é a de sempre.
  const ini = inicioAnteriores ?? fotos.length;
  const nAtu = ini, nAnt = fotos.length - ini;
  const parear = nAnt > 0;
  const ordem = (k: number) => (k < ini ? 2 * k + 1 : 2 * (k - ini));
  const vazios: { ordem: number; texto: string }[] = [];
  if (parear) {
    for (let k = nAnt; k < nAtu; k++) vazios.push({ ordem: 2 * k, texto: `SEM FOTO NA ${(rotuloAnterior ?? 'Entrada').toUpperCase()}` });
    for (let k = nAtu; k < nAnt; k++) vazios.push({ ordem: 2 * k + 1, texto: `SEM FOTO NA ${tipo.toUpperCase()}` });
  }
  return (
    <div className="lw-fotos" data-pares={parear ? '' : undefined}>
      {vazios.map((v) => (
        <figure key={`vazio-${v.ordem}`} className="lw-foto lw-foto-vazia" style={{ margin: 0, ['--par' as string]: v.ordem }} aria-hidden="true">
          <div className="lw-img"><span className="lw-falta">{v.texto}</span></div>
        </figure>
      ))}
      {fotos.map((f, k) => {
        const rot = (f.rotulo || tipo).toUpperCase();
        return (
          <figure key={`${f.id}-${k}`} className="lw-foto" data-seq={f.seq ? String(f.seq).padStart(4, '0') : undefined} style={{ margin: 0, ...(parear ? { ['--par' as string]: ordem(k) } : {}) }} data-anterior={inicioAnteriores !== undefined && k >= inicioAnteriores ? '' : undefined}>
            <button type="button" onClick={() => abrir(fotos, k)} aria-label={`Abrir ${f.video ? 'vídeo' : 'foto'} ${f.seq ? `#${String(f.seq).padStart(4, '0')} ` : ''}${f.nome}`}>
              <div className={`lw-img${f.video ? ' lw-video' : ''}`}>
                <MidiaDaFoto f={f} />
              </div>
            </button>
            <figcaption className="lw-leg">
              <span className="l">{f.seq ? <span className="lw-seqleg">#{String(f.seq).padStart(4, '0')}</span> : null}{f.video ? <span className="lw-seqleg">{rotuloVideo(f)}</span> : null}<b>{rot}</b> {f.item ? `${f.item} ` : ''}{f.nome || ambiente}</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function GradeMini({ fotos, abrir }: { fotos: FotoWeb[]; abrir: AbrirFotos }) {
  return (
    <div className="lw-mini">
      {fotos.map((f, k) => (
        <figure key={k} className="lw-foto" style={{ margin: 0 }}>
          {f.falta ? (
            <div className="lw-img"><span className="lw-falta">FOTO NÃO ENVIADA</span></div>
          ) : (
            <button type="button" onClick={() => abrir(fotos, k)} aria-label={`Abrir foto ${f.legenda ?? ''}`}>
              <div className="lw-img">
                <MidiaDaFoto f={f} pequena />
              </div>
            </button>
          )}
          <figcaption className="lw-leg"><span className="l">{f.seq && !f.falta ? <span className="lw-seqleg">#{String(f.seq).padStart(4, '0')}</span> : null}{f.legenda}</span></figcaption>
        </figure>
      ))}
    </div>
  );
}

function LinhaSelo({ s }: { s: SeloWeb }) {
  return (
    <div className="lw-selo" style={{ '--cor': s.cor } as CSSProperties}>
      {s.selo && <span className="lw-selo-rot" style={{ color: s.cor }}>{s.selo}</span>}
      <span className="t" dangerouslySetInnerHTML={html(s.texto_html)} />
    </div>
  );
}

/** Clique no código da foto na sugestão de reparos (#0660): rola até a foto e destaca por uns segundos. */
function irParaFoto(codigo: string) {
  const n = codigo.replace(/\D/g, '').padStart(4, '0');
  const alvos = [...document.querySelectorAll<HTMLElement>(`.lw-foto[data-seq="${n}"]`)].filter((e) => e.offsetParent !== null);
  const el = alvos[0];
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('lw-foto-alvo');
  void el.offsetWidth;
  el.classList.add('lw-foto-alvo');
  setTimeout(() => el.classList.remove('lw-foto-alvo'), 3500);
}

function Reparos({ laudo }: { laudo: LaudoWebDados }) {
  const reparos = laudo.reparos ?? [];
  return (
    <section className="lw-ambiente lw-sec-reparos" style={{ marginTop: 22 }}>
      {/* sem o "!" na frente; título e reparo em vermelho e negrito (Tiago, 01/12/2026) */}
      <BarraAmbiente numero="" nome="Sugestão de reparos" resumo={laudo.reparos_resumo} cor="#B42318" />
      <p className="lw-nota">Defeitos constatados nesta vistoria, com o reparo indicado para cada um. Ficam registrados para evitar cobranças indevidas no futuro.</p>
      {reparos.length === 0 ? (
        <LinhaSelo s={{ selo: 'OK', cor: '#2F9E44', texto_html: '<b>Nenhum defeito constatado.</b> Todos os itens foram verificados nesta vistoria.' }} />
      ) : (
        // ambiente e item numa coluna só (LOCAL): colunas estreitas separadas quebravam as palavras ("Calç ada")
        <table className="lw-tab lw-reparos">
          <colgroup><col className="c-num" /><col className="c-local" /><col className="c-def" /><col className="c-rep" /><col className="c-fot" /></colgroup>
          <thead><tr><th>Nº</th><th>LOCAL</th><th>DEFEITO CONSTATADO</th><th className="lw-rep-txt">REPARO SUGERIDO</th><th>FOTOS</th></tr></thead>
          <tbody>
            {reparos.map((r, k) => (
              <tr key={k}>
                <td><span className="lw-num">{r.numero}</span></td>
                <td className="f" data-r="Local"><span className="lw-rep-amb">{r.ambiente}</span><span className="lw-rep-item">{r.item}</span></td>
                <td data-r="Defeito constatado">{inicial(r.defeito)}</td>
                <td data-r="Reparo sugerido" className="lw-rep-txt">{inicial(r.reparo)}</td>
                <td data-r="Fotos"><span className="lw-rep-fotos">{r.fotos.length ? r.fotos.map((x) => <button key={x} type="button" className="lw-rep-cod" title="Ir até esta foto" onClick={() => irParaFoto(x)}>{x}</button>) : '—'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Primeira letra maiúscula (o defeito vem do meio do texto do item). */
const inicial = (t: string) => (t && t[0] !== t[0].toUpperCase() ? t[0].toUpperCase() + t.slice(1) : t);

/** Nº/leitura do medidor; vazio = "não informado" discreto (não em caixa alta e monoespaçado). */
function ValorMed({ v }: { v?: string | null }) {
  const t = String(v ?? '').trim();
  if (/^sem acesso/i.test(t)) return <span style={{ fontFamily: 'inherit', fontWeight: 600 }}>{t}</span>; // motivo do vistoriador
  if (t && !/^NÃO INFORMAD/i.test(t)) return <>{t}</>;
  return <span className="lw-ni">{/A$/i.test(t) ? 'não informada' : 'não informado'}</span>;
}

function Medidores({ laudo }: { laudo: LaudoWebDados }) {
  const saida = !!laudo.medidores_saida;
  const cor = (m: LaudoWebDados['medidores'][number]) => (m.ligado == null ? 'var(--cinza)' : m.ligado ? 'var(--verde)' : 'var(--laranja)');
  return (
    <table className="lw-tab lw-semlinha">
      <thead>
        <tr><th>MEDIDOR</th><th>SITUAÇÃO</th><th>Nº DO MEDIDOR</th>{saida ? <><th>LEITURA ENTRADA</th><th>LEITURA SAÍDA</th><th>CONSUMO</th></> : <th>ÚLTIMA LEITURA</th>}</tr>
      </thead>
      <tbody>
        {laudo.medidores.map((m) => (
          <tr key={m.tipo}>
            <td className="f" style={{ textTransform: 'uppercase', fontWeight: 900 }}>{m.tipo}</td>
            {m.nao_possui ? (
              <td data-r="Situação" style={{ fontWeight: 900, color: 'var(--cinza)' }} colSpan={saida ? 5 : 3}>NÃO POSSUI</td>
            ) : (
              <>
                <td data-r="Situação" style={{ fontWeight: 900, color: cor(m) }}>{m.situacao}</td>
                <td data-r="Nº do medidor" className="mono"><ValorMed v={m.numero} /></td>
                {saida ? (
                  <>
                    <td data-r="Leitura entrada" className="mono"><ValorMed v={m.leitura_entrada} /></td>
                    <td data-r="Leitura saída" className="mono"><ValorMed v={m.leitura_saida} /></td>
                    <td data-r="Consumo" className="mono">{m.consumo}</td>
                  </>
                ) : <td data-r="Última leitura" className="mono"><ValorMed v={m.leitura} /></td>}
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------- página externa /l/:token

/** Página externa do laudo (link `fotos`): documento + "Baixar PDF" + "Imprimir". `alternativa` aparece se o
 *  gerador do laudo não responder (a página antiga de fotos continua funcionando). */
export default function LaudoWebPublico({ token, alternativa }: { token: string; alternativa?: ReactNode }) {
  const alvo: Alvo = { token };
  const [estado, setEstado] = useState<{ laudo?: LaudoWebDados; pdf?: PdfLaudo | null; erro?: unknown }>({});
  useEffect(() => {
    let vivo = true;
    carregarLaudoWeb({ token }).then((r) => vivo && setEstado({ laudo: r.laudo, pdf: r.pdf }), (erro) => vivo && setEstado({ erro }));
    return () => {
      vivo = false;
    };
  }, [token]);
  useEffect(() => {
    if (estado.laudo) document.title = nomeDoArquivoLaudo(estado.laudo);
  }, [estado.laudo]);
  if (estado.erro) return alternativa ? <>{alternativa}</> : <div style={{ padding: 16 }}><div className="aviso aviso-erro"><Icone nome="alerta" /><span>{mensagemErro(estado.erro)}</span></div></div>;
  if (!estado.laudo) return <Carregando texto="Abrindo o laudo…" />;
  return (
    <div className="lw-pagina">
      <BarraLaudo alvo={alvo} comReparos={estado.laudo.layout === 'saida'} laudo={estado.laudo} pdfPronto={estado.pdf} />
      <LaudoWeb laudo={estado.laudo} renovar={() => carregarLaudoWeb({ token }).then((r) => r.laudo)} />
    </div>
  );
}

/** "Locatário · CPF ***.456.789-**": o papel em destaque (LOCADOR, LOCATÁRIO, FIADOR…, pedido do Tiago em
 *  30/10/2026) e o documento discreto ao lado. */
function PapelAssinatura({ linha }: { linha?: string | null }) {
  const [papel, ...resto] = String(linha ?? '').split(' · ');
  return (
    <div className="lw-ass-papel">
      {/* "p.p. Fulano" (por procuração) fica como foi escrito, sem caixa alta */}
      <b className={`lw-ass-papel-nome${/^p\.p\./i.test(papel) ? ' lw-ass-pp' : ''}`}>{papel}</b>
      {resto.length > 0 && <span> · {resto.join(' · ')}</span>}
    </div>
  );
}

/** Imprimir (reserva do PDF): carrega antes as fotos ainda "lazy", senão sairiam em branco no papel. */
/** Folha final ASSINATURAS (mesmo conteúdo da última página do PDF), sem molduras nem fundos: título, referência,
 *  declaração, grupos LOCADOR / LOCATÁRIO / OUTRAS PARTES em duas colunas e o rodapé das assinaturas digitais. */
function Assinaturas({ a }: { a: AssinaturasWeb }) {
  const bloco = (b: BlocoAssinaturaWeb, k: number) => (
    <div key={k} className="lw-ass-bloco">
      {b.tracos && b.tracos.length > 0 && (
        <svg className="lw-ass-desenho" viewBox="0 0 300 100" aria-label={`Assinatura de ${b.nome}`} role="img">
          {b.tracos.map((t, i) => <polyline key={i} points={t.map(([x, y]) => `${(x * 300).toFixed(1)},${(y * 100).toFixed(1)}`).join(' ')} />)}
        </svg>
      )}
      <div className="lw-ass-linha" />
      {b.em_branco ? (
        <div className="lw-ass-branco">
          <span>Nome: <i /></span>
          <span>CPF: <i /></span>
          <span>Locador · Locatário · Outro: <i /></span>
        </div>
      ) : <>
        {b.nome && <div className="lw-ass-nome">{b.nome}</div>}
        <PapelAssinatura linha={b.linha} />
      </>}
      {b.assinado && <div className="lw-ass-ok">✓ Assinado digitalmente em {b.assinado}</div>}
    </div>
  );
  return (
    <section className="lw-assinaturas" aria-label="Assinaturas">
      <h2 className="lw-ass-titulo">{a.titulo || 'ASSINATURAS'}</h2>
      {a.subtitulo && <p className="lw-ass-sub">{a.subtitulo}</p>}
      {a.declaracao && <p className="lw-ass-decl">{a.declaracao}</p>}
      {a.grupos.map((g) => {
        const partes: ReactNode[] = [];
        let soltos: BlocoAssinaturaWeb[] = [];
        const fechar = () => {
          if (soltos.length) partes.push(<div key={`p${partes.length}`} className="lw-ass-grade">{soltos.map(bloco)}</div>);
          soltos = [];
        };
        g.itens.forEach((it) => {
          if (it.tipo === 'empresa') {
            fechar();
            partes.push(
              <div key={`e${partes.length}`} className="lw-ass-empresa">
                <div className="lw-ass-nome">{it.titulo}</div>
                <div className="lw-ass-papel">{it.texto}</div>
                {it.assinado && <div className="lw-ass-ok">✓ Assinado digitalmente em {it.assinado}</div>}
                <div className="lw-ass-grade">{it.socios.map(bloco)}</div>
              </div>,
            );
          } else soltos.push(it);
        });
        fechar();
        return (
          <div key={g.titulo || 'branco'} className={`lw-ass-grupo${(g as { em_branco?: boolean }).em_branco ? ' lw-ass-folha-branca' : ''}`}>
            {g.titulo && <div className="lw-ass-cab">{g.titulo}</div>}
            {partes}
          </div>
        );
      })}
      {a.rodape && <p className="lw-ass-rodape">{a.rodape}</p>}
    </section>
  );
}

async function imprimir() {
  const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.lw img'));
  imgs.forEach((i) => { i.loading = 'eager'; });
  const pendentes = imgs.filter((i) => !i.complete).map((i) => new Promise((ok) => { i.addEventListener('load', ok, { once: true }); i.addEventListener('error', ok, { once: true }); }));
  await Promise.race([Promise.all(pendentes), new Promise((ok) => setTimeout(ok, 8000))]);
  window.print();
}

/** Barra de ações do laudo: Baixar PDF (gera na função, ou reaproveita) e Imprimir (reserva). Versões do PDF:
 *  completo ou sem fotos (todos os tipos); só reparos com/sem fotos (saída e revistoria: `comReparos`). */
/** Antes de gerar/imprimir (painel: "Partes para assinatura"): null = cancelou; 'mudou' = as partes mudaram (o PDF sai
 *  novo e a tela do laudo é recarregada antes de imprimir); 'seguir' = nada mudou. */
export type PrepararLaudo = (acao: 'pdf' | 'imprimir') => Promise<'seguir' | 'mudou' | 'sem_assinaturas' | null>;

export function BarraLaudo({ alvo, antes, comReparos, preparar, aposMudar, laudo, pdfPronto, antesDeSair }: { alvo: Alvo; antes?: ReactNode; comReparos?: boolean; preparar?: PrepararLaudo; /** Painel: roda antes de imprimir ou baixar (avaliação do vistoriador). Nunca impede o laudo de sair. */ antesDeSair?: () => Promise<void>; aposMudar?: () => Promise<void>; laudo?: LaudoWebDados; pdfPronto?: PdfLaudo | null }) {
  const aviso = useAviso();
  // PDF oficial já pronto (pré-gerado no servidor e conferido pelo hash quando a página abriu): o clique só baixa.
  // A URL assinada vale 1 h; depois de 50 min com a página aberta, pede de novo.
  const [prontoEm] = useState(() => Date.now());
  const pronto = pdfPronto?.url && Date.now() - prontoEm < 50 * 60_000 ? pdfPronto : null;
  // sugestão de reparos (seção da entrada/constatação): some da tela, da impressão e do PDF
  // só a equipe escolhe (no link público quem abre vê o laudo como foi liberado)
  // Entrada/constatação: SUGESTÃO DE REPAROS; saída: REPAROS POR RESPONSÁVEL (Tiago, 26/11/2026). Mesma opção.
  const temReparos = !alvo.token && !!laudo && (laudo.layout !== 'saida' || !!laudo.reparos_resp?.length);
  // Opcional (Tiago, 01/12/2026): começa desmarcada; a imobiliária pede se quiser. Ligada na personalização, começa marcada.
  const padraoRep = laudo?.mostrar_reparos === true;
  const saidaL = laudo?.layout === 'saida';
  const [comRep, setComRep] = useState(padraoRep);
  useEffect(() => setComRep(padraoRep), [padraoRep]);
  useEffect(() => {
    document.body.classList.toggle('lw-sem-reparos', !comRep);
    return () => document.body.classList.remove('lw-sem-reparos');
  }, [comRep]);
  const [gerando, setGerando] = useState(false);
  const [faltaram, setFaltaram] = useState(0);
  const [variante, setVariante] = useState<VariantePdf>('completo');
  const [comAss, setComAss] = useState(true);
  // Assinaturas automáticas da Renova e do(s) vistoriador(es) (Tiago 16/11/2026): ligadas por padrão; a equipe
  // Renova desliga por laudo. Desde 03/12/2026 a imobiliária também escolhe, nos laudos dela. Só no painel (no link
  // público o laudo sai como foi configurado). O banco decide quem pode (rv_pode_assinaturas_laudo).
  const [assAuto, setAssAuto] = useState<{ renova: boolean; vistoriador: boolean } | null>(null);
  const [salvandoAss, setSalvandoAss] = useState(false);
  const vistoriaDoAlvo = alvo.vistoriaId;
  useEffect(() => {
    if (!vistoriaDoAlvo) return;
    let vivo = true;
    assinaturasDoLaudo(vistoriaDoAlvo).then((r) => { if (vivo) setAssAuto(r); }).catch(() => {});
    return () => { vivo = false; };
  }, [vistoriaDoAlvo]);
  async function mudarAssAuto(novo: { renova: boolean; vistoriador: boolean }) {
    if (!vistoriaDoAlvo) return;
    setSalvandoAss(true);
    try {
      setAssAuto(await alterarAssinaturasDoLaudo(vistoriaDoAlvo, novo));
      await aposMudar?.();
    } catch (e) {
      aviso(e instanceof Error ? e.message : 'Não foi possível mudar as assinaturas.', true);
    } finally {
      setSalvandoAss(false);
    }
  }
  // sem assinaturas: a folha ASSINATURAS some da tela (e da impressão) e do PDF
  useEffect(() => {
    document.body.classList.toggle('lw-sem-assinaturas', !comAss);
    return () => document.body.classList.remove('lw-sem-assinaturas');
  }, [comAss]);
  // A versão escolhida vale também para a tela e o Imprimir (laudoWeb.css: sem fotos; só reparos sem a entrada).
  async function imprimirComPartes() {
    await antesDeSair?.().catch(() => {});
    const r = preparar && comAss ? await preparar('imprimir') : 'seguir';
    if (!r) return;
    if (r === 'sem_assinaturas') {   // a pessoa disse que este laudo não precisa das assinaturas: sai sem a folha
      setComAss(false);
      document.body.classList.add('lw-sem-assinaturas');
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    }
    if (r === 'mudou' && aposMudar) {
      try {
        await aposMudar();
      } catch (e) {
        return aviso(mensagemErro(e), true);
      }
    }
    await imprimir();
  }
  async function pdf(forcar = false, comPartes = false) {
    if (comPartes) await antesDeSair?.().catch(() => {});
    let ass = comAss;
    if (comPartes && preparar && comAss) {
      const r = await preparar('pdf');
      if (!r) return;
      if (r === 'sem_assinaturas') { ass = false; setComAss(false); }
      if (r === 'mudou') {
        forcar = true;
        aposMudar?.().catch(() => {});
      }
    }
    // Entrada em duas vias (AE Patrimônio, 02/12/2026): o "completo" baixa as duas versões de uma vez, cada uma só com
    // as partes do seu lado, para o locador e o locatário assinarem separados.
    if (laudo?.duas_vias && variante === 'completo' && ass) {
      setGerando(true);
      try {
        for (const v of ['versao_locador', 'versao_locatario'] as const) {
          const r = await pdfDoLaudo(alvo, forcar, v, true, temReparos && comRep !== padraoRep ? comRep : undefined);
          setFaltaram(Math.max(0, Number(r.fotos_falharam) || 0));
          baixar(r.url);
          await new Promise((ok) => setTimeout(ok, 1200));   // o navegador não descarta o 2º download
        }
        aviso('Baixadas as duas vias: versão locador e versão locatário.');
      } catch (e) {
        aviso(mensagemErro(e), true);
      } finally {
        setGerando(false);
      }
      return;
    }
    // "Salvar como" do Windows (Chrome/Edge): pergunta a pasta antes de gerar; nos outros navegadores baixa como sempre.
    const usarPronto = !forcar && pronto && variante === 'completo' && ass && (comRep === padraoRep || !temReparos);
    const destino = await escolherOnde(nomeDoLink(usarPronto ? pronto?.url : null) || (laudo ? nomeDoArquivoLaudo(laudo) : '') || `Laudo ${laudo?.codigo ?? ''}`, TIPO_PDF);
    if (destino === 'cancelou') return;
    const entregar = async (url: string) => {
      if (destino) { await gravarEm(destino, url); aviso('PDF salvo na pasta escolhida.'); } else baixar(url);
    };
    if (usarPronto && pronto) {
      try { await entregar(pronto.url); } catch (e) { aviso(mensagemErro(e), true); }
      return;
    }
    setGerando(true);
    try {
      const r = await pdfDoLaudo(alvo, forcar, variante, ass, temReparos && comRep !== padraoRep ? comRep : undefined);
      setFaltaram(Math.max(0, Number(r.fotos_falharam) || 0));
      await entregar(r.url);
      if (r.aviso) aviso(r.aviso, true);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setGerando(false);
    }
  }
  // menu Opções: fecha ao clicar fora ou com Esc
  const opcRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const fora = (e: MouseEvent) => { const d = opcRef.current; if (d?.open && !d.contains(e.target as Node)) d.open = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && opcRef.current?.open) opcRef.current.open = false; };
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, []);
  const resumoOpc = [comAss ? 'com assinaturas' : 'sem assinaturas', temReparos ? (comRep ? 'com reparos' : 'sem reparos') : ''].filter(Boolean).join(' · ');
  return (
    <div className="lw-barra nao-imprimir">
      {antes}
      <div className="lw-barra-grupo">
        <select className="entrada" style={{ width: 'auto' }} aria-label="Versão do laudo" value={variante} data-variante={variante}
          onChange={(e) => setVariante(e.target.value as VariantePdf)} disabled={gerando}>
          <option value="completo">{laudo?.duas_vias ? 'Completo, com fotos (duas vias: locador e locatário)' : 'Completo, com fotos'}</option>
          {laudo?.duas_vias && <option value="versao_locador">Só a versão locador</option>}
          {laudo?.duas_vias && <option value="versao_locatario">Só a versão locatário</option>}
          <option value="sem_fotos">Completo, sem fotos</option>
          {comReparos && <option value="reparo">Só reparos, com fotos</option>}
          {comReparos && <option value="reparo_sem_fotos">Só reparos, sem fotos</option>}
          {/* Relação de pendências (01/12/2026): lista simples por ambiente, para entregar ao prestador. */}
          {comReparos && <option value="pendencias">Relação de pendências (para o prestador)</option>}
          {comReparos && <option value="comparativo">{`${(laudo?.rotulo_anterior ?? 'Entrada')} × ${laudo?.tipo_rotulo ?? 'Saída'}, lado a lado`}</option>}
          {/* Parecer comparativo (30/11/2026): só na saída. Só os apontamentos, com classificação, responsável e providência. */}
          {comReparos && (laudo?.rotulo_anterior ?? 'Entrada') === 'Entrada' && <option value="parecer">Parecer comparativo, com fotos</option>}
          {comReparos && (laudo?.rotulo_anterior ?? 'Entrada') === 'Entrada' && <option value="parecer_sem_fotos">Parecer comparativo, sem fotos</option>}
        </select>
        {/* As opções ficam num menu só (Tiago, 17/11/2026): a barra mostra a versão, as opções e os dois botões. */}
        <details className="lw-opc" ref={opcRef}>
          <summary className="btn"><Icone nome="engrenagem" />Opções<span className="lw-opc-n">{resumoOpc}</span></summary>
          <div className="lw-opc-painel">
            <div className="lw-opc-tit">Assinaturas</div>
            <label className="lw-opc-linha">
              <input type="checkbox" checked={comAss} onChange={(e) => setComAss(e.target.checked)} disabled={gerando} />
              <span><b>Folha de assinaturas</b><small>Locador, locatário e demais partes</small></span>
            </label>
            {comAss && assAuto && (
              <>
                <label className="lw-opc-linha">
                  <input type="checkbox" checked={assAuto.renova} onChange={(e) => mudarAssAuto({ ...assAuto, renova: e.target.checked })} disabled={gerando || salvandoAss} />
                  <span><b>Assinatura da Renova</b><small>A Renova assina sozinha, na liberação</small></span>
                </label>
                <label className="lw-opc-linha">
                  <input type="checkbox" checked={assAuto.vistoriador} onChange={(e) => mudarAssAuto({ ...assAuto, vistoriador: e.target.checked })} disabled={gerando || salvandoAss} />
                  <span><b>Assinatura do vistoriador</b><small>Assina sozinho, ao concluir no app</small></span>
                </label>
              </>
            )}
            {temReparos && (
              <>
                <div className="lw-opc-tit">Conteúdo</div>
                <label className="lw-opc-linha">
                  <input type="checkbox" checked={comRep} onChange={(e) => setComRep(e.target.checked)} disabled={gerando} />
                  <span><b>{saidaL ? 'Reparos por responsável' : 'Sugestão de reparos'}</b><small>{saidaL ? 'Opcional. Lista no fim: locatário, locador e desgaste natural' : 'Opcional. Marque para incluir a lista de reparos no fim'}</small></span>
                </label>
              </>
            )}
          </div>
        </details>
      </div>
      <span className="cresce suave pequeno">
        {gerando ? 'Preparando o PDF…' : faltaram > 0 ? (
          <span style={{ color: 'var(--pendente, #b42318)' }} role="alert">
            {faltaram === 1 ? '1 foto não pôde entrar no PDF' : `${faltaram} fotos não puderam entrar no PDF`} ·{' '}
            <button className="btn btn-p" onClick={() => pdf(true)}>Gerar de novo</button>
          </span>
        ) : ''}
      </span>
      <button className="btn" onClick={imprimirComPartes}><Icone nome="imprimir" />Imprimir</button>
      <button className="btn btn-primario" disabled={gerando} onClick={() => pdf(false, true)}><Icone nome="baixo" />{gerando ? 'Gerando…' : 'Baixar PDF'}</button>
    </div>
  );
}

/** Figura pequena de uma dica do quadro "Dicas para uma locação tranquila" (traço fino, cor de destaque). */
function IconeDica({ nome }: { nome: string }) {
  return (
    <svg className="lw-dica-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {(ICONES_DICAS[nome] ?? ICONES_DICAS.certo).map((f, i) => (f[0] === 'l' ? <line key={i} x1={f[1]} y1={f[2]} x2={f[3]} y2={f[4]} />
        : f[0] === 'c' ? <circle key={i} cx={f[1]} cy={f[2]} r={f[3]} />
          : f[0] === 'r' ? <rect key={i} x={f[1]} y={f[2]} width={f[3]} height={f[4]} rx={1.2} />
            : <path key={i} d={`M${f[1].map((q) => q.join(',')).join('L')}${f[2] ? 'Z' : ''}`} />))}
    </svg>
  );
}

/** Termo do glossário → [barras cheias, total] da figura de nível (igual a nivel_do_termo em tools/laudo_pdf.py). */
function nivelDoTermo(termo: string): [number, number] | null {
  const t = String(termo ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (t.includes('pintura')) return t.includes('nova') ? [3, 3] : t.includes('bom') ? [2, 3] : (t.includes('velha') || t.includes('usada')) ? [1, 3] : null;
  return t.startsWith('nov') ? [4, 4] : t.includes('bom estado') ? [3, 4] : t.includes('desgaste') ? [2, 4] : t.includes('danificad') ? [1, 4] : null;
}
/** Glossário em destaque, no visual das "Dicas para uma locação tranquila" (Tiago, 28/11/2026): figura de nível por termo. */
function Glossario({ itens, titulo = 'GLOSSÁRIO: O QUE CADA TERMO SIGNIFICA' }: { itens: [string, string][]; titulo?: string }) {
  let a = itens.filter(([t]) => t.toLowerCase().includes('pintura'));
  let b = itens.filter((x) => !a.includes(x));
  if (!a.length || !b.length) { const m = Math.ceil(itens.length / 2); a = itens.slice(0, m); b = itens.slice(m); }
  const linha = ([t, d]: [string, string]) => {
    const nv = nivelDoTermo(t);
    return (
      <div key={t}>
        {nv ? (
          <svg className="lw-dica-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            {Array.from({ length: nv[1] }, (_, k) => {
              const vao = 2.2, larg = (24 - vao * (nv[1] - 1)) / nv[1], alt = 20 * (0.35 + (0.65 * (k + 1)) / nv[1]);
              return <rect key={k} x={k * (larg + vao)} y={22 - alt} width={larg} height={alt} rx={1.4} fill={k < nv[0] ? 'currentColor' : '#D4D9E1'} />;
            })}
          </svg>
        ) : <IconeDica nome="certo" />}
        <span><b>{t}:</b> {d}</span>
      </div>
    );
  };
  return (
    <section className="lw-cuide" aria-label="Glossário">
      <div className="lw-cuide-tit">{titulo}</div>
      <div className="lw-cuidados lw-glos2"><div className="lw-glos-col">{a.map(linha)}</div><div className="lw-glos-col">{b.map(linha)}</div></div>
    </section>
  );
}
