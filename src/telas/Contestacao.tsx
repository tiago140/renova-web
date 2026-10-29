import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { dados } from '../dados';
import type { Apontamento, ItemLaudo, RespostaSituacao } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Visualizador, useAviso, useCarregar, type FotoVer } from '../ui/comum';
import { ROTULO_PAPEL, dataHoraBr, formatarDocumento, mensagemErro } from '../util';
import { SIT_CONTESTACAO } from '../ui/Selos';

// Cada resposta promete só o que acontece ao gravar (rv_responder_apontamento_v2).
const RESPOSTAS: { k: RespostaSituacao; t: string; d: string }[] = [
  { k: 'mantido', t: 'Mantido', d: 'O laudo continua como está. Explique o motivo abaixo.' },
  { k: 'corrigido', t: 'Corrigido', d: 'A pessoa tem razão: o texto que você escrever abaixo passa a valer para este item no laudo (o próximo PDF já sai com ele). Laudo já assinado: reabra a revisão antes.' },
  { k: 'revistoria', t: 'Revistoria', d: 'Abre um pedido para o vistoriador refazer este item no app (aparece na revisão). Se precisar voltar ao imóvel, agende a revistoria.' },
];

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
        {a.resposta_situacao && <span className="selo selo-verde">{RESPOSTAS.find((r) => r.k === a.resposta_situacao)?.t}</span>}
      </div>
      <div className="grade-2" style={{ marginTop: 10 }}>
        <div>
          <div className="rotulo-sec" style={{ marginTop: 0 }}>O que diz o laudo</div>
          <p className="item-texto" style={{ marginTop: 0 }}>{item?.texto ?? 'Item não encontrado no laudo.'}</p>
          {item && <Link className="pequeno" to={`/vistorias/${vistoriaId}#item-${item.id}`}>Ver fotos do laudo ({item.fotos.length})</Link>}
        </div>
        <div>
          <div className="rotulo-sec" style={{ marginTop: 0 }}>O que a pessoa contestou</div>
          <p className="item-texto" style={{ marginTop: 0 }}>{a.texto}</p>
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
              {RESPOSTAS.map((r) => (
                <button key={r.k} type="button" className="opcao" aria-pressed={sit === r.k} onClick={() => setSit(r.k)} title={r.d}>{r.t}</button>
              ))}
            </div>
            {sit && <div className="suave pequeno" style={{ marginTop: 6 }}>{RESPOSTAS.find((r) => r.k === sit)?.d}</div>}
            {sit === 'corrigido' && (
              a.item_id ? (
                <label className="campo" style={{ marginTop: 10 }}>
                  <span>Texto corrigido do item (obrigatório)</span>
                  <textarea className="entrada" rows={4} value={corrigido} onChange={(e) => setCorrigido(e.target.value)} />
                  {corrigido.trim() === (item?.texto ?? '').trim() && <span className="ajuda">Ainda igual ao laudo: mude o texto para corrigir.</span>}
                </label>
              ) : <div className="aviso pequeno" style={{ marginTop: 10 }}><Icone nome="alerta" />Este apontamento não é de um item do laudo: responda “Mantido” explicando ou peça revistoria.</div>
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
              <div className="forte">Resposta: {RESPOSTAS.find((r) => r.k === a.resposta_situacao)?.t}</div>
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
