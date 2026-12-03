// Escolha de horário: acompanhada → horários fixos com ocupação (rv_vagas); não acompanhada → período (Manhã/Tarde).
import { useContext, useEffect, useState } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { ContaCtx } from '../conta';
import { dados } from '../dados';
import type { Periodo, Vaga } from '../dados/tipos';
import { Icone } from './Icone';
import { useCarregar } from './comum';
import { HORA_PERIODO, HORARIOS, ROTULO_PERIODO, faixaDe, sempreAcompanhada, ehSabado, horariosDoDia } from '../util';

export interface ValorHorario {
  acompanhada: boolean;
  hora: string | null; // horário fixo (acompanhada)
  periodo: Periodo | null; // não acompanhada
}

/** Agendamento que está sendo editado: já ocupa uma vaga, que não conta contra ele mesmo (o banco também ignora). */
interface Atual {
  dia: string;
  inicio: string | null;
  grupo: string | null;
}

export function EscolhaHorario({ tipo, dia, regiao, valor, aoMudar, atual }: {
  tipo: string; dia: string; regiao: string | null; valor: ValorHorario; aoMudar: (v: ValorHorario) => void; atual?: Atual | null;
}) {
  const fixa = sempreAcompanhada(tipo);
  const acompanhada = fixa || valor.acompanhada;
  const vagas = useCarregar(() => (dia ? dados.vagas(dia, regiao) : Promise.resolve([] as Vaga[])), [dia, regiao]);
  // rv_vagas: slot "09:00"…"16:00" (tipo horario) e "Manhã"/"Tarde" (tipo periodo).
  const proprio = atual && atual.dia === dia && (atual.grupo ?? null) === (regiao ?? null) ? faixaDe(atual) : null;
  const porSlot = new Map((vagas.dados ?? []).map((v) => [v.tipo === 'periodo' ? faixaDe({ inicio: v.slot }) : v.slot, v]));
  const ocupacao = (chave: string) => {
    const v = porSlot.get(chave);
    const ocup = Math.max(0, (v?.ocupadas ?? 0) - (proprio === chave ? 1 : 0));
    const lim = v?.limite ?? null;
    return { v, ocup, lim, lotado: lim != null && ocup >= lim };
  };
  const limiteHorario = (vagas.dados ?? []).find((v) => v.tipo === 'horario')?.limite ?? null;
  // Horário livre (ex.: 13:30, 14:00, 15:00), fora da grade e sem o limite de lotação: só quem está na lista
  // rv_ajustes 'agenda_horario_livre' (Tiago, Luiz e Junno — 27/11/2026). O banco confere de novo ao salvar.
  const master = usePodeHorarioLivre(useContext(ContaCtx)?.master === true);
  const horaLivre = valor.hora && !HORARIOS.includes(valor.hora) ? valor.hora : '';

  return (
    <div className="pilha">
      <label className="check">
        <input type="checkbox" checked={acompanhada} disabled={fixa} onChange={(e) => aoMudar({ acompanhada: e.target.checked, hora: null, periodo: null })} />
        <span>
          <b>Vistoria acompanhada</b>
          <span className="suave pequeno" style={{ display: 'block' }}>
            {fixa ? 'Vistoria de saída é sempre acompanhada (inquilino ou imobiliária no local).' : 'Alguém vai estar no imóvel com o vistoriador: escolha um horário fixo.'}
          </span>
        </span>
      </label>
      {acompanhada ? (
        <div className="campo">
          <span>Horário{regiao ? ` · região ${regiao}` : ''}</span>
          <div className="grade-horarios">
            {horariosDoDia(dia).map((h) => {
              const { v, ocup, lim, lotado } = ocupacao(h);
              const sel = valor.hora === h;
              return (
                <button key={h} type="button" className={`horario${lotado ? ' lotado' : ''}`} aria-pressed={sel} disabled={lotado && !sel && !master} onClick={() => aoMudar({ acompanhada: true, hora: h, periodo: null })}>
                  <b>{h}</b>
                  <span>{vagas.carregando && !v ? '…' : lotado ? 'Lotado' : lim != null ? `${ocup}/${lim}` : `${ocup}`}</span>
                  <i className="barra-ocup"><i style={{ width: `${lim ? Math.min(100, (ocup / lim) * 100) : 0}%` }} /></i>
                </button>
              );
            })}
          </div>
          {limiteHorario === 0 ? (
            <div className="aviso aviso-erro pequeno"><Icone nome="alerta" /><span><b>Não há vistoriador cadastrado nesta região</b> para vistoria acompanhada. Fale com o administrador da Renova.</span></div>
          ) : horariosDoDia(dia).every((h) => ocupacao(h).lotado) && !valor.hora ? (
            <div className="aviso aviso-erro pequeno"><Icone nome="alerta" /><span><b>Todos os horários deste dia estão lotados</b> nesta região. Escolha outro dia ou fale com o administrador da Renova.</span></div>
          ) : (
            <span className="ajuda">{limiteHorario != null ? `Até ${limiteHorario} ${limiteHorario === 1 ? 'vistoria' : 'vistorias'} por horário nesta região (vistoriadores da região menos 1 de folga), somando todas as imobiliárias. Lotou: fale com o administrador da Renova.` : 'Ocupação do horário na mesma região, somando todas as imobiliárias.'}</span>
          )}
          {vagas.erro ? <span className="ajuda" style={{ color: 'var(--pendente)' }}><Icone nome="alerta" tam={14} /> Não foi possível ler a ocupação agora.</span> : null}
        </div>
      ) : (
        <div className="campo">
          <span>Período</span>
          <div className="opcoes">
            {((ehSabado(dia) ? ['manha'] : ['manha', 'tarde']) as Periodo[]).map((p) => {
              const { ocup, lim, lotado } = ocupacao(p);
              const sel = valor.periodo === p;
              return (
                <button key={p} type="button" className="opcao" aria-pressed={sel} disabled={lotado && !sel && !master} onClick={() => aoMudar({ acompanhada: false, hora: null, periodo: p })}>
                  <Icone nome="relogio" tam={16} />{ROTULO_PERIODO[p]}
                  {lim != null && <span className="suave mini">{lotado ? ' · lotado' : ` · ${ocup}/${lim}`}</span>}
                </button>
              );
            })}
          </div>
          <span className="ajuda">{ehSabado(dia) ? 'Sábado: só manhã, das 9:00 às 11:00 (não há agendamento à tarde).' : 'Sem acompanhante: o vistoriador passa dentro do período, com as chaves.'}</span>
        </div>
      )}
      {master ? (
        <label className="campo" style={{ maxWidth: 300 }}>
          <span>Qualquer horário <span className="suave mini">(liberado para você · sem limite de lotação)</span></span>
          <input type="time" step={60} value={horaLivre}
            onChange={(e) => aoMudar({ acompanhada: true, hora: e.target.value || null, periodo: null })} />
        </label>
      ) : null}
    </div>
  );
}

/** Valida e converte para o "hora" que o banco espera: "HH:MM" (acompanhada) ou "Manhã"/"Tarde". */
export function horarioParaSalvar(tipo: string, v: ValorHorario): { erro?: string; hora: string; acompanhada: boolean; periodo: Periodo | null } {
  const acompanhada = sempreAcompanhada(tipo) || v.acompanhada;
  if (acompanhada) {
    if (!v.hora) return { erro: 'Escolha um dos horários.', hora: '', acompanhada, periodo: null };
    if (!/^\d{2}:\d{2}$/.test(v.hora)) return { erro: 'Horário inválido.', hora: '', acompanhada, periodo: null };
    return { hora: v.hora, acompanhada, periodo: null };
  }
  if (!v.periodo) return { erro: 'Escolha manhã ou tarde.', hora: '', acompanhada, periodo: null };
  return { hora: HORA_PERIODO[v.periodo], acompanhada, periodo: v.periodo };
}

let podeLivre: Promise<boolean> | null = null;
/** rv_pode_agenda_livre(): pode agendar fora da grade? (demonstração: o perfil master). */
function usePodeHorarioLivre(masterDemo: boolean): boolean {
  const [pode, setPode] = useState(false);
  useEffect(() => {
    if (DEMO) { setPode(masterDemo); return; }
    let vivo = true;
    podeLivre ??= Promise.resolve(sb().rpc('rv_pode_agenda_livre')).then(({ data }) => data === true, () => false);
    podeLivre.then((v) => { if (vivo) setPode(v); });
    return () => { vivo = false; };
  }, [masterDemo]);
  return pode;
}
