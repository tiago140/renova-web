// Vistorias: a tela "guarda-chuva" do agendamento ao laudo liberado. Junta a antiga Lista e a antiga Revisão
// (Revisão = etapa "Em revisão" da esteira). Tudo fica no endereço: o menu abre /vistorias?etapa=revisao etc.
// Gestor: rv_vistorias_painel (uma chamada). Imobiliária: só as dela, 4 etapas, sem ações de edição.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { carregarPainel, liberarLinha, rotuloEtapa, ETAPAS_IMOB, ETAPAS_V, ROTULO_ALERTA, type LinhaV } from '../dados/painelVistorias';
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

// Correção (Tiago, 21/11/2026): a mesa de quem corrige, numa aba desta mesma tela (só equipe Renova).
const Correcao = lazy(() => import('./vistorias/Correcao'));

export default function Vistorias() {
  const conta = useConta();
  const [qs, setQs] = useSearchParams();
  const area = conta.gestor && qs.get('area') === 'correcao' ? 'correcao' : 'todas';
  if (area === 'todas') return <TodasVistorias />;
  return (
    <ProvedorBalao>
      <div className="vt">
        <Topo titulo="Vistorias" sub="Correção: o que chegou do app até o laudo liberado, com prazo e quem está corrigindo">
          <Link className="btn btn-primario" to="/agenda/novo"><Icone nome="mais_" tam={16} />Nova vistoria</Link>
        </Topo>
        <AbasArea area={area} aoTrocar={(a) => setQs(a === 'correcao' ? { area: 'correcao' } : {}, { replace: false })} />
        <Suspense fallback={<Carregando texto="Abrindo a correção…" />}><Correcao /></Suspense>
      </div>
    </ProvedorBalao>
  );
}

function AbasArea({ area, aoTrocar }: { area: 'todas' | 'correcao'; aoTrocar: (a: 'todas' | 'correcao') => void }) {
  return (
    <div className="abas vt-areas" role="tablist" aria-label="Vistorias">
      <button role="tab" aria-selected={area === 'todas'} onClick={() => aoTrocar('todas')}>Todas as vistorias</button>
      <button role="tab" aria-selected={area === 'correcao'} onClick={() => aoTrocar('correcao')}>Correção</button>
    </div>
  );
}

function TodasVistorias() {
  const conta = useConta();
  const [, setQsArea] = useSearchParams();
  const pdfsPortal = usePodeNoPortal('vpdfs');
  const imob = !conta.gestor;
  const aviso = useAviso();
  const est = useEstadoVistorias();
  const { de, ate, filtros, mudar } = est;
  const chave = JSON.stringify([de, ate, filtros, conta.escopo.imobId]);
  const { dados: p, erro, carregando, recarregar } = useCarregar(
    () => carregarPainel(de, ate, filtros, conta.escopo, conta.imob?.nome ?? null), [chave]);
  const membros = useCarregar(() => (conta.gestor ? dados.membros() : Promise.resolve([])), [conta.gestor]);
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

  const sub = imob
    ? `As vistorias da ${conta.imob?.nome ?? 'imobiliária'}: agendadas, em andamento, em revisão e liberadas`
    : 'Do agendamento ao laudo liberado — tudo, por imobiliária, por cidade e por região';

  return (
    <ProvedorBalao>
      <div className="vt">
        <Topo titulo="Vistorias" sub={sub}>
          {conta.gestor && pdfsPortal && <button className="btn" onClick={() => irNoPortal('vpdfs')}><Icone nome="imprimir" tam={16} />PDFs das rescisões</button>}
          <Link className="btn btn-primario" to="/agenda/novo"><Icone nome="mais_" tam={16} />{imob ? 'Agendar vistoria' : 'Nova vistoria'}</Link>
        </Topo>
        {imob && <AbasMinhasVistorias />}
        {conta.gestor && <AbasArea area="todas" aoTrocar={(a) => setQsArea(a === 'correcao' ? { area: 'correcao' } : {}, { replace: false })} />}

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
          <button type="button" className={`btn${filtrosAbertos ? ' ativo' : ''}`} aria-expanded={filtrosAbertos} onClick={trocarFiltros}>
            <Icone nome="filtro" tam={16} />Filtros{extras ? ` (${extras})` : ''}
          </button>
        </div>
        {filtrosAbertos && (
        <div className="vt-barra vt-barra-extra" aria-label="Mais filtros">
          <select className="entrada" value={filtros.tipo ?? ''} onChange={(e) => mudar({ tipo: e.target.value || null })} aria-label="Tipo">
            <option value="">Todos os tipos</option>
            {['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'].map((t) => <option key={t} value={t}>{rotuloTipo(t)}</option>)}
          </select>
          {!imob && (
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
          )}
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
        <VisoesSalvas imob={imob} />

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
            <Esteira p={p} sel={filtros.etapa} selAlerta={filtros.alerta} imob={imob} aoEscolher={(x) => mudar({ etapa: x, alerta: null })}
              aoAlerta={imob ? undefined : (a) => mudar({ alerta: a })} />
            {filtros.alerta && !imob && (
              <div className="vt-filtros-ativos" style={{ marginTop: -4 }}>
                <button className="vt-filtro" onClick={() => mudar({ alerta: null })} title="Tirar este filtro">{ROTULO_ALERTA[filtros.alerta]}<Icone nome="fechar" tam={14} /></button>
              </div>
            )}
            <button type="button" className="vt-graficos-bt" aria-expanded={graficos} onClick={trocarGraficos}>
              <Icone nome={graficos ? 'fechar' : 'grafico'} tam={16} />{graficos ? 'Esconder a visão geral' : 'Visão geral (gráficos, por imobiliária, cidade e região)'}
            </button>
            {graficos && (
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
