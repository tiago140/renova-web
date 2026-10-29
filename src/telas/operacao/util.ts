// Contas e formatação da tela Operação (puras: sem React, sem mapa).
import type { OpParada, OpTempo, StatusOp } from '../../dados/operacao';
import { rotuloTipo } from '../../util';

const FUSO = 'America/Sao_Paulo';

/** Uma cor por vistoriador (mapa, linha do tempo e ranking usam a mesma). */
export const CORES = ['#255ec9', '#f26b1d', '#137a45', '#8e3fb0', '#c0392b', '#0e8a8a', '#a87400', '#d63384', '#4b5563', '#1f7a99'];
export const corDe = (i: number) => CORES[i % CORES.length];

export const ROTULO_STATUS: Record<StatusOp, string> = {
  agendada: 'Agendada', em_andamento: 'Em andamento', concluida: 'Concluída', atrasada: 'Atrasada', sem_registro: 'Sem registro',
};
export const SELO_STATUS: Record<StatusOp, string> = {
  agendada: '', em_andamento: 'selo-azul', concluida: 'selo-verde', atrasada: 'selo-vermelho', sem_registro: 'selo-aviso',
};

/** "14:05" no horário de Brasília. */
export function hm(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(+d) ? '—' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO });
}

/** Minutos desde 00:00 (Brasília) — posição na linha do tempo. */
export function minutosDoDia(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(+d)) return null;
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const h = Number(p.find((x) => x.type === 'hour')?.value ?? 0);
  const m = Number(p.find((x) => x.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

/** 45 → "45 min"; 75 → "1h15". */
export function duracao(min: number | null | undefined) {
  if (min == null) return '—';
  const m = Math.round(min);
  if (Math.abs(m) < 60) return `${m} min`;
  const h = Math.trunc(m / 60);
  return `${h}h${String(Math.abs(m % 60)).padStart(2, '0')}`;
}

export function distancia(m: number | null | undefined) {
  if (m == null) return '—';
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
}

/** Atraso em relação ao horário agendado: "+25 min" (atrasou) / "−10 min" (adiantou). */
export function atrasoTexto(min: number | null | undefined) {
  if (min == null) return '';
  if (Math.abs(min) < 5) return 'no horário';
  return min > 0 ? `+${duracao(min)}` : `−${duracao(-min)}`;
}
export const atrasoClasse = (min: number | null | undefined) => (min == null ? '' : min > 15 ? 'op-tarde' : min < -15 ? 'op-cedo' : 'op-hora');

/**
 * Janela planejada da parada, em minutos do dia: horário fixo → 60 min (ou a duração real);
 * "Manhã" → 9h–11h30; "Tarde" → 13h–16h.
 */
export function janelaPlanejada(p: Pick<OpParada, 'inicio' | 'previsto' | 'duracao_min'>): [number, number] | null {
  const t = (p.inicio ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (t === 'manha') return [9 * 60, 11 * 60 + 30];
  if (t === 'tarde') return [13 * 60, 16 * 60];
  const ini = minutosDoDia(p.previsto);
  return ini == null ? null : [ini, ini + Math.max(30, p.duracao_min ?? 60)];
}

/** Rota planejada no Google Maps (ordem da agenda): origem = 1ª parada, destino = última, até 9 paradas no meio. */
export function urlRotaGoogle(paradas: Pick<OpParada, 'lat' | 'lng' | 'endereco' | 'bairro' | 'cidade'>[]) {
  const pontos = paradas
    .map((p) => (p.lat != null && p.lng != null ? `${p.lat.toFixed(6)},${p.lng.toFixed(6)}` : [p.endereco, p.bairro, p.cidade].filter(Boolean).join(', ')))
    .filter(Boolean);
  if (!pontos.length) return null;
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  if (pontos.length === 1) {
    u.searchParams.set('destination', pontos[0]);
  } else {
    u.searchParams.set('origin', pontos[0]);
    u.searchParams.set('destination', pontos[pontos.length - 1]);
    const meio = pontos.slice(1, -1).slice(0, 9);
    if (meio.length) u.searchParams.set('waypoints', meio.join('|'));
  }
  u.searchParams.set('travelmode', 'driving');
  return u.toString();
}

/** CSV para Excel em português: ";" como separador, vírgula decimal e BOM (acentos certos). */
export function csvTempos(linhas: OpTempo[]) {
  const cab = ['Código', 'Dia', 'Tipo', 'Vistoriador', 'Imobiliária', 'Endereço', 'Agendada', 'Início', 'Fim', 'Duração (min)',
    'Atraso (min)', 'Distância do endereço (m)', 'Fora do endereço', 'm²', 'Ambientes', 'Fotos', 'Situação no campo', 'Revisão', 'Liberada em'];
  const cel = (v: unknown) => {
    if (v == null) return '';
    const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO }) : '');
  const corpo = linhas.map((t) => [
    t.codigo_rv, t.dia.split('-').reverse().join('/'), rotuloTipo(t.tipo), t.vistoriador, t.empresa, t.endereco, hm(t.agendada) === '—' ? '' : hm(t.agendada),
    t.inicio ? hm(t.inicio) : '', t.fim ? hm(t.fim) : '', t.duracao_min, t.atraso_min, t.distancia_m, t.fora ? 'sim' : 'não', t.m2, t.ambientes, t.fotos,
    ROTULO_STATUS[t.status] ?? t.status, t.situacao ?? '', dataHora(t.liberada_em),
  ].map(cel).join(';'));
  return '﻿' + [cab.join(';'), ...corpo].join('\r\n');
}

export function baixarArquivo(nome: string, conteudo: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV genérico (mesmo formato do de tempos): colunas = [título, valor]. */
export function csvDe<T>(linhas: T[], colunas: [string, (l: T) => unknown][]) {
  const cel = (v: unknown) => {
    if (v == null) return '';
    const s = typeof v === 'number' ? String(v).replace('.', ',') : typeof v === 'boolean' ? (v ? 'sim' : 'não') : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [colunas.map((c) => c[0]).join(';'), ...linhas.map((l) => colunas.map(([, f]) => cel(f(l))).join(';'))].join('\r\n');
}

/** Cor do GPS ao vivo pela idade da posição: < 10 min verde, < 60 min âmbar, mais velho cinza. */
export const corIdade = (min: number) => (min < 10 ? '#137a45' : min < 60 ? '#c27c00' : '#8a8f9e');
export const textoIdade = (min: number) => (min < 1 ? 'agora' : min < 60 ? `há ${min} min` : `há ${duracao(min)}`);

/** "26/10" */
export const diaMes = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');
