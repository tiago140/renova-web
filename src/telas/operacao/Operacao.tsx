// Operação: o controle geral do campo num lugar só (gestor). Abas: Ao vivo (números de hoje, alertas, mapa com
// rota planejada, GPS agora e caminho do dia, linha do tempo), Quadro (etapas), Tempos (período e CSV),
// Metas (+ resumo diário) e Alertas. Por endereço: ?aba=visao (Visão geral, visao/VisaoGeral.tsx) e ?aba=ranking. Atualiza a cada 60 s.
// Contrato do backend: painel/BACKEND.md › "Operação". Pesquisa do portal antigo: painel/OPERACAO.md.
import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { operacao } from '../../dados/operacao';
import { Topo } from '../../ui/Layout';
import { Icone } from '../../ui/Icone';
import { useCarregar, FalhaAtualizar } from '../../ui/comum';
import { noPortal } from '../../ui/portal';
import { hojeIso, inicioSemana, somarDias } from '../../util';
import AoVivo from './AoVivo';
import Quadro from './Quadro';
import Tempos from './Tempos';
import Ranking from './Ranking';
import Metas from './Metas';
import Alertas from './Alertas';
import { BotaoAvisosApp } from './AvisosApp';
import VisaoGeral from './visao/VisaoGeral';
import { hm } from './util';
import './operacao.css';

const ATUALIZA_MS = 60_000;
// Ao vivo (mapa e GPS): mais em tempo real — o app manda posição a cada 1–2 min (Tiago, 25/11/2026).
const ATUALIZA_AOVIVO_MS = 20_000;
const ABAS = [
  // Indicadores centralizados (Tiago, 28/11/2026): aqui fica só o trabalho do dia. Tempos, ranking e visão geral foram
  // para /indicadores (abas Operação e Equipe); quem chega por um endereço antigo é levado para lá.
  ['aovivo', 'Ao vivo'], ['quadro', 'Quadro'], ['alertas', 'Alertas'], ['metas', 'Metas'],
] as const;
// Fora das abas (o portal já tem Relatórios › Indicadores e um ranking só): continuam abrindo pelo endereço
// (/operacao?aba=visao é a aba "Operação" dos Indicadores do portal; ?aba=ranking é o "Ver detalhes" do ranking do portal).
const VISTAS_POR_LINK = { visao: 'Indicadores › Operação', ranking: 'Ranking dos vistoriadores › detalhes da qualidade', tempos: 'Tempos' } as const;
type Aba = (typeof ABAS)[number][0] | keyof typeof VISTAS_POR_LINK;
const abaValida = (a: string | null): a is Aba => !!a && (ABAS.some(([k]) => k === a) || a in VISTAS_POR_LINK);

/** Relógio da tela: muda a cada 60 s (só com a aba visível) e quando o gestor pede. */
function useRelogio(ms: number) {
  const [tique, setTique] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) setTique((x) => x + 1);
    }, ms);
    const vis = () => !document.hidden && setTique((x) => x + 1);
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [ms]);
  return [tique, () => setTique((x) => x + 1)] as const;
}

function OperacaoTela() {
  const hoje = hojeIso();
  const [qs, setQs] = useSearchParams();
  const pedida = qs.get('aba');
  const aba: Aba = abaValida(pedida) ? pedida : 'aovivo';
  const [tique, atualizar] = useRelogio(aba === 'aovivo' ? ATUALIZA_AOVIVO_MS : ATUALIZA_MS);
  // ranking pede mais dados: abre com 30 dias; o resto abre na semana atual
  const [de, setDe] = useState(() => (aba === 'ranking' ? somarDias(hoje, -29) : inicioSemana(hoje)));
  const [ate, setAte] = useState(hoje);
  const [regiao, setRegiao] = useState('');
  const [vAlertas, setVAlertas] = useState(0);

  const regioes = useCarregar(() => operacao.regioes().catch(() => [] as string[]), []);
  const resumoHoje = useCarregar(() => operacao.resumo(hoje, hoje, null), [hoje, tique], [hoje]);
  const alertas = useCarregar(() => operacao.alertas(), [tique, vAlertas], []);
  const usaPeriodo = aba === 'tempos' || aba === 'ranking';
  const resumo = useCarregar(() => (aba === 'tempos' ? operacao.resumo(de, ate, regiao || null) : Promise.resolve(undefined)), [aba, de, ate, regiao, tique], [aba, de, ate, regiao]);
  const tempos = useCarregar(() => (aba === 'tempos' ? operacao.tempos(de, ate, regiao || null) : Promise.resolve(undefined)), [aba, de, ate, regiao, tique], [aba, de, ate, regiao]);
  const quadro = useCarregar(() => (aba === 'quadro' ? operacao.quadro() : Promise.resolve(undefined)), [aba, tique], [aba]);

  const semanaAtual = de === inicioSemana(hoje) && ate === hoje;
  const irPara = (a: Aba) => {
    if (a === 'ranking' && semanaAtual) setDe(somarDias(hoje, -29));
    setQs((q) => { const n = new URLSearchParams(q); n.set('aba', a); return n; }, { replace: true });
  };
  // recarga que falhou (a cada 60 s ou "Atualizar"): os números ficam na tela com a faixa "Não foi possível atualizar"
  const falha = [resumoHoje, alertas, resumo, tempos, quadro].find((c) => c.erro && c.dados != null);
  const abertos = (alertas.dados ?? []).filter((a) => !a.visto);
  const graves = abertos.filter((a) => a.gravidade === 'alta').length;
  const atualizadoEm = resumoHoje.dados?.gerado_em;
  const marcar = () => setVAlertas((x) => x + 1);

  return (
    <>
      <Topo titulo="Operação" sub={<>Controle do campo · atualiza sozinho {aba === 'aovivo' ? 'a cada 20 segundos' : 'a cada minuto'}{atualizadoEm ? ` · última às ${hm(atualizadoEm)}` : ''}</>}>
        <BotaoAvisosApp />
        <button className={`btn btn-p op-sino${abertos.length ? ' op-sino-ativo' : ''}`} onClick={() => irPara('alertas')}
          aria-label={`${abertos.length} alertas abertos`} title="Alertas">
          <Icone nome="alerta" tam={16} /> {abertos.length}
          {graves > 0 && <span className="op-sino-ponto" aria-hidden="true" />}
        </button>
        <Link className="btn btn-p" to={`/operacao/relatorio?de=${de}&ate=${ate}${regiao ? `&regiao=${encodeURIComponent(regiao)}` : ''}`}>
          <Icone nome="imprimir" tam={16} /> Relatório
        </Link>
        <button className="btn btn-p" onClick={atualizar}><Icone nome="refazer" tam={16} /> Atualizar</button>
      </Topo>

      {(aba === 'visao' || aba === 'ranking') && !noPortal && (
        <div className="suave" style={{ marginBottom: 8 }}>{VISTAS_POR_LINK[aba]} · <Link to="/operacao?aba=aovivo">voltar para a Operação</Link></div>
      )}
      <div className="abas" role="tablist" aria-label="Operação">
        {ABAS.map(([k, nome]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => irPara(k)}>
            {nome}{k === 'alertas' && abertos.length > 0 ? <span className={`selo ${graves ? 'selo-vermelho' : 'selo-aviso'}`} style={{ marginLeft: 6 }}>{abertos.length}</span> : null}
          </button>
        ))}
      </div>

      {falha && <FalhaAtualizar erro={falha.erro} dados={falha.dados} tentar={atualizar} />}

      {usaPeriodo && (
        <div className="filtros op-periodo">
          <label className="campo"><span>De</span><input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} /></label>
          <label className="campo"><span>Até</span><input type="date" value={ate} min={de} onChange={(e) => e.target.value && setAte(e.target.value)} /></label>
          <label className="campo"><span>Região</span>
            <select value={regiao} onChange={(e) => setRegiao(e.target.value)}>
              <option value="">Todas</option>
              {(regioes.dados ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <div className="opcoes" style={{ alignSelf: 'flex-end' }}>
            <button className="opcao" aria-pressed={semanaAtual} onClick={() => { setDe(inicioSemana(hoje)); setAte(hoje); }}>Semana</button>
            <button className="opcao" aria-pressed={de === somarDias(hoje, -29) && ate === hoje} onClick={() => { setDe(somarDias(hoje, -29)); setAte(hoje); }}>30 dias</button>
            <button className="opcao" aria-pressed={de === somarDias(hoje, -89) && ate === hoje} onClick={() => { setDe(somarDias(hoje, -89)); setAte(hoje); }}>90 dias</button>
          </div>
        </div>
      )}

      {aba === 'visao' && <VisaoGeral tique={tique} />}
      {aba === 'aovivo' && <AoVivo tique={tique} resumoHoje={resumoHoje} alertas={alertas.dados} aoMarcar={marcar} />}
      {aba === 'quadro' && <Quadro quadro={quadro} />}
      {aba === 'tempos' && <Tempos resumo={resumo} tempos={tempos} de={de} ate={ate} regiao={regiao} semanaAtual={semanaAtual} />}
      {aba === 'ranking' && <Ranking de={de} ate={ate} regiao={regiao} tique={tique} />}
      {aba === 'metas' && <Metas tique={tique} />}
      {aba === 'alertas' && <Alertas alertas={alertas.dados} erro={alertas.erro} recarregar={marcar} />}
    </>
  );
}

/** Endereços antigos de indicadores (visão geral, ranking, tempos) abrem os Indicadores. */
const PARA_INDICADORES: Record<string, string> = { visao: '/indicadores?aba=operacao', ranking: '/indicadores?aba=equipe', tempos: '/indicadores?aba=equipe' };
export default function Operacao() {
  const [qs] = useSearchParams();
  const destino = PARA_INDICADORES[qs.get('aba') ?? ''];
  return destino ? <Navigate to={destino} replace /> : <OperacaoTela />;
}
