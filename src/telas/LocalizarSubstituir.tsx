// Localizar e substituir (Ctrl+F) e revisão de português, na tela de Revisão — igual ao Word: procura em todos os
// itens, mostra antes × depois e troca as ocorrências marcadas de uma vez (uma correção manual por item, tudo ou nada,
// com Desfazer). A aba Português aponta ortografia (dicionário pt-BR), concordância, Acordo Ortográfico, mau × mal,
// crase e pontuação, sem IA. Só mexe no texto dos itens: ambientes, fotos e configuração da vistoria ficam como estão.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useConta } from '../conta';
import { dados } from '../dados';
import { itensDoLaudo } from '../dados/liberacao';
import { conferirPalavras } from '../dados/ortografia';
import { caixaDaPalavra, palavrasParaConferir, revisarRegras, ROTULO_TIPO, semSobreposicao, type Problema, type TipoProblema } from '../dados/portugues';
import { acharNoTexto, contexto, montarBusca, substituirNoTexto, trocaDe, type OpcoesBusca, type Trecho } from '../dados/substituir';
import type { AlteracaoIa, ResultadoTroca, RevisaoCompleta, TrocaTexto } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { useAviso } from '../ui/comum';
import { mensagemErro } from '../util';

export type AbaBusca = 'localizar' | 'portugues';

/** O que está sendo procurado, para destacar no texto dos itens (como o Ctrl+F do navegador). */
export const BuscaCtx = createContext<RegExp | null>(null);

/** Texto do item com as ocorrências da busca destacadas. */
export function TextoDestacado({ texto }: { texto: string }) {
  const re = useContext(BuscaCtx);
  const ts = useMemo(() => acharNoTexto(texto, re), [texto, re]);
  if (!ts.length) return <>{texto}</>;
  const out: ReactNode[] = [];
  let pos = 0;
  ts.forEach((t, k) => {
    out.push(texto.slice(pos, t.inicio), <mark key={k} className="busca-marca">{t.achado}</mark>);
    pos = t.fim;
  });
  out.push(texto.slice(pos));
  return <>{out}</>;
}

type ItemB = { id: string; nome: string; numero: string; ambiente: string; ambienteId: string; texto: string };

function irParaItem(id: string) {
  const el = document.getElementById(`item-${id}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('piscar');
  setTimeout(() => el.classList.remove('piscar'), 1600);
}

/** Ignorados na aba Português: valem enquanto a página estiver aberta (por vistoria). */
const IGNORADOS = new Map<string, Set<string>>();

export function PainelBusca({ rc, aba, setAba, aoFechar, recarregar, setBusca, foco }: {
  rc: RevisaoCompleta; aba: AbaBusca; setAba: (a: AbaBusca) => void; aoFechar: () => void; recarregar: () => void;
  setBusca: (re: RegExp | null) => void; foco: number;
}) {
  const conta = useConta();
  const aviso = useAviso();
  const assinado = rc.assinaturas.length > 0 && rc.revisao.situacao !== 'em_revisao';
  const travado = assinado && !conta.gestor; // equipe Renova corrige laudo assinado (23/11/2026)
  const itens: ItemB[] = useMemo(() => itensDoLaudo(rc.laudo).filter((i) => i.texto.trim()).map((i) => ({
    id: i.id, nome: i.nome, numero: i.numero, ambiente: i.ambiente, ambienteId: i.ambienteId, texto: i.texto,
  })), [rc.laudo]);
  const [ultima, setUltima] = useState<{ r: ResultadoTroca; texto: string } | null>(null);
  const [gravando, setGravando] = useState(false);

  const gravar = useCallback(async (trocas: TrocaTexto[], descricao: string) => {
    if (!trocas.length) { aviso('Nada mudou nos textos.'); return false; }
    setGravando(true);
    try {
      const r = await dados.substituirTextos(rc.resumo.id, trocas);
      setUltima(r.itens ? { r, texto: descricao } : null);
      aviso(r.itens ? `${descricao}: ${r.itens === 1 ? '1 item corrigido' : `${r.itens} itens corrigidos`}.` : 'Nada mudou nos textos.');
      recarregar();
      return true;
    } catch (e) {
      aviso(mensagemErro(e), true);
      recarregar();
      return false;
    } finally {
      setGravando(false);
    }
  }, [aviso, rc.resumo.id, recarregar]);

  async function desfazer() {
    if (!ultima) return;
    setGravando(true);
    try {
      const n = await dados.desfazerSubstituicao(rc.resumo.id, ultima.r);
      aviso(n ? `Desfeito: ${n === 1 ? '1 item voltou' : `${n} itens voltaram`} ao texto de antes.` : 'Nada para desfazer (os textos já mudaram de novo).');
      setUltima(null);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setGravando(false);
    }
  }

  useEffect(() => () => setBusca(null), [setBusca]);
  // telas largas: o conteúdo abre espaço para o painel (nada fica escondido atrás dele)
  useEffect(() => {
    document.body.classList.add('com-busca');
    return () => document.body.classList.remove('com-busca');
  }, []);
  useEffect(() => { if (aba !== 'localizar') setBusca(null); }, [aba, setBusca]);

  return (
    <aside className="busca-painel" role="dialog" aria-label="Localizar e substituir" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); aoFechar(); } }}>
      <div className="busca-cab">
        <div className="abas busca-abas" role="tablist">
          <button role="tab" aria-selected={aba === 'localizar'} onClick={() => setAba('localizar')}><Icone nome="busca" tam={15} />Localizar e substituir</button>
          <button role="tab" aria-selected={aba === 'portugues'} onClick={() => setAba('portugues')}><Icone nome="lapis" tam={15} />Português</button>
        </div>
        <button className="btn btn-fantasma btn-p busca-fechar" onClick={aoFechar} aria-label="Fechar (Esc)" title="Fechar (Esc)"><Icone nome="fechar" tam={16} /></button>
      </div>
      {travado && (
        <div className="aviso aviso-erro busca-aviso" role="alert"><Icone nome="cadeado" tam={16} /><span>Laudo já assinado: para trocar textos, reabra a revisão.</span></div>
      )}
      {ultima && (
        <div className="aviso aviso-ok busca-aviso">
          <Icone nome="ok" tam={16} />
          <span className="cresce">{ultima.texto}: {ultima.r.itens === 1 ? '1 item' : `${ultima.r.itens} itens`}.</span>
          <button className="btn btn-p" disabled={gravando} onClick={desfazer}><Icone nome="desfazer" tam={15} />Desfazer</button>
        </div>
      )}
      {aba === 'localizar'
        ? <AbaLocalizar rc={rc} itens={itens} travado={travado} gravando={gravando} gravar={gravar} setBusca={setBusca} foco={foco} />
        : <AbaPortugues rc={rc} itens={itens} travado={travado} gravando={gravando} gravar={gravar} />}
    </aside>
  );
}

// ---------- Localizar e substituir ----------

type Ocorrencia = Trecho & { chave: string; item: ItemB };

function AbaLocalizar({ rc, itens, travado, gravando, gravar, setBusca, foco }: {
  rc: RevisaoCompleta; itens: ItemB[]; travado: boolean; gravando: boolean;
  gravar: (t: TrocaTexto[], d: string) => Promise<boolean>; setBusca: (re: RegExp | null) => void; foco: number;
}) {
  const [termo, setTermo] = useState('');
  const [novo, setNovo] = useState('');
  const [op, setOp] = useState<OpcoesBusca>({ palavraInteira: true, maiusculas: false, semAcento: false });
  const [escopo, setEscopo] = useState('tudo');
  const [fora, setFora] = useState<Set<string>>(new Set());
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => { campo.current?.focus(); campo.current?.select(); }, [foco]);
  const re = useMemo(() => montarBusca(termo, op), [termo, op]);
  useEffect(() => { setBusca(re); }, [re, setBusca]);
  useEffect(() => { setFora(new Set()); }, [termo, op, escopo]);

  const ocorrencias: Ocorrencia[] = useMemo(() => {
    if (!re) return [];
    return itens.filter((i) => escopo === 'tudo' || i.ambienteId === escopo)
      .flatMap((i) => acharNoTexto(i.texto, re).map((t) => ({ ...t, item: i, chave: `${i.id}:${t.inicio}` })));
  }, [re, itens, escopo]);
  const porItem = useMemo(() => {
    const m = new Map<string, Ocorrencia[]>();
    for (const o of ocorrencias) m.set(o.item.id, [...(m.get(o.item.id) ?? []), o]);
    return [...m.values()];
  }, [ocorrencias]);
  const marcadas = ocorrencias.filter((o) => !fora.has(o.chave));
  const itensMarcados = new Set(marcadas.map((o) => o.item.id)).size;

  const alternar = (chaves: string[], ligar: boolean) => setFora((f) => {
    const n = new Set(f);
    for (const c of chaves) { if (ligar) n.delete(c); else n.add(c); }
    return n;
  });

  async function trocar() {
    const trocas: TrocaTexto[] = [];
    const vazios: string[] = [];
    for (const lista of porItem) {
      const sel = lista.filter((o) => !fora.has(o.chave));
      if (!sel.length) continue;
      const i = lista[0].item;
      const texto = substituirNoTexto(i.texto, sel, novo, op);
      if (!texto.trim()) { vazios.push(i.nome); continue; }
      if (texto.trim() === i.texto.trim()) continue;
      const alteracoes: AlteracaoIa[] = [{ de: termo, para: novo, motivo: 'Localizar e substituir', tipo: 'escrita' }];
      trocas.push({ item_id: i.id, ambiente: i.ambiente, item: i.nome, texto_antes: i.texto, texto_novo: texto, alteracoes });
    }
    if (vazios.length && !trocas.length) return;
    if (await gravar(trocas, `"${termo.trim()}" → "${novo.trim() || '(apagado)'}"`)) setFora(new Set());
  }

  const n = ocorrencias.length;
  return (
    <div className="busca-corpo">
      <form className="busca-campos" onSubmit={(e) => { e.preventDefault(); if (marcadas.length && !travado) void trocar(); }}>
        <label className="campo">
          <span>Procurar</span>
          <input ref={campo} value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Ex.: fechadura completa" autoComplete="off" spellCheck={false} />
        </label>
        <label className="campo">
          <span>Trocar por</span>
          <input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Deixe vazio para apagar" autoComplete="off" />
        </label>
        <div className="busca-opcoes">
          <label><input type="checkbox" checked={op.palavraInteira} onChange={(e) => setOp({ ...op, palavraInteira: e.target.checked })} />Palavra inteira</label>
          <label><input type="checkbox" checked={op.maiusculas} onChange={(e) => setOp({ ...op, maiusculas: e.target.checked })} />Maiúsculas/minúsculas</label>
          <label><input type="checkbox" checked={op.semAcento} onChange={(e) => setOp({ ...op, semAcento: e.target.checked })} />Ignorar acentos</label>
          <select value={escopo} onChange={(e) => setEscopo(e.target.value)} aria-label="Onde procurar">
            <option value="tudo">Vistoria inteira</option>
            {rc.laudo.ambientes.map((a) => <option key={a.id} value={a.id}>{a.numero}. {a.nome}</option>)}
          </select>
        </div>
      </form>

      <div className="busca-resumo">
        {!re ? <span className="suave">Digite o que procurar. A troca vale só para o texto dos itens.</span>
          : n === 0 ? <span className="suave">Nada encontrado{escopo === 'tudo' ? '' : ' neste ambiente'}.</span>
            : <>
              <span><b>{n}</b> {n === 1 ? 'ocorrência' : 'ocorrências'} em <b>{porItem.length}</b> {porItem.length === 1 ? 'item' : 'itens'}</span>
              <span className="cresce" />
              {fora.size > 0
                ? <button className="btn btn-fantasma btn-p" onClick={() => setFora(new Set())}>Marcar todas</button>
                : <button className="btn btn-fantasma btn-p" onClick={() => setFora(new Set(ocorrencias.map((o) => o.chave)))}>Desmarcar todas</button>}
            </>}
      </div>

      <div className="busca-lista">
        {porItem.map((lista) => {
          const i = lista[0].item;
          const todasDentro = lista.every((o) => !fora.has(o.chave));
          return (
            <div key={i.id} className="busca-item">
              <div className="busca-item-cab">
                <input type="checkbox" checked={todasDentro} aria-label={`Trocar em ${i.ambiente} › ${i.nome}`}
                  ref={(el) => { if (el) el.indeterminate = !todasDentro && lista.some((o) => !fora.has(o.chave)); }}
                  onChange={(e) => alternar(lista.map((o) => o.chave), e.target.checked)} />
                <button className="busca-item-nome" onClick={() => irParaItem(i.id)} title="Ir para o item">
                  <span className="suave">{i.numero}</span> {i.ambiente} › <b>{i.nome}</b>
                </button>
              </div>
              {lista.map((o) => {
                const { antes, depois } = contexto(i.texto, o);
                const r = trocaDe(o, novo, op);
                const dentro = !fora.has(o.chave);
                return (
                  <label key={o.chave} className={`busca-oc${dentro ? '' : ' fora'}`}>
                    <input type="checkbox" checked={dentro} onChange={(e) => alternar([o.chave], e.target.checked)} />
                    <span className="busca-trecho">
                      {antes}<del>{o.achado}</del>{dentro && r ? <ins>{r}</ins> : null}{depois}
                    </span>
                  </label>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="busca-rodape">
        <span className="suave mini">Fica registrado como correção do revisor; o texto do app não é apagado.</span>
        <button className="btn btn-marinho" disabled={travado || gravando || !marcadas.length} onClick={() => void trocar()}>
          {gravando ? 'Trocando…' : marcadas.length ? `Trocar ${marcadas.length === 1 ? '1 ocorrência' : `${marcadas.length} ocorrências`}${itensMarcados > 1 ? ` (${itensMarcados} itens)` : ''}` : 'Trocar'}
        </button>
      </div>
    </div>
  );
}

// ---------- Português ----------

type ProblemaItem = Problema & { item: ItemB; chave: string; grupo: string };
const ORDEM_TIPO: TipoProblema[] = ['ortografia', 'concordancia', 'acordo', 'uso', 'pontuacao'];

function AbaPortugues({ rc, itens, travado, gravando, gravar }: {
  rc: RevisaoCompleta; itens: ItemB[]; travado: boolean; gravando: boolean; gravar: (t: TrocaTexto[], d: string) => Promise<boolean>;
}) {
  const aviso = useAviso();
  const ignorados = useMemo(() => {
    if (!IGNORADOS.has(rc.resumo.id)) IGNORADOS.set(rc.resumo.id, new Set());
    return IGNORADOS.get(rc.resumo.id)!;
  }, [rc.resumo.id]);
  const [versaoIgn, setVersaoIgn] = useState(0);
  const [dic, setDic] = useState<Set<string> | null>(null);
  const [erradas, setErradas] = useState<Record<string, string[]> | null>(null);
  const [erroDic, setErroDic] = useState('');
  const [aberto, setAberto] = useState<TipoProblema | null>(null);

  useEffect(() => {
    let vivo = true;
    dados.dicionarioRenova().then((l) => vivo && setDic(new Set(l.map((p) => p.toLowerCase()))), () => vivo && setDic(new Set()));
    return () => { vivo = false; };
  }, []);

  // palavras de todos os itens → dicionário (no Worker)
  const chaveTextos = itens.map((i) => i.texto).join('\u0001');
  useEffect(() => {
    if (!dic) return;
    let vivo = true;
    const ws = new Set<string>();
    for (const i of itens) for (const p of palavrasParaConferir(i.texto)) if (!dic.has(p.w.toLowerCase())) ws.add(p.w);
    setErroDic('');
    conferirPalavras([...ws]).then((r) => vivo && setErradas(r), (e) => { if (vivo) { setErroDic(mensagemErro(e)); setErradas({}); } });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveTextos, dic]);

  const problemas: ProblemaItem[] = useMemo(() => {
    const out: ProblemaItem[] = [];
    for (const i of itens) {
      const regras = revisarRegras(i.texto);
      const orto: Problema[] = [];
      if (erradas) {
        for (const p of palavrasParaConferir(i.texto)) {
          const sug = erradas[p.w];
          if (!sug || dic?.has(p.w.toLowerCase())) continue;
          const [prim, ...outras] = sug.map((s) => caixaDaPalavra(p.w, s));
          orto.push({ inicio: p.i, fim: p.f, achado: p.w, sugestao: prim ?? '', outras, tipo: 'ortografia',
            motivo: prim ? 'Palavra fora do dicionário do português do Brasil.' : 'Palavra fora do dicionário (sem sugestão).' });
        }
      }
      for (const p of semSobreposicao([...regras, ...orto])) {
        const grupo = `${p.tipo}|${p.achado}|${p.sugestao}`;
        if (ignorados.has(grupo) || ignorados.has(`palavra|${p.achado.toLowerCase()}`)) continue;
        out.push({ ...p, item: i, chave: `${i.id}:${p.inicio}`, grupo });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, erradas, dic, versaoIgn]);

  const porGrupo = useMemo(() => {
    const m = new Map<string, ProblemaItem[]>();
    for (const p of problemas) m.set(p.grupo, [...(m.get(p.grupo) ?? []), p]);
    return m;
  }, [problemas]);
  const porTipo = ORDEM_TIPO.map((t) => [t, problemas.filter((p) => p.tipo === t)] as const).filter(([, l]) => l.length);

  async function aplicar(lista: ProblemaItem[], descricao: string, troca?: string) {
    const porItem = new Map<string, ProblemaItem[]>();
    for (const p of lista) if (troca ?? p.sugestao) porItem.set(p.item.id, [...(porItem.get(p.item.id) ?? []), p]);
    const trocas: TrocaTexto[] = [];
    for (const ps of porItem.values()) {
      const i = ps[0].item;
      const trechos = ps.map((p) => ({ inicio: p.inicio, fim: p.fim, achado: p.achado, novo: troca ?? p.sugestao }));
      const texto = substituirNoTexto(i.texto, trechos, '', { palavraInteira: false, maiusculas: true, semAcento: false });
      if (!texto.trim() || texto.trim() === i.texto.trim()) continue;
      const alteracoes: AlteracaoIa[] = ps.map((p) => ({ de: p.achado, para: troca ?? p.sugestao, motivo: `Português: ${ROTULO_TIPO[p.tipo].toLowerCase()}`, tipo: 'escrita' }));
      trocas.push({ item_id: i.id, ambiente: i.ambiente, item: i.nome, texto_antes: i.texto, texto_novo: texto, alteracoes });
    }
    await gravar(trocas, descricao);
  }
  function ignorar(chave: string) {
    ignorados.add(chave);
    setVersaoIgn((v) => v + 1);
  }
  async function noDicionario(p: string) {
    try {
      await dados.incluirNoDicionario(p);
      setDic((d) => new Set([...(d ?? []), p.toLowerCase()]));
      aviso(`"${p}" entrou no dicionário da Renova.`);
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }

  const carregando = !erradas && !erroDic;
  return (
    <div className="busca-corpo">
      <div className="busca-resumo">
        {carregando
          ? <span className="suave">Carregando o dicionário de português (só na primeira vez)…</span>
          : problemas.length
            ? <span><b>{problemas.length}</b> {problemas.length === 1 ? 'ponto' : 'pontos'} de português em <b>{new Set(problemas.map((p) => p.item.id)).size}</b> itens</span>
            : <span className="txt-ok"><Icone nome="ok" tam={15} /> Nenhum erro de português encontrado.</span>}
      </div>
      {erroDic && <div className="aviso aviso-erro busca-aviso"><Icone nome="alerta" tam={16} /><span>{erroDic} A concordância e as outras regras continuam valendo.</span></div>}
      <div className="busca-lista">
        {porTipo.map(([tipo, lista]) => {
          const ver = aberto === tipo || porTipo.length === 1 || lista.length <= 6;
          const grupos = [...new Set(lista.map((p) => p.grupo))];
          return (
            <section key={tipo} className="pt-tipo">
              <div className="pt-tipo-cab">
                <button className="pt-tipo-nome" onClick={() => setAberto(aberto === tipo ? null : tipo)} aria-expanded={ver}>
                  <Icone nome={ver ? 'baixo' : 'avancar'} tam={14} />{ROTULO_TIPO[tipo]} <span className="selo">{lista.length}</span>
                </button>
                {tipo !== 'ortografia' && lista.length > 1 && (
                  <button className="btn btn-fantasma btn-p" disabled={travado || gravando} onClick={() => void aplicar(lista, `${ROTULO_TIPO[tipo]} corrigida`)}>
                    Corrigir todos ({lista.length})
                  </button>
                )}
              </div>
              {ver && grupos.map((g) => {
                const ps = porGrupo.get(g)!.filter((p) => p.tipo === tipo);
                const p = ps[0];
                const { antes, depois } = contexto(p.item.texto, p, 34);
                return (
                  <div key={g} className="pt-linha">
                    <div className="pt-trecho">
                      {antes}<del>{p.achado}</del>{p.sugestao ? <ins>{p.sugestao}</ins> : null}{depois}
                    </div>
                    <div className="pt-info">
                      <button className="busca-item-nome" onClick={() => irParaItem(p.item.id)} title="Ir para o item">
                        {p.item.ambiente} › {p.item.nome}{ps.length > 1 ? ` e mais ${ps.length - 1}` : ''}
                      </button>
                      <span className="suave mini">{p.motivo}</span>
                    </div>
                    <div className="pt-acoes">
                      {p.sugestao && (
                        <button className="btn btn-ok btn-p" disabled={travado || gravando} onClick={() => void aplicar([p], `"${p.achado}" → "${p.sugestao}"`)}>Trocar</button>
                      )}
                      {p.sugestao && ps.length > 1 && (
                        <button className="btn btn-p" disabled={travado || gravando} onClick={() => void aplicar(ps, `"${p.achado}" → "${p.sugestao}"`)}>Trocar todas ({ps.length})</button>
                      )}
                      {p.outras?.map((o) => (
                        <button key={o} className="btn btn-fantasma btn-p" disabled={travado || gravando} title={`Trocar por "${o}"`}
                          onClick={() => void aplicar(ps, `"${p.achado}" → "${o}"`, o)}>{o}</button>
                      ))}
                      {tipo === 'ortografia' && (
                        <button className="btn btn-fantasma btn-p" title="A palavra está certa: o painel não aponta mais (para toda a equipe)" onClick={() => void noDicionario(p.achado)}>Adicionar ao dicionário</button>
                      )}
                      <button className="btn btn-fantasma btn-p" onClick={() => ignorar(tipo === 'ortografia' ? `palavra|${p.achado.toLowerCase()}` : g)}>Ignorar</button>
                    </div>
                  </div>
                );
              })}
              {!ver && <button className="btn btn-fantasma btn-p pt-mais" onClick={() => setAberto(tipo)}>Ver os {lista.length}</button>}
            </section>
          );
        })}
      </div>
      <div className="busca-rodape">
        <span className="suave mini">Revisão sem IA: dicionário do português do Brasil (VERO/LibreOffice) e regras da norma-padrão. Confira antes de trocar.</span>
      </div>
    </div>
  );
}
