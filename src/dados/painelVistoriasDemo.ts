// Demonstração da tela Vistorias: ~5 semanas de vistorias fictícias (passado e próximos dias), em 8 imobiliárias,
// 10 cidades e as 4 regiões da agenda. Determinística (semente fixa) para os prints ficarem iguais.
// "Abrir revisão" leva às vistorias de exemplo do demo (ids 7f1c2a10-…), em rodízio.
import { HORARIOS, hojeIso, somarDias } from '../util';
import { classificar, type EtapaV, type LinhaV } from './painelVistorias';

const CIDADES: Record<string, { regiao: string; lat: number; lng: number }> = {
  PIRACICABA: { regiao: 'PIRACICABA', lat: -22.7253, lng: -47.6492 },
  'RIO DAS PEDRAS': { regiao: 'PIRACICABA', lat: -22.8436, lng: -47.6061 },
  CAPIVARI: { regiao: 'PIRACICABA', lat: -22.9951, lng: -47.5071 },
  SOROCABA: { regiao: 'SOROCABA', lat: -23.5015, lng: -47.4526 },
  VOTORANTIM: { regiao: 'SOROCABA', lat: -23.5446, lng: -47.4388 },
  LIMEIRA: { regiao: 'LIMEIRAPAULINIA', lat: -22.5647, lng: -47.4017 },
  PAULINIA: { regiao: 'LIMEIRAPAULINIA', lat: -22.7611, lng: -47.1543 },
  CAMPINAS: { regiao: 'LIMEIRAPAULINIA', lat: -22.9056, lng: -47.0608 },
  TIETE: { regiao: 'CERQUILHO E TIETÊ', lat: -23.1019, lng: -47.7147 },
  CERQUILHO: { regiao: 'CERQUILHO E TIETÊ', lat: -23.165, lng: -47.7436 },
};
const IMOBS: { id: string; nome: string; cidades: string[]; peso: number }[] = [
  { id: 'imob-exemplo', nome: 'Imobiliária Exemplo', cidades: ['PIRACICABA', 'RIO DAS PEDRAS'], peso: 5 },
  { id: 'imob-casa', nome: 'Casa Nova Negócios', cidades: ['PIRACICABA', 'CAPIVARI'], peso: 3 },
  { id: 'imob-lar', nome: 'Lar Ideal Imóveis', cidades: ['CAMPINAS', 'PAULINIA'], peso: 3 },
  { id: 'imob-sol', nome: 'Sol Nascente Imóveis', cidades: ['SOROCABA'], peso: 4 },
  { id: 'imob-ponte', nome: 'Ponte Alta Administradora', cidades: ['SOROCABA', 'VOTORANTIM'], peso: 2 },
  { id: 'imob-raiz', nome: 'Raiz Imobiliária', cidades: ['LIMEIRA'], peso: 2 },
  { id: 'imob-vale', nome: 'Vale do Tietê Imóveis', cidades: ['TIETE', 'CERQUILHO'], peso: 2 },
  { id: 'imob-prime', nome: 'Prime Lar Consultoria', cidades: ['PAULINIA', 'CAMPINAS'], peso: 1 },
];
const VIST: Record<string, { email: string; nome: string }[]> = {
  PIRACICABA: [{ email: 'fernando.lima@exemplo.com', nome: 'Fernando Lima' }, { email: 'ana.souza@exemplo.com', nome: 'Ana Souza' }],
  SOROCABA: [{ email: 'beatriz.rocha@exemplo.com', nome: 'Beatriz Rocha' }, { email: 'diego.martins@exemplo.com', nome: 'Diego Martins' }],
  LIMEIRAPAULINIA: [{ email: 'carlos.pereira@exemplo.com', nome: 'Carlos Pereira' }],
  'CERQUILHO E TIETÊ': [{ email: 'diego.martins@exemplo.com', nome: 'Diego Martins' }],
};
const RUAS = ['Rua das Acácias', 'Av. Independência', 'Rua XV de Novembro', 'Rua Boa Morte', 'Av. Brasil', 'Rua Governador', 'Rua dos Ipês',
  'Rua Moraes Barros', 'Av. Carlos Botelho', 'Rua São José', 'Rua Prudente', 'Av. Dom Pedro II', 'Rua Santa Cruz', 'Rua do Rosário'];

function sementes(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const vid = (n: number) => `7f1c2a10-0000-4000-8000-00000000000${n}`;
const liberadas = new Set<string>();
let cache: LinhaV[] | null = null;

export function liberarDemo(chave: string) {
  liberadas.add(chave);
  cache = null;
}

export function linhasDemo(): LinhaV[] {
  if (cache) return cache;
  const r = sementes(20261026);
  const escolher = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!;
  const pesoTotal = IMOBS.reduce((s, i) => s + i.peso, 0);
  const imob = () => { let x = r() * pesoTotal; for (const i of IMOBS) { x -= i.peso; if (x <= 0) return i; } return IMOBS[0]!; };
  const tipo = () => { const x = r(); return x < 0.45 ? 'ENTRADA' : x < 0.75 ? 'SAIDA' : x < 0.88 ? 'REVISTORIA' : 'CONSTATACAO'; };
  const hoje = hojeIso();
  const agora = Date.now();
  const H = 3600000;
  const iso = (t: number) => new Date(t).toISOString();
  const ls: LinhaV[] = [];
  let seq = 180, k = 0;
  for (let d = -35; d <= 10; d++) {
    const dia = somarDias(hoje, d);
    const dow = new Date(`${dia}T12:00:00`).getDay();
    const n = dow === 0 ? 0 : dow === 6 ? 1 + Math.floor(r() * 2) : 4 + Math.floor(r() * 4);
    for (let j = 0; j < n; j++) {
      k++;
      const im = imob();
      const cidade = escolher(im.cidades);
      const c = CIDADES[cidade]!;
      const v = escolher(VIST[c.regiao]!);
      const hora = HORARIOS[j % HORARIOS.length]!;
      const t0 = +new Date(`${dia}T${hora}:00`);
      const x = r();
      let etapa: EtapaV;
      if (d > 0) etapa = 'agendada';
      else if (d === 0) etapa = t0 > agora ? 'agendada' : x < 0.7 ? 'campo' : x < 0.9 ? 'recebida' : 'frustrada';
      else if (d === -1) etapa = x < 0.15 ? 'campo' : x < 0.4 ? 'recebida' : x < 0.75 ? 'revisao' : x < 0.85 ? 'ajustes' : 'liberada';
      else if (d >= -3) etapa = x < 0.06 ? 'campo' : x < 0.2 ? 'recebida' : x < 0.45 ? 'revisao' : x < 0.52 ? 'ajustes' : x < 0.58 ? 'frustrada' : 'liberada';
      else etapa = x < 0.04 ? 'frustrada' : x < 0.86 ? 'liberada' : x < 0.92 ? 'contestacao' : x < 0.95 ? 'revisao' : x < 0.98 ? 'agendada' : 'campo';
      const chave = `demo-${k}`;
      if (liberadas.has(chave)) etapa = 'liberada';
      const total = 25 + Math.floor(r() * 65);
      const faltam = etapa === 'campo' ? Math.floor(r() * 6) : 0;
      const semAgenda = etapa === 'campo' && r() < 0.3; // aberta no app sem agendamento: ainda sem código RV
      const liberadaEm = etapa === 'liberada' || etapa === 'contestacao' ? t0 + (6 + Math.floor(r() * 40)) * H : null;
      const iaFeita = etapa === 'revisao' ? r() < 0.85 : etapa === 'ajustes' || etapa === 'liberada' || etapa === 'contestacao';
      const achados = etapa === 'revisao' ? (r() < 0.5 ? 0 : 1 + Math.floor(r() * 4)) : 0;
      const desde = {
        agendada: t0 - (2 + Math.floor(r() * 6)) * 24 * H, frustrada: t0 + 35 * 60000, campo: t0, recebida: t0 + 2 * H, revisao: t0 + 5 * H,
        ajustes: t0 + 9 * H, liberada: liberadaEm ?? t0, contestacao: (liberadaEm ?? t0) + 48 * H,
      }[etapa];
      ls.push(classificar({
        origem: etapa === 'agendada' || etapa === 'frustrada' ? 'agenda' : 'vistoria',
        chave,
        vistoria_id: etapa === 'agendada' || etapa === 'frustrada' ? null : vid(1 + (k % 8)),
        agenda_id: semAgenda ? null : `rv-demo-${k}`,
        codigo_rv: semAgenda ? null : `REVIST-2026-${String(++seq).padStart(5, '0')}`,
        tipo: tipo(),
        endereco: `${escolher(RUAS)}, ${10 + Math.floor(r() * 1900)}${r() < 0.3 ? ` - Ap ${11 + Math.floor(r() * 80)}` : ''}`,
        cidade, regiao: c.regiao, imob_id: im.id, imobiliaria: im.nome,
        vistoriador: d > 3 && r() < 0.25 ? null : v.nome, vistoriador_email: d > 3 && r() < 0.25 ? null : v.email,
        data: iso(t0), etapa, desde: iso(Math.min(desde, agora - 10 * 60000)),
        mexida_em: etapa === 'campo' ? iso(Math.min(t0 + 50 * 60000, agora - 5 * 60000)) : null,
        situacao: etapa === 'liberada' ? 'liberada' : etapa === 'contestacao' ? 'em_contestacao' : etapa === 'agendada' || etapa === 'frustrada' || etapa === 'campo' ? null : 'em_revisao',
        total_fotos: etapa === 'agendada' || etapa === 'frustrada' ? 0 : total, fotos_confirmadas: etapa === 'agendada' || etapa === 'frustrada' ? 0 : total - faltam + (k % 23 === 0 ? 1 : 0),
        ia_em: iaFeita ? iso(t0 + 4 * H) : null,
        revisor_email: etapa === 'liberada' ? (r() < 0.3 ? 'IA' : 'revisor@renovavistoria.com.br') : null,
        liberada_em: liberadaEm ? iso(liberadaEm) : null,
        achados_abertos: achados, refazer_pendentes: etapa === 'ajustes' ? 1 + Math.floor(r() * 3) : 0,
        contestacoes_abertas: etapa === 'contestacao' ? 1 : 0,
        lat: c.lat + (r() - 0.5) * 0.04, lng: c.lng + (r() - 0.5) * 0.04,
        agendada_para: semAgenda ? null : iso(t0),
        realizada_inicio: etapa === 'agendada' || etapa === 'frustrada' ? null : iso(t0 + 10 * 60000),
        realizada_fim: etapa === 'agendada' || etapa === 'frustrada' || etapa === 'campo' ? null : iso(t0 + (60 + Math.floor(r() * 90)) * 60000),
        ultima_interacao: iso(Math.min(desde, agora - 10 * 60000)),
        obs: r() < 0.25 ? escolher(['Chaves na imobiliária', 'Locador vai acompanhar', 'Ligar para o porteiro antes', 'Imóvel com mobília planejada']) : null,
        codigo_imovel: r() < 0.7 ? String(100 + Math.floor(r() * 9000)).padStart(5, '0') : null,
      }, agora));
    }
  }
  // garante uma frustrada da imobiliária de exemplo (para a visão da imobiliária na demonstração)
  const semana = somarDias(hoje, -14);
  const i = ls.findIndex((l) => l.imob_id === 'imob-exemplo' && (l.etapa === 'liberada' || l.etapa === 'revisao') && !!l.agenda_id && (l.data ?? '') >= semana);
  if (i >= 0) {
    const l = ls[i]!;
    ls[i] = { ...l, etapa: 'frustrada', origem: 'agenda', vistoria_id: null, situacao: null, total_fotos: 0, fotos_confirmadas: 0, ia_em: null,
      revisor_email: null, liberada_em: null, realizada_inicio: null, realizada_fim: null, atrasada: false, sem_registro: false, alerta: null };
  }
  cache = ls;
  return ls;
}
