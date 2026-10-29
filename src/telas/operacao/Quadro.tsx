// Aba "Quadro": cada vistoria numa coluna da sua etapa, com o tempo que está parada ali (vermelho = passou do limite).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { EtapaQuadro, OpCartao, OpQuadro } from '../../dados/operacao';
import { Carregando, Erro } from '../../ui/comum';
import { rotuloTipo, semAcento } from '../../util';
import { BotaoCsv, Dica } from './comum';
import { csvDe, diaMes, duracao, hm } from './util';

const COLUNAS: { etapa: EtapaQuadro; nome: string; dica: string }[] = [
  { etapa: 'agendada', nome: 'Agendada', dica: 'Hoje e próximos 2 dias, ainda sem começar no app. Vermelho = passou do horário.' },
  { etapa: 'no_app', nome: 'No app', dica: 'Vistoria aberta no celular (em andamento). O tempo conta desde o início.' },
  { etapa: 'enviando', nome: 'Concluída · enviando', dica: 'Concluída no app, mas as fotos ainda estão subindo. Vermelho = mais de 2 h.' },
  { etapa: 'em_revisao', nome: 'Em revisão', dica: 'Esperando a revisão (Nova ou equipe). Vermelho = mais de 24 h.' },
  { etapa: 'refazer', nome: 'Refazer', dica: 'Devolvida ao vistoriador para refazer itens.' },
  { etapa: 'contestacao', nome: 'Contestação', dica: 'Com contestação aberta da imobiliária, inquilino ou proprietário.' },
  { etapa: 'liberada', nome: 'Liberada', dica: 'Laudo liberado nos últimos 7 dias.' },
  { etapa: 'encerrada', nome: 'Encerrada', dica: 'Encerrada nos últimos 7 dias.' },
];

function Cartao({ c }: { c: OpCartao }) {
  const corpo = (
    <>
      <div className="linha-entre" style={{ gap: 6 }}>
        <span className="codigo-mini">{c.codigo_rv ?? 'sem código'}</span>
        {c.horas != null && <span className={`mini forte ${c.alerta ? 'op-tarde' : 'suave'}`}>{duracao(Math.round(c.horas * 60))}</span>}
      </div>
      <div className="pequeno forte cortar" title={c.endereco ?? ''}>{c.endereco ?? 'Sem endereço'}</div>
      <div className="mini suave cortar">{rotuloTipo(c.tipo)} · {c.imobiliaria ?? '—'}</div>
      <div className="mini suave cortar">{c.vistoriador ?? 'Sem vistoriador'} · {diaMes(c.dia)} {hm(c.previsto)}</div>
      {c.etapa === 'enviando' && c.fotos != null && <div className="mini">{c.fotos_confirmadas ?? 0} de {c.fotos} fotos</div>}
    </>
  );
  const classe = `op-cartao${c.alerta ? ' op-cartao-alerta' : ''}`;
  if (c.vistoria_id && !c.vistoria_id.startsWith('demo')) return <Link to={`/vistorias/${c.vistoria_id}`} className={classe}>{corpo}</Link>;
  if (c.agenda_id && !c.agenda_id.startsWith('demo')) return <Link to={`/agenda/${c.agenda_id}`} className={classe}>{corpo}</Link>;
  return <div className={classe}>{corpo}</div>;
}

export default function Quadro({ quadro }: { quadro: { dados?: OpQuadro; erro?: unknown; recarregar: () => void } }) {
  const [busca, setBusca] = useState('');
  const [soAlerta, setSoAlerta] = useState(false);
  const cartoes = useMemo(() => {
    const b = semAcento(busca.trim());
    return (quadro.dados?.cartoes ?? []).filter((c) => (!soAlerta || c.alerta)
      && (!b || semAcento(`${c.codigo_rv ?? ''} ${c.endereco ?? ''} ${c.vistoriador ?? ''} ${c.imobiliaria ?? ''}`).includes(b)));
  }, [quadro.dados, busca, soAlerta]);
  if (quadro.erro && !quadro.dados) return <Erro erro={quadro.erro} tentar={quadro.recarregar} />;
  if (!quadro.dados) return <Carregando />;
  const nAlerta = quadro.dados.cartoes.filter((c) => c.alerta).length;
  return (
    <>
      <div className="filtros">
        <input className="entrada" style={{ flex: '2 1 220px', width: 'auto' }} placeholder="Código, endereço, vistoriador ou imobiliária" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar no quadro" />
        <label className="check pequeno" style={{ alignItems: 'center' }}><input type="checkbox" checked={soAlerta} onChange={(e) => setSoAlerta(e.target.checked)} /> Só as em vermelho ({nAlerta})</label>
        <BotaoCsv nome="operacao-quadro.csv" gerar={() => csvDe(cartoes, [
          ['Etapa', (c) => COLUNAS.find((x) => x.etapa === c.etapa)?.nome], ['Código', (c) => c.codigo_rv], ['Tipo', (c) => rotuloTipo(c.tipo)],
          ['Endereço', (c) => c.endereco], ['Imobiliária', (c) => c.imobiliaria], ['Vistoriador', (c) => c.vistoriador], ['Dia', (c) => diaMes(c.dia)],
          ['Horas na etapa', (c) => c.horas], ['Passou do limite', (c) => c.alerta],
        ])} />
      </div>
      <div className="op-quadro" role="list">
        {COLUNAS.map((col) => {
          const lista = cartoes.filter((c) => c.etapa === col.etapa);
          return (
            <section key={col.etapa} className="op-coluna" role="listitem" aria-label={col.nome}>
              <header>
                <Dica texto={col.dica}><b>{col.nome}</b></Dica>
                <span className={`selo ${lista.some((c) => c.alerta) ? 'selo-vermelho' : ''}`}>{lista.length}</span>
              </header>
              <div className="op-coluna-corpo">
                {lista.slice(0, 60).map((c, i) => <Cartao key={`${c.vistoria_id ?? c.agenda_id}-${i}`} c={c} />)}
                {lista.length > 60 && <div className="mini suave">+{lista.length - 60} (use a busca)</div>}
                {!lista.length && <div className="mini suave" style={{ padding: 8 }}>Nada aqui.</div>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
