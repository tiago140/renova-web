// Aba "Ao vivo": números de hoje, alertas mais importantes, mapa (rota planejada, GPS agora e caminho do dia)
// e linha do tempo agendado × real.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { operacao, operacaoGeo, type OpAlerta, type OpMapaVist, type OpParada, type OpPosAgora, type OpResumo } from '../../dados/operacao';
import { Icone } from '../../ui/Icone';
import { irNoPortal, usePodeNoPortal } from '../../ui/portal';
import { Carregando, Erro, FalhaAtualizar, Vazio, useAviso, useCarregar } from '../../ui/comum';
import { diaLongo, hojeIso, mensagemErro, rotuloTipo, somarDias } from '../../util';
import { MapaOperacao, type TrilhaMapa } from './Mapa';
import { Kpi } from './comum';
import { ListaAlertas } from './Alertas';
import {
  ROTULO_STATUS, atrasoClasse, atrasoTexto, corDe, corIdade, duracao, hm, janelaPlanejada, minutosDoDia, textoIdade, urlRotaGoogle,
} from './util';

export default function AoVivo({ tique, resumoHoje, alertas, aoMarcar }: {
  tique: number;
  resumoHoje: { dados?: OpResumo; erro?: unknown; recarregar: () => void };
  alertas: OpAlerta[] | undefined;
  aoMarcar: () => void;
}) {
  const checkinsPortal = usePodeNoPortal('localizacao');
  const hoje = hojeIso();
  const [dia, setDia] = useState(hoje);
  const mapa = useCarregar(() => operacao.mapa(dia), [dia, tique], [dia]);
  const vivo = useCarregar(() => (dia === hoje ? operacao.posicoesAgora() : Promise.resolve(null)), [dia, tique], [dia]);
  const r = resumoHoje.dados;
  const abertos = (alertas ?? []).filter((a) => !a.visto);

  return (
    <>
      {resumoHoje.erro && !r ? <Erro erro={resumoHoje.erro} tentar={resumoHoje.recarregar} /> : !r ? <Carregando /> : (
        <>
          <div className="rotulo-sec" style={{ marginTop: 0 }}>Hoje · {diaLongo(r.hoje.dia)}</div>
          <div className="op-kpis">
            <Kpi valor={r.hoje.agendadas} rotulo="agendadas" icone="agenda" />
            <Kpi valor={r.hoje.em_andamento} rotulo="em andamento" icone="relogio" cor="azul" />
            <Kpi valor={r.hoje.concluidas} rotulo="concluídas" icone="ok" cor="verde" />
            <Kpi valor={r.hoje.atrasadas} rotulo="atrasadas (sem início)" icone="alerta" cor={r.hoje.atrasadas ? 'vermelho' : undefined} />
            <Kpi valor={(vivo.dados ?? []).filter((p) => p.idade_min < 10).length} rotulo="com GPS nos últimos 10 min" icone="mapa" cor="verde"
              dica="Vistoriadores que mandaram posição pelo app ou pelo Renova Campo há menos de 10 minutos." />
            <Kpi valor={abertos.length} rotulo="alertas abertos" icone="alerta" cor={abertos.some((a) => a.gravidade === 'alta') ? 'vermelho' : abertos.length ? 'aviso' : undefined} />
          </div>
        </>
      )}

      {abertos.length > 0 && (
        <section className="card op-sec">
          <div className="linha-entre" style={{ marginBottom: 8 }}>
            <h2>Precisa de atenção</h2>
            <Link to="?aba=alertas" className="pequeno forte">Ver todos ({abertos.length})</Link>
          </div>
          <ListaAlertas alertas={abertos.slice(0, 4)} aoMarcar={aoMarcar} compacta />
        </section>
      )}

      <section className="card op-sec" id="mapa">
        <div className="linha-entre" style={{ marginBottom: 12 }}>
          <div>
            <h2>Mapa do dia</h2>
            <div className="suave pequeno">Paradas numeradas na ordem da agenda · tracejado = rota planejada · ponto com anel = GPS{dia === hoje ? ' agora (clique para ver o caminho)' : ' (última posição do dia)'}</div>
          </div>
          <div className="linha">
            <button className="btn btn-p btn-icone" aria-label="Dia anterior" onClick={() => setDia(somarDias(dia, -1))}><Icone nome="voltar" tam={16} /></button>
            <input className="entrada" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Dia do mapa" style={{ width: 'auto', minHeight: 36 }} />
            <button className="btn btn-p btn-icone" aria-label="Próximo dia" onClick={() => setDia(somarDias(dia, 1))}><Icone nome="avancar" tam={16} /></button>
            {dia !== hoje && <button className="btn btn-p" onClick={() => setDia(hoje)}>Hoje</button>}
            {/* Mapa e check-ins: a lista de chegadas e saídas do dia é a tela do portal. */}
            {checkinsPortal && <button className="btn btn-p" onClick={() => irNoPortal('localizacao')}>Check-ins do dia</button>}
            <BotaoLocalizar tique={tique} aoTerminar={mapa.recarregar} />
          </div>
        </div>
        <FalhaAtualizar erro={mapa.erro} dados={mapa.dados} tentar={mapa.recarregar} />
        {mapa.erro && !mapa.dados ? <Erro erro={mapa.erro} tentar={mapa.recarregar} /> : !mapa.dados ? <Carregando /> : (
          <PainelMapa vistoriadores={mapa.dados.vistoriadores} dia={dia} aoVivo={dia === hoje ? vivo.dados ?? [] : null} />
        )}
      </section>

      {mapa.dados && mapa.dados.vistoriadores.some((v) => v.paradas.length) && (
        <section className="card op-sec">
          <h2>Linha do tempo · {diaLongo(dia)}</h2>
          <div className="suave pequeno" style={{ marginBottom: 12 }}>Contorno = horário agendado · barra cheia = início e fim reais · +min = atrasou para começar</div>
          <LinhaDoTempo vistoriadores={mapa.dados.vistoriadores} dia={dia} />
        </section>
      )}
    </>
  );
}

/** "Localizar endereços sem coordenada (N)": roda um lote da Edge Function geocodificar na hora (o pg_cron já
 * roda sozinho a cada 10 min). Só aparece quando há agendamentos/imóveis sem coordenada ainda não tentados. */
function BotaoLocalizar({ tique, aoTerminar }: { tique: number; aoTerminar: () => void }) {
  const aviso = useAviso();
  const [rodando, setRodando] = useState(false);
  const pend = useCarregar(() => operacaoGeo.geoPendentes(), [tique], []);
  const p = pend.dados;
  const n = p ? p.agenda + p.imoveis : 0;
  if (!n && !rodando) return null;
  const rodar = async () => {
    setRodando(true);
    try {
      const r = await operacaoGeo.geocodificar();
      if (r.ocupado) aviso('A localização automática já está rodando. Os pontos aparecem em instantes.');
      else {
        const achados = (r.agenda?.achados ?? 0) + (r.agenda?.corrigidos ?? 0) + (r.agenda?.do_imovel ?? 0) + (r.imoveis?.achados ?? 0);
        const falhas = (r.agenda?.falhas ?? 0) + (r.imoveis?.falhas ?? 0);
        const restam = (r.restam?.agenda ?? 0) + (r.restam?.imoveis ?? 0);
        aviso(`${achados} endereço(s) localizado(s)${falhas ? ` · ${falhas} não encontrado(s) no mapa` : ''}${restam ? ` · faltam ${restam} (continua sozinho a cada 10 min)` : ''}.`);
      }
      aoTerminar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setRodando(false);
      pend.recarregar();
    }
  };
  return (
    <button className="btn btn-p" onClick={rodar} disabled={rodando || p?.ocupado}
      title="Procura no mapa (OpenStreetMap) os endereços da agenda e dos imóveis que ainda estão sem coordenada. Também roda sozinho a cada 10 minutos.">
      <Icone nome="mapa" tam={16} /> {rodando ? 'Localizando…' : p?.ocupado ? `Localizando endereços (${n})…` : `Localizar endereços sem coordenada (${n})`}
    </button>
  );
}

function PainelMapa({ vistoriadores, dia, aoVivo }: { vistoriadores: OpMapaVist[]; dia: string; aoVivo: OpPosAgora[] | null }) {
  const aviso = useAviso();
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [foco, setFoco] = useState<string | null>(null);
  const [trilha, setTrilha] = useState<TrilhaMapa | null>(null);
  const [carregandoTrilha, setCarregandoTrilha] = useState<string | null>(null);
  useEffect(() => setTrilha(null), [dia]);
  const verCaminho = async (email: string) => {
    if (trilha?.email === email) return setTrilha(null);
    setCarregandoTrilha(email);
    try {
      const pontos = await operacao.trilha(email, dia);
      if (!pontos.length) aviso('Sem pontos de GPS deste vistoriador no dia.');
      setTrilha({ email, pontos });
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setCarregandoTrilha(null);
    }
  };
  const semGeo = vistoriadores.reduce((n, v) => n + v.paradas.filter((p) => p.lat == null).length, 0);
  const total = vistoriadores.reduce((n, v) => n + v.paradas.length, 0);
  const alternar = (k: string) => setOcultos((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });
  const sozinho = (k: string) => {
    setOcultos(new Set(vistoriadores.map((v) => v.email ?? '').filter((x) => x !== k)));
    setFoco(k);
  };

  if (!vistoriadores.length) return <Vazio texto="Nenhuma vistoria agendada neste dia." icone="mapa" />;
  return (
    <div className="op-mapa-grade">
      <MapaOperacao vistoriadores={vistoriadores} ocultos={ocultos} dia={dia} foco={foco} aoVivo={aoVivo} trilha={trilha} aoEscolherVivo={verCaminho} />
      <div className="op-vists">
        {aoVivo && (
          <div className="op-legenda-gps mini">
            <b>GPS agora:</b> <i style={{ background: corIdade(0) }} /> até 10 min <i style={{ background: corIdade(30) }} /> até 1 h <i style={{ background: corIdade(90) }} /> mais antigo
          </div>
        )}
        {trilha && (
          <div className="aviso aviso-info mini">
            <Icone nome="mapa" tam={16} />
            <span className="cresce">Caminho de {vistoriadores.find((v) => v.email === trilha.email)?.nome ?? trilha.email}: {trilha.pontos.length} pontos de GPS{trilha.pontos.length ? ` (${hm(trilha.pontos[0].em)} às ${hm(trilha.pontos[trilha.pontos.length - 1].em)})` : ''}.</span>
            <button className="btn btn-p btn-fantasma" onClick={() => setTrilha(null)}>Fechar</button>
          </div>
        )}
        {ocultos.size > 0 && <button className="btn btn-p btn-fantasma" onClick={() => { setOcultos(new Set()); setFoco(null); }}>Mostrar todos</button>}
        {vistoriadores.map((v, i) => {
          const k = v.email ?? '';
          const cor = v.email ? corDe(i) : '#6b7280';
          const conc = v.paradas.filter((p) => p.status === 'concluida').length;
          const andamento = v.paradas.find((p) => p.status === 'em_andamento');
          const atrasadas = v.paradas.filter((p) => p.status === 'atrasada').length;
          const rota = urlRotaGoogle(v.paradas);
          const gps = aoVivo?.find((p) => p.email === v.email) ?? null;
          return (
            <div key={k || 'sem'} className={`op-vist${ocultos.has(k) ? ' op-vist-oculto' : ''}`} style={{ ['--cor' as string]: cor }}>
              <div className="linha" style={{ gap: 8 }}>
                <button className="op-cor" onClick={() => alternar(k)} aria-pressed={!ocultos.has(k)} title={ocultos.has(k) ? 'Mostrar no mapa' : 'Esconder do mapa'} aria-label={`Mostrar ${v.nome} no mapa`} />
                <button className="op-vist-nome cresce" onClick={() => sozinho(k)} title="Ver só este vistoriador no mapa">{v.nome}</button>
                <span className="mini suave">{conc}/{v.paradas.length}</span>
              </div>
              <div className="op-barra"><i style={{ width: `${v.paradas.length ? (100 * conc) / v.paradas.length : 0}%` }} /></div>
              <div className="mini suave">
                {andamento ? <>Em vistoria desde {hm(andamento.inicio_real)} · {andamento.bairro ?? andamento.endereco}</> : conc === v.paradas.length && conc ? 'Dia concluído' : 'Aguardando próxima'}
                {atrasadas > 0 && <b style={{ color: 'var(--pendente)' }}> · {atrasadas} atrasada{atrasadas > 1 ? 's' : ''}</b>}
              </div>
              <div className="mini suave">
                {gps ? (
                  <><span className="op-ponto-gps" style={{ background: corIdade(gps.idade_min) }} /> GPS {textoIdade(gps.idade_min)} ({hm(gps.em)}){gps.bateria != null ? ` · bateria ${gps.bateria}%` : ''}</>
                ) : v.ultima ? <>Última posição {hm(v.ultima.em)}{v.ultima.bateria != null ? ` · bateria ${v.ultima.bateria}%` : ''}</> : aoVivo ? 'Sem GPS nas últimas 12 h' : 'Sem posição neste dia'}
              </div>
              <div className="linha" style={{ gap: 6 }}>
                {rota && v.paradas.length > 0 && (
                  <a className="btn btn-p op-rota" href={rota} target="_blank" rel="noreferrer"><Icone nome="mapa" tam={15} /> Abrir rota no Google Maps</a>
                )}
                {v.email && (gps || v.ultima) && (
                  <button className="btn btn-p btn-fantasma" onClick={() => verCaminho(v.email!)} disabled={carregandoTrilha === v.email} aria-pressed={trilha?.email === v.email}>
                    {carregandoTrilha === v.email ? 'Carregando…' : trilha?.email === v.email ? 'Esconder caminho' : 'Caminho do dia'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {semGeo > 0 && (
          <div className="aviso mini" style={{ marginTop: 8 }}>
            <Icone nome="info" tam={16} />
            <span>{semGeo} de {total} parada{total > 1 ? 's' : ''} sem localização no mapa (endereço ainda não localizado). Elas aparecem na linha do tempo e entram na rota pelo endereço.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function LinhaDoTempo({ vistoriadores, dia }: { vistoriadores: OpMapaVist[]; dia: string }) {
  const agora = dia === hojeIso() ? minutosDoDia(new Date().toISOString()) : null;
  const lista = vistoriadores.filter((v) => v.paradas.length);
  const todos = lista.flatMap((v) => v.paradas.flatMap((p) => [janelaPlanejada(p)?.[0], janelaPlanejada(p)?.[1], minutosDoDia(p.inicio_real), minutosDoDia(p.fim_real)]))
    .filter((x): x is number => x != null);
  const ini = Math.min(8 * 60, ...todos.map((x) => Math.floor(x / 60) * 60));
  const fim = Math.max(18 * 60, ...todos.map((x) => Math.ceil(x / 60) * 60));
  const pos = (m: number) => `${((m - ini) / (fim - ini)) * 100}%`;
  const larg = (a: number, b: number) => `${(Math.max(b - a, 4) / (fim - ini)) * 100}%`;
  const horas: number[] = [];
  for (let h = ini; h <= fim; h += 60) horas.push(h);

  return (
    <div className="op-tl-rolar">
      <div className="op-tl">
        <div className="op-tl-linha op-tl-cab">
          <div className="op-tl-nome" />
          <div className="op-tl-trilho">
            {horas.map((h) => <span key={h} className="op-tl-hora" style={{ left: pos(h) }}>{h / 60}h</span>)}
          </div>
        </div>
        {lista.map((v) => {
          const i = vistoriadores.indexOf(v);
          const cor = v.email ? corDe(i) : '#6b7280';
          return (
            <div key={v.email ?? 'sem'} className="op-tl-linha">
              <div className="op-tl-nome" style={{ borderLeftColor: cor }}>{v.nome}</div>
              <div className="op-tl-trilho">
                {horas.map((h) => <span key={h} className="op-tl-grade" style={{ left: pos(h) }} />)}
                {agora != null && agora >= ini && agora <= fim && <span className="op-tl-agora" style={{ left: pos(agora) }} title={`Agora ${hm(new Date().toISOString())}`} />}
                {v.paradas.map((p) => <BlocoParada key={p.ordem} p={p} cor={cor} pos={pos} larg={larg} agora={agora} />)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BlocoParada({ p, cor, pos, larg, agora }: { p: OpParada; cor: string; pos: (m: number) => string; larg: (a: number, b: number) => string; agora: number | null }) {
  const plano = janelaPlanejada(p);
  const ri = minutosDoDia(p.inicio_real);
  const rf = minutosDoDia(p.fim_real) ?? (p.status === 'em_andamento' && agora != null ? agora : null);
  const atraso = ri != null && p.previsto ? Math.round((+new Date(p.inicio_real!) - +new Date(p.previsto)) / 60000) : null;
  const titulo = `${p.ordem}. ${rotuloTipo(p.tipo)} · ${p.empresa ?? ''} · agendada ${hm(p.previsto)}`
    + `${p.inicio_real ? ` · início ${hm(p.inicio_real)}` : ''}${p.fim_real ? ` · fim ${hm(p.fim_real)} (${duracao(p.duracao_min)})` : ''} · ${ROTULO_STATUS[p.status]}`;
  return (
    <>
      {plano && (
        <span className={`op-tl-plano op-tl-${p.status}`} style={{ left: pos(plano[0]), width: larg(plano[0], plano[1]), borderColor: cor }} title={titulo}>
          {ri == null && <em>{p.ordem}</em>}
        </span>
      )}
      {ri != null && rf != null && (
        <span className={`op-tl-real${p.status === 'em_andamento' ? ' op-tl-vivo' : ''}`} style={{ left: pos(ri), width: larg(ri, rf), background: cor }} title={titulo}>
          <em>{p.ordem}</em>
        </span>
      )}
      {ri != null && atraso != null && Math.abs(atraso) >= 15 && (
        <span className={`op-tl-delta ${atrasoClasse(atraso)}`} style={{ left: pos(ri) }}>{atrasoTexto(atraso)}</span>
      )}
    </>
  );
}
