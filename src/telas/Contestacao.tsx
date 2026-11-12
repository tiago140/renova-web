import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { dados } from '../dados';
import type { Apontamento, ItemLaudo, RespostaSituacao } from '../dados/tipos';
import { rotuloResposta } from '../util';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Visualizador, useAviso, useCarregar, type FotoVer } from '../ui/comum';
import { ROTULO_PAPEL, dataHoraBr, formatarDocumento, mensagemErro } from '../util';
import { SIT_CONTESTACAO } from '../ui/Selos';

// Motivos para a equipe Renova editar o texto que a pessoa escreveu (Tiago, 03/11/2026).
const MOTIVOS_EDICAO = ['Correção de português', 'Conteúdo indevido / ofensivo', 'Dados pessoais expostos', 'Outro'];

// Cada resposta promete só o que acontece ao gravar (rv_responder_apontamento_v2).
// Termos da contestação (Tiago 12/11/2026): Procede, Não procede e Manutenção. "Procede" tem dois caminhos:
// corrigir o texto agora ('corrigido') ou pedir revistoria ('revistoria').
type Grupo = 'procede' | 'nao' | 'manutencao';
const GRUPOS: { k: Grupo; t: string; d: string }[] = [
  { k: 'procede', t: 'Procede', d: 'A pessoa tem razão. Escolha abaixo: corrigir o texto do item agora ou pedir revistoria.' },
  { k: 'nao', t: 'Não procede', d: 'O laudo continua como está. Explique o motivo abaixo.' },
  { k: 'manutencao', t: 'Manutenção', d: 'O laudo continua como está: o apontamento é de manutenção, responsabilidade do locador. Explique abaixo.' },
];
const grupoDe = (s: RespostaSituacao | null): Grupo | null =>
  s === 'corrigido' || s === 'revistoria' ? 'procede' : s === 'mantido' ? 'nao' : s === 'manutencao' ? 'manutencao' : null;
const DESC_PROCEDE: Record<'corrigido' | 'revistoria', string> = {
  corrigido: 'O texto que você escrever abaixo passa a valer para este item no laudo (o próximo PDF já sai com ele). Laudo já assinado: reabra a revisão antes.',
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
  const [corrigido, setCorrigido] = useState(item?.texto ?? '');
  const [salvando, setSalvando] = useState(false);
  const [editar, setEditar] = useState(!a.resposta_situacao);
  const fotos: FotoVer[] = (a.fotosUrl ?? []).map((u, k) => ({ url: u, legenda: `Foto enviada ${k + 1}` }));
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
    if (sit === 'corrigido' && !corrigido.trim()) return aviso('Escreva o texto corrigido do item.', true);
    setSalvando(true);
    try {
      await dados.responderApontamento(a.id, sit, resp.trim(), {
        textoCorrigido: sit === 'corrigido' ? corrigido.trim() : undefined, vistoria_id: vistoriaId, ambiente_id: a.ambiente_id,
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
        {a.resposta_situacao && <span className="selo selo-verde">{rotuloResposta(a.resposta_situacao)}</span>}
      </div>
      <div className="grade-2" style={{ marginTop: 10 }}>
        <div>
          <div className="rotulo-sec" style={{ marginTop: 0 }}>O que diz o laudo</div>
          <p className="item-texto" style={{ marginTop: 0 }}>{item?.texto ?? 'Item não encontrado no laudo.'}</p>
          {item && <Link className="pequeno" to={`/vistorias/${vistoriaId}#item-${item.id}`}>Ver fotos do laudo ({item.fotos.length})</Link>}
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
            <div className="rotulo-sec" style={{ marginTop: 0 }}>Resposta da Renova</div>
            <div className="opcoes">
              {GRUPOS.map((r) => (
                <button key={r.k} type="button" className="opcao" aria-pressed={grupoDe(sit) === r.k} title={r.d}
                  onClick={() => setSit(r.k === 'procede' ? (grupoDe(sit) === 'procede' ? sit : a.item_id ? 'corrigido' : 'revistoria') : r.k === 'nao' ? 'mantido' : 'manutencao')}>{r.t}</button>
              ))}
            </div>
            {sit && <div className="suave pequeno" style={{ marginTop: 6 }}>{GRUPOS.find((r) => r.k === grupoDe(sit))?.d}</div>}
            {(sit === 'corrigido' || sit === 'revistoria') && (
              <>
                <div className="opcoes" style={{ marginTop: 8 }}>
                  <button type="button" className="opcao" aria-pressed={sit === 'corrigido'} onClick={() => setSit('corrigido')}>Corrigir o texto agora</button>
                  <button type="button" className="opcao" aria-pressed={sit === 'revistoria'} onClick={() => setSit('revistoria')}>Pedir revistoria</button>
                </div>
                <div className="suave pequeno" style={{ marginTop: 6 }}>{DESC_PROCEDE[sit]}</div>
              </>
            )}
            {sit === 'corrigido' && (
              a.item_id ? (
                <label className="campo" style={{ marginTop: 10 }}>
                  <span>Texto corrigido do item (obrigatório)</span>
                  <textarea className="entrada" rows={4} value={corrigido} onChange={(e) => setCorrigido(e.target.value)} />
                  {corrigido.trim() === (item?.texto ?? '').trim() && <span className="ajuda">Ainda igual ao laudo: mude o texto para corrigir.</span>}
                </label>
              ) : <div className="aviso pequeno" style={{ marginTop: 10 }}><Icone nome="alerta" />Este apontamento não é de um item do laudo: use “Pedir revistoria” ou responda “Não procede” explicando.</div>
            )}
            <textarea className="entrada" style={{ marginTop: 10 }} rows={3} value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Explique a resposta (a pessoa pode ver depois)" />
            <div className="linha" style={{ marginTop: 10 }}>
              <button className="btn btn-marinho" disabled={!sit || salvando || (sit === 'corrigido' && (!a.item_id || !corrigido.trim() || corrigido.trim() === (item?.texto ?? '').trim()))} onClick={salvar}>{salvando ? 'Gravando…' : 'Gravar resposta'}</button>
              {a.resposta_situacao && <button className="btn" onClick={() => setEditar(false)}>Cancelar</button>}
              {sit === 'revistoria' && <Link className="btn btn-fantasma" to={`/agenda/novo?tipo=REVISTORIA${imovelId ? `&imovel=${encodeURIComponent(imovelId)}` : ''}`}>Agendar revistoria</Link>}
            </div>
          </>
        ) : (
          <div className="linha-entre">
            <div>
              <div className="forte">Resposta: {rotuloResposta(a.resposta_situacao)}</div>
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
