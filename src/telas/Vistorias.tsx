// Vistorias: a tela "guarda-chuva" do agendamento ao laudo liberado. Junta a antiga Lista e a antiga Revisão
// (Revisão = etapa "Em revisão" da esteira). Tudo fica no endereço: o menu abre /vistorias?etapa=revisao etc.
// Gestor: rv_vistorias_painel (uma chamada). Imobiliária: só as dela, 4 etapas, sem ações de edição.
import { useEffect, useMemo, useState, useRef } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { carregarPainel, liberarLinha, rotuloEtapa, ETAPAS_IMOB, ETAPAS_V, ROTULO_ALERTA, type LinhaV } from '../dados/painelVistorias';
import { EVENTO_ATRIBUIDO } from './vistorias/SeletorVistoriador';
import { Topo } from '../ui/Layout';
import { AbasMinhasVistorias } from '../ui/AbasMinhasVistorias';
import { irNoPortal, usePodeNoPortal } from '../ui/portal';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, useAviso, useCarregar } from '../ui/comum';
import { dataBr, mensagemErro, rotuloTipo } from '../util';
import { Esteira } from './vistorias/Esteira';
import { VisoesSalvas } from './vistorias/Visoes';
import { Pivos } from './vistorias/Pivos';
import { Lista, Vazio } from './vistorias/Lista';
import { Tabela } from './vistorias/Tabela';
import { ProvedorBalao } from './vistorias/kit';
import { ROTULO_PERIODO, useEstadoVistorias, type Periodo } from './vistorias/estado';
import { nomeImob, nomeLugar } from './vistorias/rotulos';
import './vistorias/vistorias.css';

function lerPref(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function gravarPref(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ }
}

/** Gráficos nesta tela: desligados — tudo que é indicador fica em /indicadores. */
const GRAFICOS_AQUI: boolean = false;

export default function Vistorias() {
  const conta = useConta();
  // a Correção virou tela própria (/correcao); o endereço antigo (?area=correcao) leva para lá com os mesmos filtros
  const local = useLocation();
  const qsArea = new URLSearchParams(local.search);
  if (conta.gestor && qsArea.get('area') === 'correcao') {
    qsArea.delete('area');
    return <Navigate to={`/correcao${qsArea.size ? `?${qsArea}` : ''}`} replace />;
  }
  return <TodasVistorias />;
}

function TodasVistorias() {
  const conta = useConta();
  const pdfsPortal = usePodeNoPortal('vpdfs');
  const imob = !conta.gestor;
  // tela simplificada (MODO_SIMPLES): período, busca, etapa e a lista — sem gráficos, esteira, visões nem filtros extras
  const simples = conta.simples;
  const aviso = useAviso();
  const est = useEstadoVistorias();
  const { de, ate, filtros, mudar } = est;
  // Imobiliária (Tiago, 01/12/2026): a tela abre sempre nas LIBERADAS, que é o que ela procura primeiro. As outras
  // etapas (em campo, agendada…) ela escolhe no filtro. Endereço que já traz etapa, alerta ou busca é respeitado.
  const abriu = useRef(false);
  useEffect(() => {
    if (abriu.current) return;
    abriu.current = true;
    if (imob && !filtros.etapa && !filtros.alerta && !filtros.busca) mudar({ etapa: 'liberada' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const chave = JSON.stringify([de, ate, filtros, conta.escopo.imobId]);
  const { dados: p, erro, carregando, recarregar } = useCarregar(
    () => carregarPainel(de, ate, filtros, conta.escopo, conta.imob?.nome ?? null), [chave], [chave], { aoVivo: 30000 });
  const membros = useCarregar(() => (conta.gestor ? dados.membros() : Promise.resolve([])), [conta.gestor]);
  useEffect(() => {
    window.addEventListener(EVENTO_ATRIBUIDO, recarregar);
    return () => window.removeEventListener(EVENTO_ATRIBUIDO, recarregar);
  }, [recarregar]);
  const imobs = useCarregar(() => (conta.gestor ? dados.imobiliarias() : Promise.resolve([])), [conta.gestor]);
  const [liberando, setLiberando] = useState<string | null>(null);
  // Gráficos (visão geral) e filtros extras recolhidos: a lista aparece já na primeira tela (Tiago, 03/11/2026).
  const [graficos, setGraficos] = useState(() => lerPref('rv.vt.graficos') === '1');
  const [maisFiltros, setMaisFiltros] = useState(() => lerPref('rv.vt.filtros') === '1');
  const trocarGraficos = () => setGraficos((v) => { gravarPref('rv.vt.graficos', v ? '0' : '1'); return !v; });
  const trocarFiltros = () => setMaisFiltros((v) => { gravarPref('rv.vt.filtros', v ? '0' : '1'); return !v; });

  // busca com folga (não recarrega a cada tecla)
  const [busca, setBusca] = useState(filtros.busca ?? '');
  useEffect(() => setBusca(filtros.busca ?? ''), [filtros.busca]);
  useEffect(() => {
    const t = setTimeout(() => { if ((filtros.busca ?? '') !== busca.trim()) mudar({ q: busca.trim() || null }); }, 400);
    return () => clearTimeout(t);
  }, [busca, filtros.busca, mudar]);

  async function liberar(l: LinhaV) {
    if (!confirm(`Liberar o laudo ${l.codigo_rv ?? ''} (${l.endereco ?? ''}) para a imobiliária?`)) return;
    setLiberando(l.chave);
    try {
      await liberarLinha(l, (id) => dados.liberar(id));
      aviso('Laudo liberado.');
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setLiberando(null);
    }
  }

  const etapas = imob ? ETAPAS_IMOB : ETAPAS_V;
  const extras = [filtros.tipo, filtros.vistoriador, filtros.imob, filtros.cidade, filtros.regiao].filter(Boolean).length;
  const filtrosAbertos = maisFiltros || extras > 0;
  const nomeImobSel = (id: string) => (id === '-' ? 'Sem imobiliária' : nomeImob(imobs.dados?.find((i) => i.id === id)?.nome ?? p?.grupos.imob.find((g) => g.chave === id)?.nome ?? id));
  const nomeVist = (e: string) => membros.dados?.find((m) => m.email.toLowerCase() === e)?.nome ?? e;
  const ativos = useMemo(() => {
    const a: { k: string; t: string; limpar: Record<string, null> }[] = [];
    if (filtros.etapa) a.push({ k: 'etapa', t: `Etapa: ${rotuloEtapa(filtros.etapa, imob)}`, limpar: { etapa: null } });
    if (filtros.alerta) a.push({ k: 'alerta', t: ROTULO_ALERTA[filtros.alerta], limpar: { alerta: null } });
    if (filtros.imob) a.push({ k: 'imob', t: `Imobiliária: ${nomeImobSel(filtros.imob)}`, limpar: { imob: null } });
    if (filtros.cidade) a.push({ k: 'cidade', t: `Cidade: ${filtros.cidade === '-' ? 'sem cidade' : nomeLugar(filtros.cidade)}`, limpar: { cidade: null } });
    if (filtros.regiao) a.push({ k: 'regiao', t: `Região: ${filtros.regiao === '-' ? 'sem região' : nomeLugar(filtros.regiao)}`, limpar: { regiao: null } });
    if (filtros.tipo) a.push({ k: 'tipo', t: `Tipo: ${rotuloTipo(filtros.tipo)}`, limpar: { tipo: null } });
    if (filtros.vistoriador) a.push({ k: 'vist', t: `Vistoriador: ${nomeVist(filtros.vistoriador)}`, limpar: { vist: null } });
    if (filtros.busca) a.push({ k: 'q', t: `Busca: “${filtros.busca}”`, limpar: { q: null } });
    return a;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtros, imob, imobs.dados, membros.dados, p]);

  // Imobiliária e Vistoriador: nos filtros extras da tela completa e sempre à vista na simplificada (Tiago, 30/11/2026)
  const selImobVist = (
            <>
              <select className="entrada" value={filtros.vistoriador ?? ''} onChange={(e) => mudar({ vist: e.target.value || null })} aria-label="Vistoriador">
                <option value="">Todos os vistoriadores</option>
                {(membros.dados ?? []).map((m) => <option key={m.email} value={m.email.toLowerCase()}>{m.nome}</option>)}
              </select>
              <select className="entrada" value={filtros.imob ?? ''} onChange={(e) => mudar({ imob: e.target.value || null })} aria-label="Imobiliária">
                <option value="">Todas as imobiliárias</option>
                {(p?.grupos.imob ?? []).filter((g) => g.chave !== '-').map((g) => <option key={g.chave} value={g.chave}>{nomeImob(g.nome)} ({g.total})</option>)}
                {/* as demais imobiliárias cadastradas, sem vistoria no período: sempre dá para escolher qualquer uma */}
                {(imobs.dados ?? []).filter((i) => !(p?.grupos.imob ?? []).some((g) => g.chave === i.id))
                  .sort((a, b) => nomeImob(a.nome).localeCompare(nomeImob(b.nome)))
                  .map((i) => <option key={i.id} value={i.id}>{nomeImob(i.nome)}</option>)}
                {filtros.imob && filtros.imob !== '-' && !(p?.grupos.imob ?? []).some((g) => g.chave === filtros.imob) && !(imobs.dados ?? []).some((i) => i.id === filtros.imob) && <option value={filtros.imob}>{nomeImobSel(filtros.imob)}</option>}
                <option value="-">Sem imobiliária</option>
              </select>
            </>
  );
  const sub = simples ? 'Procure, abra, imprima e agende' : imob
    ? `As vistorias da ${conta.imob?.nome ?? 'imobiliária'}: agendadas, em andamento, em revisão e liberadas`
    : 'Do agendamento ao laudo liberado — tudo, por imobiliária, por cidade e por região';

  return (
    <ProvedorBalao>
      <div className="vt">
        <Topo titulo="Vistorias" sub={sub}>
          {conta.gestor && !simples && pdfsPortal && <button className="btn" onClick={() => irNoPortal('vpdfs')}><Icone nome="imprimir" tam={16} />PDFs das rescisões</button>}
          {conta.gestor && !simples && <Link className="btn" to="/vistorias/importar-guess"><Icone nome="foto" tam={16} />Importar entrada da Guess</Link>}
          {conta.gestor && !simples && <Link className="btn" to="/vistorias/testar-laudo"><Icone nome="vistoria" tam={16} />Testar leitura de laudo</Link>}
          <Link className="btn btn-primario" to="/agenda/novo"><Icone nome="mais_" tam={16} />{imob ? 'Agendar vistoria' : 'Nova vistoria'}</Link>
        </Topo>
        {imob && <AbasMinhasVistorias />}

        <div className="vt-barra" role="search" aria-label="Período e filtros">
          <div className="vt-seg" role="group" aria-label="Período">
            {(Object.keys(ROTULO_PERIODO) as Periodo[]).map((k) => (
              <button key={k} aria-pressed={est.periodo === k}
                onClick={() => mudar(k === 'pers' ? { periodo: k, de, ate } : { periodo: k === '30d' ? null : k, de: null, ate: null })}>{ROTULO_PERIODO[k]}</button>
            ))}
          </div>
          {est.periodo === 'pers' && (
            <span className="vt-datas">
              <input className="entrada" type="date" value={de} max={ate} aria-label="De" onChange={(e) => e.target.value && mudar({ de: e.target.value })} />
              <span className="suave">até</span>
              <input className="entrada" type="date" value={ate} min={de} aria-label="Até" onChange={(e) => e.target.value && mudar({ ate: e.target.value })} />
            </span>
          )}
          <div className="busca">
            <Icone nome="busca" />
            <input className="entrada" style={{ width: '100%' }} placeholder="Código, endereço, imobiliária…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
          </div>
          <select className="entrada" value={filtros.etapa ?? ''} onChange={(e) => mudar({ etapa: e.target.value || null })} aria-label="Situação">
            <option value="">Todas as etapas</option>
            {etapas.map((x) => <option key={x} value={x}>{rotuloEtapa(x, imob)}</option>)}
          </select>
          {!simples && <button type="button" className={`btn${filtrosAbertos ? ' ativo' : ''}`} aria-expanded={filtrosAbertos} onClick={trocarFiltros}>
            <Icone nome="filtro" tam={16} />Filtros{extras ? ` (${extras})` : ''}
          </button>}
        </div>
        {simples && !imob && (
          <div className="vt-barra vt-barra-extra" aria-label="Filtrar por imobiliária e vistoriador">{selImobVist}</div>
        )}
        {filtrosAbertos && !simples && (
        <div className="vt-barra vt-barra-extra" aria-label="Mais filtros">
          <select className="entrada" value={filtros.tipo ?? ''} onChange={(e) => mudar({ tipo: e.target.value || null })} aria-label="Tipo">
            <option value="">Todos os tipos</option>
            {['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'].map((t) => <option key={t} value={t}>{rotuloTipo(t)}</option>)}
          </select>
          {!imob && selImobVist}
          <select className="entrada" value={filtros.cidade ?? ''} onChange={(e) => mudar({ cidade: e.target.value || null })} aria-label="Cidade">
            <option value="">Todas as cidades</option>
            {(p?.grupos.cidade ?? []).filter((g) => g.chave !== '-').map((g) => <option key={g.chave} value={g.chave}>{nomeLugar(g.nome)} ({g.total})</option>)}
          </select>
          <select className="entrada" value={filtros.regiao ?? ''} onChange={(e) => mudar({ regiao: e.target.value || null })} aria-label="Região">
            <option value="">Todas as regiões</option>
            {(p?.grupos.regiao ?? []).filter((g) => g.chave !== '-').map((g) => <option key={g.chave} value={g.chave}>{nomeLugar(g.nome)} ({g.total})</option>)}
          </select>
        </div>
        )}
        {!simples && <VisoesSalvas imob={imob} />}

        {ativos.length > 0 && (
          <div className="vt-filtros-ativos" aria-label="Filtros ativos">
            {ativos.map((f) => <button key={f.k} className="vt-filtro" onClick={() => mudar(f.limpar)} title="Tirar este filtro">{f.t}<Icone nome="fechar" tam={14} /></button>)}
            {ativos.length > 1 && <button className="btn btn-fantasma" onClick={() => mudar({ etapa: null, alerta: null, imob: null, cidade: null, regiao: null, tipo: null, vist: null, q: null })}>Limpar tudo</button>}
          </div>
        )}

        <FalhaAtualizar erro={erro} dados={p} tentar={recarregar} />
      {erro && !p ? <Erro erro={erro} tentar={recarregar} /> : !p ? <Carregando texto="Carregando as vistorias…" /> : (
          <div className={carregando ? 'vt-recarregando' : ''}>
            {p.aviso && <div className="aviso aviso-info" style={{ marginBottom: 12 }}><Icone nome="info" />{p.aviso}</div>}
            {!simples && <Esteira p={p} sel={filtros.etapa} selAlerta={filtros.alerta} imob={imob} aoEscolher={(x) => mudar({ etapa: x, alerta: null })}
              aoAlerta={imob ? undefined : (a) => mudar({ alerta: a })} />}
            {filtros.alerta && !imob && (
              <div className="vt-filtros-ativos" style={{ marginTop: -4 }}>
                <button className="vt-filtro" onClick={() => mudar({ alerta: null })} title="Tirar este filtro">{ROTULO_ALERTA[filtros.alerta]}<Icone nome="fechar" tam={14} /></button>
              </div>
            )}
            {/* os gráficos foram para Indicadores (Tiago, 28/11/2026): aqui fica só a busca, os filtros e a lista */}
            {GRAFICOS_AQUI && !simples && <button type="button" className="vt-graficos-bt" aria-expanded={graficos} onClick={trocarGraficos}>
              <Icone nome={graficos ? 'fechar' : 'grafico'} tam={16} />{graficos ? 'Esconder a visão geral' : 'Visão geral (gráficos, por imobiliária, cidade e região)'}
            </button>}
            {GRAFICOS_AQUI && graficos && !simples && (
              <Pivos p={p} vista={est.vista} cor={est.cor} imob={imob} carregando={false}
                sel={{ imob: filtros.imob, cidade: filtros.cidade, regiao: filtros.regiao }}
                aoVista={(v) => mudar({ vista: v === 'tudo' ? null : v })} aoCor={(c) => mudar({ cor: c === 'etapa' ? null : c })}
                aoGrupo={(dim, c) => mudar({ [dim]: c })} />
            )}
            {est.agrupar === 'tabela'
              ? <Tabela p={p} imob={imob} visao="tabela" aoVisao={(a) => mudar({ agrupar: a === 'tabela' ? null : a })} aoLiberar={liberar} liberando={liberando}
                  titulo={filtros.alerta ? ROTULO_ALERTA[filtros.alerta] : filtros.etapa ? rotuloEtapa(filtros.etapa, imob) : 'Todas as vistorias'}
                  vazio={<Vazio p={p} imob={imob} filtros={filtros} periodo={est.periodo} aoMudar={mudar} />} />
              : <Lista p={p} imob={imob} agrupar={est.agrupar} aoAgrupar={(a) => mudar({ agrupar: a === 'tabela' ? null : a })} filtros={filtros}
                  periodo={est.periodo} aoMudar={mudar} aoLiberar={liberar} liberando={liberando} />}
            <div className="suave mini" style={{ marginTop: 10, textAlign: 'right' }}>
              Período {dataBr(p.periodo.de)} a {dataBr(p.periodo.ate)}{!imob && ` · comparado com ${dataBr(p.periodo.anterior_de)} a ${dataBr(p.periodo.anterior_ate)}`}
            </div>
          </div>
        )}
      </div>
    </ProvedorBalao>
  );
}
