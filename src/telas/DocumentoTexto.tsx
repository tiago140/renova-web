// Aba "Texto corrido" da Revisão (pedido do Tiago, 30/10/2026: "uma correção de tela toda, como Word, olhando o todo
// sem as fotos, só texto, e lá tem o Ctrl+F"). O laudo inteiro numa folha: ambiente por ambiente, item por item. Clicar
// no texto de um item abre a edição ali mesmo; ao sair do campo (ou Ctrl+Enter) grava como correção manual do revisor
// (rv_substituir_textos — o banco confere que o texto não mudou desde que a tela abriu). Esc cancela. O Ctrl+F
// (Localizar e corrigir) funciona aqui como na aba Revisão e destaca as ocorrências no texto.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { ItemLaudo, ResultadoTroca, RevisaoCompleta } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { useAviso } from '../ui/comum';
import { mensagemErro, rotuloTipo } from '../util';
import { TextoDestacado, type AbaBusca } from './LocalizarSubstituir';

export function DocumentoTexto({ rc, recarregar, rodapeItem, abrirBusca, acoesBarra }: {
  rc: RevisaoCompleta; recarregar: () => void;
  /** botões extras na barra (a IA) */
  acoesBarra?: ReactNode;
  /** o que vai embaixo do texto de cada item (a IA: correção, apontamentos) */
  rodapeItem?: (i: ItemLaudo) => ReactNode;
  abrirBusca?: (aba: AbaBusca) => void;
}) {
  const conta = useConta();
  const aviso = useAviso();
  const assinado = rc.assinaturas.length > 0 && rc.revisao.situacao !== 'em_revisao';
  const travado = assinado && !conta.gestor; // equipe Renova corrige laudo assinado (23/11/2026)
  const [tela, setTela] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [desfazer, setDesfazer] = useState<{ r: ResultadoTroca; item: string }[]>([]);
  const [gravando, setGravando] = useState(false);

  // Esc sai da tela cheia (quando nenhum item está em edição)
  useEffect(() => {
    if (!tela) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editando && !document.querySelector('.busca-painel')) setTela(false);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [tela, editando]);

  async function gravar(amb: string, it: ItemLaudo, novo: string) {
    setEditando(null);
    if (novo.trim() === it.texto.trim()) return;
    if (!novo.trim()) { aviso('O texto do item não pode ficar vazio.', true); return; }
    setGravando(true);
    try {
      const r = await dados.substituirTextos(rc.resumo.id, [{ item_id: it.id, ambiente: amb, item: it.nome, texto_antes: it.texto, texto_novo: novo.trim() }]);
      if (r.itens) {
        setDesfazer((d) => [...d.slice(-19), { r, item: `${it.numero} ${it.nome}` }]);
        aviso(`${it.numero} ${it.nome}: salvo.`);
      }
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      recarregar();
    } finally {
      setGravando(false);
    }
  }

  async function desfazerUltima() {
    const u = desfazer[desfazer.length - 1];
    if (!u) return;
    setGravando(true);
    try {
      await dados.desfazerSubstituicao(rc.resumo.id, u.r);
      setDesfazer((d) => d.slice(0, -1));
      aviso(`${u.item}: voltou como estava.`);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setGravando(false);
    }
  }

  const ambientes = rc.laudo.ambientes;
  const totalItens = ambientes.reduce((n, a) => n + a.itens.length, 0);
  return (
    <div className={`doc-texto${tela ? ' doc-tela' : ''}`}>
      <div className="doc-barra">
        <span className="suave pequeno">
          {travado ? 'Laudo assinado: só leitura (para corrigir, reabra a revisão).' : 'Clique no texto de um item para corrigir. Ctrl+F procura e troca em tudo.'}
        </span>
        <span className="cresce" />
        {abrirBusca && (
          <>
            <button className="btn" onClick={() => abrirBusca('localizar')} title="Procurar e trocar em todos os itens (Ctrl+F)"><Icone nome="busca" />Localizar</button>
            <button className="btn" onClick={() => abrirBusca('portugues')} title="Erros de ortografia e concordância em todos os itens"><Icone nome="lapis" />Português</button>
          </>
        )}
        {acoesBarra}
        {desfazer.length > 0 && (
          <button className="btn" disabled={gravando} onClick={desfazerUltima} title={`Desfazer: ${desfazer[desfazer.length - 1].item}`}>
            <Icone nome="desfazer" />Desfazer
          </button>
        )}
        <button className="btn" onClick={() => setTela((t) => !t)} aria-pressed={tela}>
          <Icone nome={tela ? 'fechar' : 'olho'} />{tela ? 'Sair da tela cheia' : 'Tela cheia'}
        </button>
      </div>
      <article className="doc-folha" aria-label="Texto do laudo">
        <header className="doc-cab">
          <div className="doc-tipo">{rotuloTipo(rc.resumo.tipo)} · {rc.resumo.codigo_rv || ''}</div>
          <h2>{rc.resumo.endereco || 'Vistoria sem endereço'}</h2>
          <div className="suave pequeno">{ambientes.length} {ambientes.length === 1 ? 'ambiente' : 'ambientes'} · {totalItens} itens · sem as fotos</div>
        </header>
        {ambientes.map((a) => (
          <section key={a.id} className="doc-amb">
            <h3><span className="doc-num">{a.numero}</span>{a.nome}</h3>
            {a.observacao && <p className="doc-obs suave">{a.observacao}</p>}
            {a.itens.map((it) => (
              <div key={it.id} id={`doc-${it.id}`} className={`doc-item${it.subitem ? ' doc-sub' : ''}`}>
                <div className="doc-rot"><span className="doc-num">{it.numero}</span>{it.nome}</div>
                {editando === it.id ? (
                  <Editor texto={it.texto} aoGravar={(t) => gravar(a.nome, it, t)} aoCancelar={() => setEditando(null)} />
                ) : (
                  <div className={`doc-txt${travado ? '' : ' doc-editavel'}`} role={travado ? undefined : 'button'} tabIndex={travado ? undefined : 0}
                    onClick={() => !travado && !gravando && setEditando(it.id)}
                    onKeyDown={(e) => { if (!travado && (e.key === 'Enter' || e.key === 'F2')) { e.preventDefault(); setEditando(it.id); } }}>
                    {it.texto.trim() ? <TextoDestacado texto={it.texto} /> : <span className="suave">(sem texto — clique para escrever)</span>}
                  </div>
                )}
                {rodapeItem && <div className="doc-rodape">{rodapeItem(it)}</div>}
              </div>
            ))}
          </section>
        ))}
        {!ambientes.length && <p className="suave">Esta vistoria ainda não tem ambientes.</p>}
      </article>
    </div>
  );
}

/** Campo de edição do item: cresce com o texto; sair do campo ou Ctrl+Enter grava, Esc cancela. */
function Editor({ texto, aoGravar, aoCancelar }: { texto: string; aoGravar: (t: string) => void; aoCancelar: () => void }) {
  const [v, setV] = useState(texto);
  const ref = useRef<HTMLTextAreaElement>(null);
  const cancelou = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [v]);
  return (
    <div className="doc-editor">
      <textarea ref={ref} value={v} spellCheck lang="pt-BR" onChange={(e) => setV(e.target.value)}
        onBlur={() => { if (!cancelou.current) aoGravar(v); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelou.current = true; aoCancelar(); }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ref.current?.blur(); }
        }} />
      <div className="mini suave">Sair do campo ou Ctrl+Enter salva · Esc cancela</div>
    </div>
  );
}
