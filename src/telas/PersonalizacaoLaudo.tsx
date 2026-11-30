// Personalização do laudo (white-label) de uma imobiliária — regras em docs/WHITE_LABEL.md.
// Gestor Renova edita (logo, nome de exibição, cores com aviso de contraste, considerações por tipo com marcadores,
// sugestão de reparos, rodapé) e vê a prévia ao vivo da 1ª página do laudo (o mesmo LaudoWeb da página externa).
// Imobiliária: só leitura (a mesma tela, sem edição) — "a imobiliária só consome".
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useConta } from '../conta';
import {
  CONTRASTE_MINIMO, CORES_TIPO, FINAIS_PADRAO, INICIAIS_PADRAO, LEGAL_FINAIS, LEGAL_INICIAIS, LIMITES, PLACEHOLDERS, ROTULO_TIPO, TIPOS,
  ajustarCor, aplicarPersonalizacao, carregarPersonalizacao, contraste, corValida, enviarLogo, formatarContraste, paraGravar,
  renderizar, salvarPersonalizacao, validar, type Personalizacao, type TipoLaudo,
} from '../dados/personalizacao';
import { LaudoWeb } from '../externo/LaudoWeb';
import { carregarLaudoWeb } from '../externo/laudoWebApi';
import type { LaudoWebDados } from '../externo/laudoWebTipos';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, useAviso, useCarregar, useMidia } from '../ui/comum';
import { dataHoraBr, mensagemErro } from '../util';

type Campo = 'consideracoes_iniciais' | 'consideracoes_finais';

export default function PersonalizacaoLaudo({ imobId, nomeImob = '', somenteLeitura }: { imobId: string; nomeImob?: string; somenteLeitura?: boolean }) {
  const conta = useConta();
  const leitura = somenteLeitura ?? !conta.gestor;
  const aviso = useAviso();
  const carga = useCarregar(() => carregarPersonalizacao(imobId, nomeImob), [imobId]);
  const [original, setOriginal] = useState<Personalizacao | null>(null);
  const [p, setP] = useState<Personalizacao | null>(null);
  const [tipo, setTipo] = useState<TipoLaudo>('entrada');
  const [salvando, setSalvando] = useState(false);
  const [logoEnviando, setLogoEnviando] = useState(false);
  const largo = !useMidia('(max-width: 1180px)');

  useEffect(() => {
    if (carga.dados) {
      setOriginal(carga.dados);
      setP(carga.dados);
    }
  }, [carga.dados]);

  const gravar = useMemo(() => (p ? paraGravar(p) : null), [p]);
  const erros = useMemo(() => (gravar ? validar(gravar) : []), [gravar]);
  const alterado = !!(p && original && JSON.stringify(gravar) !== JSON.stringify(paraGravar(original)));

  if (carga.erro) return <section className="card"><h2>Personalização do laudo</h2><Erro erro={carga.erro} tentar={carga.recarregar} /></section>;
  if (!p || !original) return <section className="card"><Carregando texto="Carregando a personalização…" /></section>;

  const mudar = (x: Partial<Personalizacao>) => setP((a) => (a ? { ...a, ...x } : a));
  const mudarTexto = (campo: Campo, t: TipoLaudo, v: string) => setP((a) => (a ? { ...a, [campo]: { ...a[campo], [t]: v } } : a));

  async function salvar() {
    if (!p || erros.length) return;
    setSalvando(true);
    try {
      const novo = await salvarPersonalizacao(imobId, nomeImob, paraGravar(p));
      setOriginal(novo);
      setP(novo);
      aviso(`Personalização salva (versão ${novo.versao}). O próximo PDF de cada laudo sai com ela.`);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  async function logo(arquivo: File | undefined) {
    if (!arquivo) return;
    setLogoEnviando(true);
    try {
      const r = await enviarLogo(imobId, arquivo);
      mudar({ logo_path: r.caminho, logo_url: r.url });
      aviso(`Logo pronto (${r.largura}×${r.altura} px). Confira a prévia e toque em “Salvar”.`);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setLogoEnviando(false);
    }
  }

  const formulario = (
    <div className="pilha" style={{ minWidth: 0 }}>
      {leitura && (
        <div className="aviso aviso-info"><Icone nome="cadeado" /><span>Somente a Renova altera a personalização. Aqui você vê como os seus laudos saem.</span></div>
      )}

      <fieldset className="pl-bloco" disabled={leitura}>
        <legend>Marca da imobiliária</legend>
        <div className="pl-logo">
          <div className="pl-logo-caixa">{p.logo_url ? <img src={p.logo_url} alt="Logo atual" /> : <span className="suave pequeno">Sem logo: o laudo usa o cabeçalho padrão Renova.</span>}</div>
          {!leitura && (
            <div className="pilha-p">
              <label className="btn btn-p" style={{ cursor: 'pointer' }}>
                <Icone nome="foto" tam={16} />{logoEnviando ? 'Enviando…' : p.logo_url ? 'Trocar logo' : 'Enviar logo'}
                <input type="file" accept="image/png,image/jpeg,image/svg+xml" hidden disabled={logoEnviando} onChange={(e) => { logo(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {p.logo_path && <button className="btn btn-p btn-fantasma" onClick={() => mudar({ logo_path: null, logo_url: null })}><Icone nome="lixo" tam={16} />Tirar logo</button>}
            </div>
          )}
        </div>
        <div className="suave pequeno">PNG, JPG ou SVG de até 1 MB, com pelo menos {LIMITES.logo_lado_min} px no menor lado; fundo transparente recomendado. O painel reduz para {LIMITES.logo_lado_max} px (PNG) antes de enviar.</div>
        <label className="campo">
          <span>Nome de exibição no laudo <Contador n={p.nome_exibicao.length} max={LIMITES.nome_exibicao} /></span>
          <input value={p.nome_exibicao} maxLength={LIMITES.nome_exibicao + 10} placeholder={p.nome_cadastro} onChange={(e) => mudar({ nome_exibicao: e.target.value })} />
        </label>
      </fieldset>

      <fieldset className="pl-bloco" disabled={leitura}>
        <legend>Cores da marca</legend>
        <div className="pl-cores">
          <CampoCor rotulo="Cor principal" ajuda="Faixa do topo e barras dos ambientes (texto branco por cima)." valor={p.cor_primaria} aoMudar={(v) => mudar({ cor_primaria: v })} leitura={leitura} />
          <CampoCor rotulo="Cor de destaque" ajuda="Filetes, links, títulos de seção, prazo e números dos itens." valor={p.cor_destaque} aoMudar={(v) => mudar({ cor_destaque: v })} leitura={leitura} />
        </div>
        <div className="pl-tipos">
          <span className="suave pequeno">Cores dos tipos (fixas, iguais para todas as imobiliárias):</span>
          {TIPOS.map((t) => <span key={t} className="pl-pilula" style={{ background: CORES_TIPO[t] }}>{ROTULO_TIPO[t]}</span>)}
        </div>
      </fieldset>

      <fieldset className="pl-bloco" disabled={leitura}>
        <legend>Considerações do laudo</legend>
        <div className="segmento" role="group" aria-label="Tipo de vistoria">
          {TIPOS.map((t) => <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)}>{ROTULO_TIPO[t]}</button>)}
        </div>
        <EditorTexto rotulo="Considerações iniciais" valor={p.consideracoes_iniciais[tipo]} padrao={INICIAIS_PADRAO[tipo]} legal={LEGAL_INICIAIS[tipo]} leitura={leitura} nome={p.nome_exibicao} aoMudar={(v) => mudarTexto('consideracoes_iniciais', tipo, v)} />
        <EditorTexto rotulo="Considerações finais" valor={p.consideracoes_finais[tipo]} padrao={FINAIS_PADRAO[tipo]} legal={LEGAL_FINAIS[tipo]} leitura={leitura} nome={p.nome_exibicao} aoMudar={(v) => mudarTexto('consideracoes_finais', tipo, v)} />
      </fieldset>

      <fieldset className="pl-bloco" disabled={leitura}>
        <legend>Laudo impresso</legend>
        <div className="linha-entre" style={{ flexWrap: 'nowrap' }}>
          <div>
            <div className="forte">Mostrar sugestão de reparos no laudo impresso</div>
            <div className="suave pequeno">Vem desligado. Vale para o PDF e a versão web da entrada e da constatação, e para a lista de reparos por responsável da saída. Na saída, o “reparo necessário” de cada item é o próprio laudo e continua aparecendo.</div>
          </div>
          <label className="chave-liga" aria-label="Mostrar sugestão de reparos no laudo impresso">
            <input type="checkbox" checked={p.mostrar_sugestao_reparos} onChange={(e) => mudar({ mostrar_sugestao_reparos: e.target.checked })} />
            <span />
          </label>
        </div>
        {/* Assinaturas fora do automático (Tiago, 30/11/2026): a imobiliária marca se quiser. */}
        <div className="linha-entre" style={{ flexWrap: 'nowrap' }}>
          <div>
            <div className="forte">Assinatura do vistoriador no laudo</div>
            <div className="suave pequeno">Vem desligada. Marcada, quem fez a vistoria aparece na folha de assinaturas.</div>
          </div>
          <label className="chave-liga" aria-label="Assinatura do vistoriador no laudo">
            <input type="checkbox" checked={p.assinatura_vistoriador === true} onChange={(e) => mudar({ assinatura_vistoriador: e.target.checked })} />
            <span />
          </label>
        </div>
        <div className="linha-entre" style={{ flexWrap: 'nowrap' }}>
          <div>
            <div className="forte">Assinatura da Renova no laudo</div>
            <div className="suave pequeno">Vem desligada. Marcada, a Renova Vistorias aparece na folha de assinaturas.</div>
          </div>
          <label className="chave-liga" aria-label="Assinatura da Renova no laudo">
            <input type="checkbox" checked={p.assinatura_renova === true} onChange={(e) => mudar({ assinatura_renova: e.target.checked })} />
            <span />
          </label>
        </div>
        <div className="campo">
          <span>Onde ficam os medidores no laudo</span>
          <div className="opcoes" role="group" aria-label="Posição dos medidores no laudo">
            <button type="button" className="opcao" aria-pressed={p.medidores_posicao === 'inicio'} onClick={() => mudar({ medidores_posicao: 'inicio' })}>No começo, antes dos ambientes</button>
            <button type="button" className="opcao" aria-pressed={p.medidores_posicao !== 'inicio'} onClick={() => mudar({ medidores_posicao: 'fim' })}>No fim, depois dos ambientes</button>
          </div>
          <span className="ajuda">Energia, água e gás, com a leitura e as fotos. Vale para o PDF e a versão web de todos os tipos de vistoria; a numeração das fotos começa pelos medidores quando ficam no começo.</span>
        </div>
        <label className="campo">
          <span>Linha de contato no rodapé (opcional) <Contador n={p.rodape.length} max={LIMITES.rodape} /></span>
          <input value={p.rodape} maxLength={LIMITES.rodape + 10} placeholder="Ex.: Imobiliária · (15) 0000-0000 · contato@imobiliaria.com.br" onChange={(e) => mudar({ rodape: e.target.value })} />
          <span className="ajuda">A atribuição “Vistoria realizada por Renova Vistorias” continua logo abaixo, menor.</span>
        </label>
      </fieldset>

      {!leitura && (
        <div className="pl-salvar">
          {erros.length > 0 && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erros.join(' ')}</span></div>}
          <div className="linha">
            <button className="btn btn-primario" disabled={!alterado || erros.length > 0 || salvando} onClick={salvar}><Icone nome="ok" />{salvando ? 'Salvando…' : 'Salvar personalização'}</button>
            <button className="btn" disabled={!alterado || salvando} onClick={() => setP(original)}><Icone nome="desfazer" />Descartar alterações</button>
            <span className="suave pequeno cresce">{alterado ? `Salvar cria a versão ${original.versao + 1}. PDFs já gerados não mudam.` : 'Nenhuma alteração.'}</span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <section className="card pilha">
      <div className="linha-entre">
        <div>
          <h2>Personalização do laudo</h2>
          <div className="suave pequeno">O que a imobiliária pode ter de próprio no laudo (PDF e web). Estrutura, cores dos tipos, textos legais, numeração das fotos e QR codes são fixos.</div>
        </div>
        <span className={`selo ${original.personalizada ? 'selo-azul' : 'selo-marinho'}`} title={original.atualizado_em ? `Salva em ${dataHoraBr(original.atualizado_em)}${original.atualizado_por ? ` por ${original.atualizado_por}` : ''}` : undefined}>
          {original.personalizada ? `Versão ${original.versao}` : 'Padrão Renova'}
        </span>
      </div>
      <div style={largo ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 20, alignItems: 'start' } : { display: 'flex', flexDirection: 'column', gap: 16 }}>
        {formulario}
        <Previa p={p} tipo={tipo} fixa={largo} />
      </div>
    </section>
  );
}

function Contador({ n, max }: { n: number; max: number }) {
  return <span className="pl-contador" style={n > max ? { color: 'var(--pendente, #b42318)', fontWeight: 700 } : undefined}>{n}/{max}</span>;
}

function CampoCor({ rotulo, ajuda, valor, aoMudar, leitura }: { rotulo: string; ajuda: string; valor: string; aoMudar: (v: string) => void; leitura: boolean }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  const valida = corValida(valor);
  const c = valida ? contraste(valor) : 0;
  const ok = c >= CONTRASTE_MINIMO;
  return (
    <div className="pl-cor">
      <span className="forte">{rotulo}</span>
      <div className="linha" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <input type="color" aria-label={`${rotulo}: seletor`} value={valida ? valor.toLowerCase() : '#000000'} onChange={(e) => aoMudar(e.target.value.toUpperCase())} disabled={leitura} />
        <input aria-label={`${rotulo}: código`} value={texto} maxLength={7} style={{ width: 100, fontFamily: 'ui-monospace, monospace' }} disabled={leitura}
          onChange={(e) => { const v = e.target.value.trim(); setTexto(v); if (corValida(v)) aoMudar(v.toUpperCase()); }} />
        <span className="pl-amostra" style={{ background: valida ? valor : '#ccc' }}>Texto</span>
      </div>
      {valida ? (
        ok ? <span className="selo selo-verde" style={{ alignSelf: 'flex-start' }}>Contraste {formatarContraste(c)} · AA</span> : (
          <div className="aviso aviso-erro" style={{ padding: '6px 10px' }}>
            <Icone nome="alerta" tam={16} />
            <span>Contraste {formatarContraste(c)} com o branco: ilegível no laudo (mínimo 4,5:1).{!leitura && <> <button type="button" className="btn btn-p" onClick={() => aoMudar(ajustarCor(valor))}>Ajustar para {ajustarCor(valor)}</button></>}</span>
          </div>
        )
      ) : <span className="selo selo-vermelho" style={{ alignSelf: 'flex-start' }}>Use o formato #RRGGBB</span>}
      <span className="suave pequeno">{ajuda}</span>
    </div>
  );
}

function EditorTexto({ rotulo, valor, padrao, legal, leitura, nome, aoMudar }: { rotulo: string; valor: string; padrao: string; legal: string; leitura: boolean; nome: string; aoMudar: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  function inserir(chave: string) {
    const ta = ref.current;
    const marca = `{${chave}}`;
    if (!ta) return aoMudar(valor + marca);
    const ini = ta.selectionStart ?? valor.length;
    const fim = ta.selectionEnd ?? valor.length;
    aoMudar(valor.slice(0, ini) + marca + valor.slice(fim));
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(ini + marca.length, ini + marca.length);
    });
  }
  const exemplo = { imobiliaria: nome || 'a imobiliária', prazo_contestacao: '10 (dez) dias', tipo: 'entrada', endereco: 'Rua Exemplo, 100', codigo: 'REVIST-2026-00000', prazo_obs: 'corridos, a contar da entrega do laudo' };
  return (
    <div className="campo">
      <span className="linha-entre">
        <span>{rotulo} <Contador n={valor.length} max={LIMITES.texto} /></span>
        {!leitura && valor !== padrao && <button type="button" className="btn btn-p btn-fantasma" onClick={() => aoMudar(padrao)}><Icone nome="desfazer" tam={14} />Texto padrão</button>}
      </span>
      <textarea ref={ref} value={valor} rows={5} onChange={(e) => aoMudar(e.target.value)} readOnly={leitura}
        placeholder="Sem texto próprio (só o texto legal fixo abaixo)." />
      {!leitura && (
        <div className="pl-chips" aria-label="Marcadores">
          {PLACEHOLDERS.map((ph) => <button key={ph.chave} type="button" className="pl-chip" title={ph.rotulo} onClick={() => inserir(ph.chave)}>{`{${ph.chave}}`}</button>)}
          <span className="suave pequeno">**negrito** · linha em branco = novo parágrafo</span>
        </div>
      )}
      {legal && (
        <div className="pl-legal">
          <Icone nome="cadeado" tam={14} />
          <span><b>Texto legal fixo</b> — sempre incluído depois do texto acima, não pode ser removido: <span dangerouslySetInnerHTML={{ __html: renderizar(legal, exemplo).join(' ') }} /></span>
        </div>
      )}
    </div>
  );
}

/** 1ª página do laudo de exemplo (fictício) com a personalização aplicada, em escala. */
function Previa({ p, tipo, fixa }: { p: Personalizacao; tipo: TipoLaudo; fixa: boolean }) {
  const base = tipo === 'constatacao' ? 'entrada' : tipo;
  const demo = useCarregar(() => carregarLaudoWeb({ token: `demo-previa-${base}` }, { tipo: base }), [base]);
  const caixa = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const [larg, setLarg] = useState(560);
  const [alt, setAlt] = useState(1200);
  const [inteiro, setInteiro] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      if (caixa.current) setLarg(caixa.current.clientWidth);
      if (corpo.current) setAlt(corpo.current.scrollHeight);
    });
    if (caixa.current) ro.observe(caixa.current);
    if (corpo.current) ro.observe(corpo.current);
    return () => ro.disconnect();
  }, [demo.dados]);

  const laudo = useMemo<LaudoWebDados | null>(() => {
    if (!demo.dados) return null;
    let l = demo.dados.laudo;
    if (tipo === 'constatacao') {
      l = { ...l, tipo: 'constatacao', tipo_rotulo: 'Constatação', cor: CORES_TIPO.constatacao, titulo: 'Laudo de vistoria de constatação',
        contexto: l.contexto ? { ...l.contexto, tipo: 'constatação' } : l.contexto,
        ambientes: l.ambientes.map((a) => ({ ...a, fotos: a.fotos?.map((f) => ({ ...f, rotulo: 'CONSTATAÇÃO' })) })) };
    }
    return aplicarPersonalizacao(l, p);
  }, [demo.dados, p, tipo]);

  const k = Math.min(1, larg / 820);
  const pagina = 1180; // ~ 1ª página do PDF (A4) na largura de 820 px
  const altura = (inteiro ? alt : Math.min(alt, pagina)) * k;
  const estilo: CSSProperties = fixa ? { position: 'sticky', top: 12 } : {};
  return (
    <div style={estilo} className="pilha-p">
      <div className="linha-entre">
        <span className="forte">Prévia · {ROTULO_TIPO[tipo]} <span className="suave pequeno">(laudo fictício)</span></span>
        <button type="button" className="btn btn-p btn-fantasma" onClick={() => setInteiro((x) => !x)}><Icone nome="olho" tam={16} />{inteiro ? 'Só a 1ª página' : 'Laudo inteiro'}</button>
      </div>
      <div ref={caixa} className="pl-previa" style={{ height: laudo ? altura : 240, overflow: 'hidden' }}>
        {demo.erro ? <Erro erro={demo.erro} tentar={demo.recarregar} /> : !laudo ? <Carregando texto="Montando a prévia…" /> : (
          <div ref={corpo} style={{ width: 820, transform: `scale(${k})`, transformOrigin: 'top left' }} aria-label="Prévia do laudo">
            <LaudoWeb laudo={laudo} />
          </div>
        )}
      </div>
    </div>
  );
}
