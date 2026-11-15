import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { dados } from '../dados';
import type { Apontamento, ItemLaudo, RespostaSituacao, SugestaoContestacao } from '../dados/tipos';
import { miniaturaNoServidor } from '../dados/snapshot';
import { rotuloResposta } from '../util';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Visualizador, useAviso, useCarregar, type FotoVer } from '../ui/comum';
import { ROTULO_PAPEL, dataHoraBr, formatarDocumento, mensagemErro } from '../util';
import { SIT_CONTESTACAO } from '../ui/Selos';
import { LaudoContestacao } from '../ui/LaudoContestacao';

// Motivos para a equipe Renova editar o texto que a pessoa escreveu (Tiago, 03/11/2026).
const MOTIVOS_EDICAO = ['Correção de português', 'Conteúdo indevido / ofensivo', 'Dados pessoais expostos', 'Outro'];

// Cada resposta promete só o que acontece ao gravar (rv_responder_apontamento_v2).
// Termos da contestação (Tiago 12/11/2026): Procede, Não procede e Manutenção. "Procede" tem dois caminhos:
// corrigir o texto agora ('corrigido') ou pedir revistoria ('revistoria').
type Grupo = 'procede' | 'nao' | 'manutencao';
// Cores e ícones (Tiago 15/11/2026): Procede verde com joinha; Não procede vermelho com joinha para baixo; Manutenção
// azul com ferramenta. A contestação é um laudo à parte: NENHUMA resposta mexe no texto da vistoria.
const GRUPOS: { k: Grupo; t: string; d: string; icone: string; selo: string }[] = [
  { k: 'procede', t: 'Procede', d: 'A pessoa tem razão. A resposta fica no laudo de contestação; o laudo da vistoria não muda.', icone: 'joinha', selo: 'selo-verde' },
  { k: 'nao', t: 'Não procede', d: 'O laudo da vistoria já descreve o item corretamente.', icone: 'joinha_baixo', selo: 'selo-vermelho' },
  { k: 'manutencao', t: 'Manutenção', d: 'O apontamento é de manutenção, responsabilidade do locador.', icone: 'ferramenta', selo: 'selo-azul' },
];
const grupoDe = (s: RespostaSituacao | null): Grupo | null =>
  s === 'corrigido' || s === 'revistoria' ? 'procede' : s === 'mantido' ? 'nao' : s === 'manutencao' ? 'manutencao' : null;
const DESC_PROCEDE: Record<'corrigido' | 'revistoria', string> = {
  corrigido: 'Só a resposta é gravada. O laudo da vistoria fica como está.',
  revistoria: 'Abre um pedido para o vistoriador refazer este item no app (aparece na revisão). Se precisar voltar ao imóvel, agende a revistoria.',
};

export default function Contestacao() {
  const { id = '' } = useParams();
  const c = useCarregar(() => dados.contestacao(id), [id]);
  const [ver, setVer] = useState<{ fotos: FotoVer[]; i: number } | null>(null);
  const itens = useMemo(() => {
    const m = new Map<string, ItemLaudo & { ambiente: string }>();
    for (const a of c.dados?.laudo?.ambientes ?? []) for (const i of a.itens) m.set(i.id, { ...i, ambiente: a.nome });
    return m;
  }, [c.dados]);

  if (c.erro && !c.dados) return <Erro erro={c.erro} tentar={c.recarregar} />;
  if (!c.dados) return <Carregando />;
  const x = c.dados;
  const [rot, cor] = SIT_CONTESTACAO[x.situacao] ?? [x.situacao, ''];

  return (
    <>
      <Topo titulo={x.endereco || 'Contestação'} voltar={{ para: `/vistorias/${x.vistoria_id}?aba=contestacoes` }}
        sub={<span className="linha" style={{ gap: 8 }}><span className={`selo ${cor}`}>{rot}</span><span>{x.nome} · {ROTULO_PAPEL[x.papel]}{x.identidade ? ` · CPF ${formatarDocumento(x.identidade.cpf)} · ${x.identidade.email}` : x.cpf_mascarado ? ` · CPF ${x.cpf_mascarado}${x.email_mascarado ? ` · ${x.email_mascarado}` : ''}` : ''} · enviada em {dataHoraBr(x.enviada_em)}</span></span>}>
        <Link className="btn" to={`/vistorias/${x.vistoria_id}`}><Icone nome="vistoria" />Abrir a vistoria</Link>
      </Topo>
      <FalhaAtualizar erro={c.erro} dados={c.dados} tentar={c.recarregar} />
      <div className="aviso aviso-info" style={{ marginBottom: 14 }}>
        <Icone nome="info" /><span>{x.respondidos} de {x.total} itens respondidos. Quando todos tiverem resposta, a contestação passa para “Respondida”.</span>
      </div>
      {/* aparece quando todos os itens têm resposta: gera, mostra a prévia aqui mesmo e salva junto da vistoria */}
      <LaudoContestacao key={`${x.respondidos}/${x.total}`} vistoriaId={x.vistoria_id} gestor podeGerar={x.total > 0 && x.respondidos >= x.total} pendentes={x.total > 0 && x.respondidos < x.total ? 1 : 0} />
      <div className="pilha" style={{ gap: 14 }}>
        {x.apontamentos.map((a, k) => (
          <ApontamentoCartao key={a.id} n={k + 1} a={a} item={a.item_id ? itens.get(a.item_id) : undefined} vistoriaId={x.vistoria_id} imovelId={x.imovel_id ?? null} aoSalvar={c.recarregar} abrir={(fotos, i) => setVer({ fotos, i })} />
        ))}
      </div>
      {ver && <Visualizador fotos={ver.fotos} inicio={ver.i} aoFechar={() => setVer(null)} />}
    </>
  );
}

function ApontamentoCartao({ n, a, item, vistoriaId, imovelId, aoSalvar, abrir }: { n: number; a: Apontamento; item?: ItemLaudo & { ambiente: string }; vistoriaId: string; imovelId: string | null; aoSalvar: () => void; abrir: (f: FotoVer[], i: number) => void }) {
  const aviso = useAviso();
  const [sit, setSit] = useState<RespostaSituacao | null>(a.resposta_situacao);
  const [resp, setResp] = useState(a.resposta ?? '');
  // Texto que a PESSOA enviou, para acertar o português antes de ir para o laudo de contestação (o original fica guardado).
  const [textoPessoa, setTextoPessoa] = useState(a.texto);
  const [salvando, setSalvando] = useState(false);
  const [editar, setEditar] = useState(!a.resposta_situacao);
  const fotos: FotoVer[] = (a.fotosUrl ?? []).map((u, k) => ({ url: u, legenda: `Foto enviada ${k + 1}` }));
  // Fotos do item no laudo: miniatura na grade, a foto inteira (ou o vídeo, pedido só no play) ao abrir.
  const fotosLaudo = useMemo(() => (item?.fotos ?? []).filter((f) => f.confirmada && f.caminho), [item]);
  const urlsLaudo = useCarregar(
    () => (fotosLaudo.length ? dados.urlsFotos(fotosLaudo.flatMap((f) => (f.midia === 'video' ? [miniaturaNoServidor(f.caminho)] : [miniaturaNoServidor(f.caminho), f.caminho]))) : Promise.resolve({} as Record<string, string>)),
    [fotosLaudo],
  );
  const verLaudo: FotoVer[] = fotosLaudo.map((f, k) => (f.midia === 'video'
    ? { url: '', video: true, legenda: `Vídeo do laudo ${k + 1}`, carregar: () => dados.urlVideo(f.caminho) }
    : { url: urlsLaudo.dados?.[f.caminho] ?? urlsLaudo.dados?.[miniaturaNoServidor(f.caminho)] ?? '', legenda: `Foto do laudo ${k + 1}` }));
  // Sugestão da IA (análise das fotos + Lei do Inquilinato). Só preenche o formulário: quem grava é a pessoa.
  const [sug, setSug] = useState<SugestaoContestacao | null>(null);
  const [sugerindo, setSugerindo] = useState(false);
  async function sugerir() {
    if (sugerindo) return;
    setSugerindo(true);
    try {
      setSug(await dados.sugerirRespostaContestacao(vistoriaId, a.id));
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSugerindo(false);
    }
  }
  function usarSugestao() {
    if (!sug) return;
    setSit(sug.decisao === 'nao_procede' ? 'mantido' : sug.decisao === 'manutencao' ? 'manutencao' : sug.caminho === 'revistoria' ? 'revistoria' : 'corrigido');
    setResp(sug.resposta);
    if (sug.texto_corrigido) setTextoPessoa(sug.texto_corrigido);
    aviso('Sugestão colocada na resposta. Confira, ajuste e grave.');
  }
  const [editTexto, setEditTexto] = useState(false);
  const [novoTexto, setNovoTexto] = useState(a.texto);
  const [motivo, setMotivo] = useState('');
  const [salvandoTexto, setSalvandoTexto] = useState(false);

  async function salvarTexto() {
    if (salvandoTexto) return;
    setSalvandoTexto(true);
    try {
      const r = await dados.editarApontamento(a.id, novoTexto.trim(), motivo);
      aviso(r.mudou ? 'Texto da contestação editado. O original ficou guardado.' : 'O texto já era esse.');
      setEditTexto(false);
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvandoTexto(false);
    }
  }

  async function salvar() {
    if (!sit || salvando) return;
    // Tiago 13/11/2026: escolher Procede, Não procede ou Manutenção já basta. O texto corrigido e a explicação são
    // opcionais; o laudo só muda quando o texto do item foi realmente alterado.
    // Tiago 15/11/2026: o que se corrige aqui é o texto que a pessoa enviou; o texto da vistoria nunca muda.
    const mudouTexto = !!textoPessoa.trim() && textoPessoa.trim() !== a.texto.trim();
    setSalvando(true);
    try {
      if (mudouTexto) await dados.editarApontamento(a.id, textoPessoa.trim(), MOTIVOS_EDICAO[0]);
      await dados.responderApontamento(a.id, sit, resp.trim(), {
        textoCorrigido: undefined, vistoria_id: vistoriaId, ambiente_id: a.ambiente_id,
        item_id: a.item_id, ambiente: a.ambiente || item?.ambiente || '', item: a.item || item?.nome || '', texto_atual: item?.texto ?? null,
      });
      aviso('Resposta gravada.');
      setEditar(false);
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className={`card${a.resposta_situacao ? '' : ' contestado'}`}>
      <div className="linha-entre">
        <h3><span className="item-num">{n}.</span>{a.ambiente || item?.ambiente} › {a.item || item?.nome}</h3>
        {a.resposta_situacao && (() => { const g = GRUPOS.find((r) => r.k === grupoDe(a.resposta_situacao)); return <span className={`selo selo-resp ${g?.selo ?? 'selo-verde'}`}>{g && <Icone nome={g.icone} tam={14} />}{rotuloResposta(a.resposta_situacao)}</span>; })()}
      </div>
      <div className="grade-2" style={{ marginTop: 10 }}>
        <div>
          <div className="rotulo-sec" style={{ marginTop: 0 }}>O que diz o laudo</div>
          <p className="item-texto" style={{ marginTop: 0 }}>{item?.texto ?? 'Item não encontrado no laudo.'}</p>
          {/* fotos do item no laudo, aqui mesmo (Tiago 13/11/2026): não precisa sair da contestação para ver */}
          {fotosLaudo.length > 0 && (
            <>
              <div className="rotulo-sec">Fotos do item no laudo ({fotosLaudo.length})</div>
              {urlsLaudo.erro && !urlsLaudo.dados ? <button className="btn btn-p" onClick={urlsLaudo.recarregar}>Não deu para carregar as fotos. Tentar de novo</button> : (
                <div className="fotos">
                  {fotosLaudo.map((f, k) => {
                    const mini = urlsLaudo.dados?.[miniaturaNoServidor(f.caminho)] ?? (f.midia === 'video' ? undefined : urlsLaudo.dados?.[f.caminho]);
                    return (
                      <button key={f.id} className="foto" onClick={() => abrir(verLaudo, k)} aria-label={`Foto do laudo ${k + 1}${f.midia === 'video' ? ' (vídeo)' : ''}`}>
                        {mini ? <img src={mini} alt="" loading="lazy" /> : <span className="suave mini" style={{ padding: 8 }}>{f.midia === 'video' ? 'vídeo' : '…'}</span>}
                        <span className="marca-foto">{f.midia === 'video' ? '▶' : k + 1}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {item && <Link className="pequeno" to={`/vistorias/${vistoriaId}#item-${item.id}`}>Abrir o item na vistoria</Link>}
        </div>
        <div>
          <div className="linha-entre">
            <div className="rotulo-sec" style={{ marginTop: 0 }}>O que a pessoa contestou</div>
            {!editTexto && <button className="btn btn-fantasma btn-p" onClick={() => setEditTexto(true)} title="Corrigir o português ou tirar conteúdo indevido (o original fica guardado)"><Icone nome="lapis" tam={14} />Editar texto</button>}
          </div>
          {editTexto ? (
            <div className="pilha" style={{ gap: 8 }}>
              <textarea className="entrada" rows={4} value={novoTexto} onChange={(e) => setNovoTexto(e.target.value)} />
              <div className="opcoes">
                {MOTIVOS_EDICAO.map((m) => (
                  <button key={m} type="button" className="opcao" aria-pressed={motivo === m} onClick={() => setMotivo(m)}>{m}</button>
                ))}
              </div>
              <div className="linha">
                <button className="btn btn-marinho btn-p" disabled={salvandoTexto || !motivo || !novoTexto.trim() || novoTexto.trim() === a.texto.trim()} onClick={salvarTexto}>{salvandoTexto ? 'Salvando…' : 'Salvar o texto'}</button>
                <button className="btn btn-p" onClick={() => { setEditTexto(false); setNovoTexto(a.texto); setMotivo(''); }}>Cancelar</button>
              </div>
              <span className="suave mini">A imobiliária passa a ver o texto editado. O original fica guardado e só a equipe Renova vê.</span>
            </div>
          ) : (
            <p className="item-texto" style={{ marginTop: 0 }}>{a.texto}</p>
          )}
          {!editTexto && a.edicoes && a.edicoes.length > 0 && (
            <details className="pequeno" style={{ marginBottom: 8 }}>
              <summary className="suave">Editado pela Renova em {dataHoraBr(a.edicoes[a.edicoes.length - 1].em)} ({a.edicoes[a.edicoes.length - 1].motivo}) · ver o original</summary>
              {a.edicoes.map((e, k) => (
                <div key={k} style={{ marginTop: 6 }}>
                  <div className="suave mini">{dataHoraBr(e.em)} · {e.por} · {e.motivo}</div>
                  <div>Antes: “{e.texto_antes}”</div>
                </div>
              ))}
            </details>
          )}
          {fotos.length > 0 && (
            <div className="fotos">
              {fotos.map((f, k) => (
                <button key={k} className="foto" onClick={() => abrir(fotos, k)} aria-label={f.legenda}><img src={f.url} alt="" /><span className="marca-foto">{k + 1}</span></button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="resposta-caixa">
        {editar ? (
          <>
            <div className="linha-entre">
              <div className="rotulo-sec" style={{ marginTop: 0 }}>Resposta da Renova</div>
              <button className="btn btn-p" onClick={sugerir} disabled={sugerindo} aria-busy={sugerindo}
                title="A IA lê o que foi contestado, o texto do laudo, as fotos do laudo e as fotos enviadas, e sugere a resposta com base na Lei do Inquilinato. Você confere e decide.">
                <Icone nome="ia" tam={14} />{sugerindo ? 'Analisando…' : sug ? 'Sugerir de novo' : 'Sugerir resposta (IA)'}
              </button>
            </div>
            {sug && (
              <div className="aviso aviso-info" style={{ margin: '8px 0 12px', display: 'block' }}>
                <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <b>Sugestão da IA: {sug.decisao === 'procede' ? `Procede${sug.caminho === 'revistoria' ? ' (pedir revistoria)' : ''}` : sug.decisao === 'manutencao' ? 'Manutenção' : 'Não procede'}</b>
                  <span className={`selo ${sug.confianca === 'alta' ? 'selo-verde' : sug.confianca === 'media' ? 'selo-laranja' : 'selo-vermelho'}`}>confiança {sug.confianca === 'media' ? 'média' : sug.confianca}</span>
                  <span className="suave pequeno">olhou {sug.fotos_laudo} foto(s) do laudo e {sug.fotos_pessoa} da pessoa</span>
                </div>
                <p style={{ margin: '8px 0 0' }}>{sug.analise}</p>
                <p style={{ margin: '8px 0 0' }}><span className="suave pequeno">Resposta sugerida:</span><br />{sug.resposta}</p>
                {sug.texto_corrigido && <p style={{ margin: '8px 0 0' }}><span className="suave pequeno">Texto da pessoa, com o português corrigido:</span><br />{sug.texto_corrigido}</p>}
                {sug.base_legal.length > 0 && <p className="pequeno" style={{ margin: '8px 0 0' }}>Base legal: {sug.base_legal.join('; ')}, da Lei 8.245/1991 (Lei do Inquilinato).</p>}
                {sug.conferir && <p className="pequeno" style={{ margin: '8px 0 0' }}><b>Confira antes:</b> {sug.conferir}</p>}
                <div className="linha" style={{ marginTop: 10, gap: 8 }}>
                  <button className="btn btn-marinho btn-p" onClick={usarSugestao}>Usar esta sugestão</button>
                  <button className="btn btn-p" onClick={() => setSug(null)}>Dispensar</button>
                  <span className="suave mini">É uma sugestão: confira as fotos e o texto antes de gravar.</span>
                </div>
              </div>
            )}
            <div className="opcoes">
              {GRUPOS.map((r) => (
                <button key={r.k} type="button" className={`opcao resp-${r.k}`} aria-pressed={grupoDe(sit) === r.k} title={r.d}
                  onClick={() => setSit(r.k === 'procede' ? (grupoDe(sit) === 'procede' ? sit : 'corrigido') : r.k === 'nao' ? 'mantido' : 'manutencao')}><Icone nome={r.icone} tam={16} />{r.t}</button>
              ))}
            </div>
            {sit && <div className="suave pequeno" style={{ marginTop: 6 }}>{GRUPOS.find((r) => r.k === grupoDe(sit))?.d}</div>}
            {(sit === 'corrigido' || sit === 'revistoria') && (
              <>
                <div className="opcoes" style={{ marginTop: 8 }}>
                  <button type="button" className="opcao" aria-pressed={sit === 'corrigido'} onClick={() => setSit('corrigido')}>Só responder</button>
                  <button type="button" className="opcao" aria-pressed={sit === 'revistoria'} onClick={() => setSit('revistoria')}>Pedir revistoria</button>
                </div>
                <div className="suave pequeno" style={{ marginTop: 6 }}>{DESC_PROCEDE[sit]}</div>
              </>
            )}
            {sit && (
              <label className="campo" style={{ marginTop: 10 }}>
                <span>Texto da pessoa, corrigido (opcional)</span>
                <textarea className="entrada" rows={4} value={textoPessoa} onChange={(e) => setTextoPessoa(e.target.value)} />
                <span className="ajuda">{textoPessoa.trim() && textoPessoa.trim() !== a.texto.trim() ? 'Ao gravar, este texto vai para o laudo de contestação. O original fica guardado. O laudo da vistoria não muda.' : 'É o que a pessoa escreveu. Acerte o português se precisar; o laudo da vistoria não muda.'}</span>
              </label>
            )}
            <textarea className="entrada" style={{ marginTop: 10 }} rows={3} value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Explicação (opcional; a pessoa pode ver depois)" />
            <div className="linha" style={{ marginTop: 10 }}>
              <button className="btn btn-marinho" disabled={!sit || salvando} onClick={salvar}>{salvando ? 'Gravando…' : 'Gravar resposta'}</button>
              {a.resposta_situacao && <button className="btn" onClick={() => setEditar(false)}>Cancelar</button>}
              {sit === 'revistoria' && <Link className="btn btn-fantasma" to={`/agenda/novo?tipo=REVISTORIA${imovelId ? `&imovel=${encodeURIComponent(imovelId)}` : ''}`}>Agendar revistoria</Link>}
            </div>
          </>
        ) : (
          <div className="linha-entre">
            <div>
              <div className="forte selo-resp">Resposta: {rotuloResposta(a.resposta_situacao)}</div>
              {a.resposta && <div>{a.resposta}</div>}
              <div className="suave mini">{a.respondido_por} · {dataHoraBr(a.respondido_em)}</div>
            </div>
            <button className="btn btn-p" onClick={() => setEditar(true)}><Icone nome="lapis" tam={16} />Mudar resposta</button>
          </div>
        )}
      </div>
    </section>
  );
}
