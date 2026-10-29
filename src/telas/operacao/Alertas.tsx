// Aba "Alertas": o que precisa de alguém agora. As regras e os limites ficam no banco (rv_ajustes.alertas_limites).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { operacao, type OpAlerta } from '../../dados/operacao';
import { Icone } from '../../ui/Icone';
import { Carregando, Erro, Vazio, useAviso } from '../../ui/comum';
import { mensagemErro } from '../../util';
import { BotaoCsv } from './comum';
import { csvDe, diaMes, hm } from './util';

export const ROTULO_ALERTA: Record<string, string> = {
  atrasada: 'Vistoria atrasada', sem_gps: 'Sem GPS', fora: 'Fora do endereço', fotos: 'Fotos não enviadas', revisao: 'Revisão parada',
  contestacao: 'Contestação aberta', lotado: 'Horário lotado', frustrada: 'Frustrada',
};
const REGRAS: [string, string][] = [
  ['Vistoria atrasada', 'passou do horário agendado (+30 min; manhã/tarde: fim do período) e a vistoria não começou.'],
  ['Sem GPS', 'vistoriador em expediente (vistoria em andamento ou entre vistorias) sem posição há mais de 30 min.'],
  ['Fora do endereço', 'vistoria concluída a mais de 300 m do imóvel.'],
  ['Fotos não enviadas', 'concluída há mais de 2 h e ainda faltam fotos chegarem do celular.'],
  ['Revisão parada', 'em revisão há mais de 24 h sem mudança.'],
  ['Contestação aberta', 'enviada pela imobiliária/inquilino há mais de 3 dias e ainda sem resposta.'],
  ['Horário lotado', 'um horário de hoje ou dos próximos 2 dias chegou ao limite da região.'],
  ['Frustrada', 'vistoria marcada como frustrada nos últimos 2 dias.'],
];

export function ListaAlertas({ alertas, aoMarcar, compacta }: { alertas: OpAlerta[]; aoMarcar: () => void; compacta?: boolean }) {
  const aviso = useAviso();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const marcar = async (a: OpAlerta) => {
    setOcupado(a.chave);
    try {
      await operacao.alertaVisto(a.chave, !a.visto);
      aoMarcar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(null);
    }
  };
  return (
    <div className="op-alertas">
      {alertas.map((a) => (
        <div key={a.chave} className={`op-alerta op-alerta-${a.gravidade}${a.visto ? ' op-alerta-visto' : ''}`}>
          <Icone nome={a.tipo === 'sem_gps' ? 'mapa' : a.tipo === 'fotos' ? 'foto' : a.tipo === 'atrasada' || a.tipo === 'revisao' ? 'relogio' : 'alerta'} tam={18} />
          <div className="cresce">
            <div className="forte">{a.titulo}</div>
            <div className="pequeno suave">{a.texto}</div>
            {!compacta && <div className="mini suave">{ROTULO_ALERTA[a.tipo] ?? a.tipo}{a.em ? ` · desde ${diaMes(a.em.slice(0, 10))} ${hm(a.em)}` : ''}{a.visto && a.visto_em ? ` · visto às ${hm(a.visto_em)}` : ''}</div>}
          </div>
          <div className="linha" style={{ gap: 6 }}>
            {a.link && a.link !== '/operacao' && <Link className="btn btn-p" to={a.link}>Abrir</Link>}
            <button className="btn btn-p btn-fantasma" disabled={ocupado === a.chave} onClick={() => marcar(a)}>{a.visto ? 'Reabrir' : 'Visto'}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Alertas({ alertas, erro, recarregar }: { alertas: OpAlerta[] | undefined; erro: unknown; recarregar: () => void }) {
  const [mostrarVistos, setMostrarVistos] = useState(false);
  if (erro && !alertas) return <Erro erro={erro} tentar={recarregar} />;
  if (!alertas) return <Carregando />;
  const abertos = alertas.filter((a) => !a.visto);
  const lista = mostrarVistos ? alertas : abertos;
  return (
    <>
      <section className="card">
        <div className="linha-entre" style={{ marginBottom: 10 }}>
          <h2>Alertas {abertos.length > 0 && <span className="selo selo-vermelho">{abertos.length} abertos</span>}</h2>
          <div className="linha">
            <label className="check pequeno" style={{ alignItems: 'center' }}><input type="checkbox" checked={mostrarVistos} onChange={(e) => setMostrarVistos(e.target.checked)} /> Mostrar os já vistos</label>
            <BotaoCsv nome="operacao-alertas.csv" desabilitado={!alertas.length} gerar={() => csvDe(alertas, [
              ['Tipo', (a) => ROTULO_ALERTA[a.tipo] ?? a.tipo], ['Gravidade', (a) => a.gravidade], ['Título', (a) => a.titulo], ['Detalhe', (a) => a.texto],
              ['Desde', (a) => (a.em ? new Date(a.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '')], ['Visto', (a) => a.visto],
            ])} />
          </div>
        </div>
        {lista.length ? <ListaAlertas alertas={lista} aoMarcar={recarregar} /> : <Vazio texto="Nenhum alerta aberto. Tudo em dia." icone="ok" />}
      </section>
      <section className="card op-sec">
        <h3 style={{ marginBottom: 8 }}>Quando cada alerta aparece</h3>
        <ul className="op-regras pequeno">
          {REGRAS.map(([t, d]) => <li key={t}><b>{t}:</b> {d}</li>)}
        </ul>
        <div className="mini suave">Os limites (30 min, 300 m, 2 h, 24 h, 3 dias) ficam em rv_ajustes.alertas_limites e podem ser mudados sem mexer no painel. "Visto" vale só para você; o alerta some sozinho quando o problema é resolvido.</div>
      </section>
    </>
  );
}
