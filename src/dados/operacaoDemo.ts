// Demonstração (Operação, parte 2): GPS ao vivo, ranking de qualidade, quadro, alertas, imobiliárias, metas e resumo.
// Tudo fictício e calculado a partir das mesmas paradas de mapaDemo/temposDemo (Sorocaba e região).
// Só funções no nível do módulo: operacao.ts importa este arquivo e este importa operacao.ts.
import type {
  DadosOperacao, OpAlerta, OpCartao, OpMetas, OpPontoTrilha, OpPosAgora, OpRankDetalhe, OpRankImob, OpRankVist, OpRanking, OpResumoDiario,
} from './operacao';
import { EQUIPE, IMOBS, mapaDemo, resumoDeTempos, rng, temposDemo } from './operacao';
import { hojeIso, inicioSemana, somarDias } from '../util';

type Extra = Omit<DadosOperacao, 'resumo' | 'mapa' | 'tempos' | 'regioes'>;

const espera = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const vistos = new Set<string>();
const metasEstado: { padrao: { vistorias: number; score_min: number }; por: Record<string, { vistorias?: number; score_min?: number }> } = {
  padrao: { vistorias: 20, score_min: 50 },
  por: { 'diego.ramos@exemplo.com': { vistorias: 15 } },
};
const IDADES = [3, 24, 95, 7]; // minutos desde a última posição (verde, âmbar, cinza, verde)

function posicoesDemo(): OpPosAgora[] {
  const agora = Date.now();
  return mapaDemo(hojeIso()).vistoriadores.flatMap((v, i) => {
    const ref = [...v.paradas].reverse().find((p) => p.status === 'em_andamento' || p.status === 'concluida') ?? v.paradas[0];
    if (!ref || ref.lat == null || ref.lng == null) return [];
    const r = rng(`pos|${v.email}`);
    const idade = IDADES[i % IDADES.length];
    return [{
      email: v.email!, nome: v.nome, lat: ref.lat + (r() - 0.5) * 0.004, lng: ref.lng + (r() - 0.5) * 0.004, acc: Math.round(5 + r() * 15),
      bateria: Math.round(25 + r() * 70), velocidade: idade < 10 ? Math.round(r() * 30) : 0, em: new Date(agora - idade * 60_000).toISOString(),
      fonte: 'app' as const, tipo: 'posicao', agenda_id: ref.agenda_id, idade_min: idade,
    }];
  });
}

function trilhaDemo(email: string, dia: string): OpPontoTrilha[] {
  const v = mapaDemo(dia).vistoriadores.find((x) => x.email === email);
  if (!v) return [];
  const feitas = v.paradas.filter((p) => p.lat != null && p.inicio_real);
  const pts: OpPontoTrilha[] = [];
  const r = rng(`trilha|${email}|${dia}`);
  for (let i = 0; i < feitas.length; i++) {
    const p = feitas[i];
    const ant = feitas[i - 1];
    if (ant) {
      // deslocamento entre as paradas: 6 pontos com um pouco de zigue-zague (ruas)
      const t0 = +new Date(ant.fim_real ?? ant.inicio_real!);
      const t1 = +new Date(p.inicio_real!);
      for (let k = 1; k <= 6; k++) {
        const f = k / 7;
        pts.push({
          lat: ant.lat! + (p.lat! - ant.lat!) * f + (r() - 0.5) * 0.002, lng: ant.lng! + (p.lng! - ant.lng!) * f + (r() - 0.5) * 0.002,
          em: new Date(t0 + (t1 - t0) * f).toISOString(), acc: 8, fonte: 'app', tipo: 'posicao', bateria: null,
        });
      }
    }
    pts.push({ lat: p.lat!, lng: p.lng!, em: p.inicio_real!, acc: 6, fonte: 'app', tipo: 'chegada', bateria: null });
    if (p.fim_real) pts.push({ lat: p.lat!, lng: p.lng!, em: p.fim_real, acc: 6, fonte: 'app', tipo: 'saida', bateria: null });
  }
  if (dia === hojeIso()) {
    const pos = posicoesDemo().find((x) => x.email === email);
    if (pos) pts.push({ lat: pos.lat, lng: pos.lng, em: pos.em, acc: pos.acc, fonte: 'app', tipo: 'posicao', bateria: pos.bateria });
  }
  return pts;
}

/** Métricas fictícias, mas coerentes: cada pessoa tem um "perfil" (cuidadosa, rápida, pontual…). */
function metricasDemo(email: string, nome: string, n: number, semente: string): Omit<OpRankVist, 'semanas' | 'score' | 'notas' | 'poucos_dados'> {
  const r = rng(`${semente}|${email}`);
  const perfil = EQUIPE.findIndex((e) => e.email === email);
  const cuidado = [0.6, 1.4, 0.9, 1.1, 1][perfil < 0 ? 4 : perfil];
  const ritmo = [1.05, 0.85, 1.2, 0.95, 1][perfil < 0 ? 4 : perfil];
  const alta = Math.round(n * 0.15 * cuidado * (0.6 + r()));
  const media = Math.round(n * 0.6 * cuidado * (0.6 + r()));
  const baixa = Math.round(n * 1.2 * cuidado * (0.6 + r()));
  const esc = Math.round(n * 1.8 * cuidado * (0.6 + r()));
  const fato = Math.round(n * 0.3 * cuidado * (0.6 + r()));
  const ref = Math.round(n * 0.12 * cuidado * r());
  const cop = Math.round(n * 0.25 * cuidado * r());
  const pond = (alta * 3 + media * 2 + baixa) / Math.max(n, 1);
  return {
    email, nome, vistorias: n,
    qualidade: {
      achados_alta: alta, achados_media: media, achados_baixa: baixa, achados_por_vistoria: Math.round(pond * 100) / 100,
      correcoes_escrita: esc, correcoes_fato: fato, correcoes_por_vistoria: Math.round(((esc + fato) / Math.max(n, 1)) * 100) / 100,
      refazer: ref, refazer_por_vistoria: Math.round((ref / Math.max(n, 1)) * 100) / 100, copiloto_ignorados: cop,
      copiloto_por_vistoria: Math.round((cop / Math.max(n, 1)) * 100) / 100, contestacoes_procedentes: Math.round(cuidado * r() * 1.4),
      pct_liberada_nova: Math.round(Math.min(95, 85 / cuidado * (0.8 + r() * 0.3))), fotos_por_item: Math.round((2.4 + r() * 1.2) / cuidado * 10) / 10,
      pct_itens_sem_foto: Math.round(cuidado * 4 * (0.5 + r())),
    },
    tempo: {
      duracao_media_min: Math.round(62 * ritmo), por_tipo: { ENTRADA: Math.round(55 * ritmo), SAIDA: Math.round(78 * ritmo), REVISTORIA: Math.round(40 * ritmo) },
      min_por_10m2: Math.round(7.5 * ritmo * 10) / 10, min_por_ambiente: Math.round(6.2 * ritmo * 10) / 10, min_por_item: Math.round(1.1 * ritmo * 100) / 100,
      pct_pontual: Math.round(Math.min(100, 70 + r() * 30 - (perfil === 2 ? 25 : 0))), atrasos: Math.round(n * 0.15 * (1 + (perfil === 2 ? 2 : 0))),
      atraso_medio_min: Math.round(18 + r() * 25), conclusao_envio_min: Math.round(8 + r() * 50), pct_fora: perfil === 3 ? 12 : Math.round(r() * 5),
    },
    volume: { concluidas: n, frustradas: Math.round(r() * 2) },
  };
}

const MED = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null;
};
const menor = (v: number | null, m: number | null) => (v == null ? null : !m ? (v <= 0 ? 100 : Math.max(0, 50 - 50 * v)) : Math.min(100, Math.max(0, 50 * (2 - v / m))));
const maior = (v: number | null, m: number | null) => (v == null ? null : !m ? (v > 0 ? 100 : 50) : Math.min(100, Math.max(0, (50 * v) / m)));
const mediaNn = (...xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Mesma conta de rv_ranking_calc (notas contra a mediana; 50 = mediana da equipe). */
function rankingCalc(de: string, ate: string, minimo: number, filtroTipo?: string | null): OpRankVist[] {
  const ts = temposDemo(de, ate).filter((t) => t.status === 'concluida' && (!filtroTipo || t.tipo === filtroTipo));
  const base = [...EQUIPE, { email: 'eva.lima@exemplo.com', nome: 'Eva Lima' }].map((e) => {
    const n = e.email === 'eva.lima@exemplo.com' ? Math.min(2, ts.length) : ts.filter((t) => t.vistoriador_email === e.email).length;
    return metricasDemo(e.email, e.nome, n, `${de}|${ate}`);
  }).filter((m) => m.vistorias > 0);
  const ok = base.filter((m) => m.vistorias >= minimo);
  const md = (f: (m: (typeof base)[number]) => number | null) => MED(ok.map(f).filter((x): x is number => x != null));
  const mAch = md((m) => m.qualidade.achados_por_vistoria), mCor = md((m) => m.qualidade.correcoes_por_vistoria), mRef = md((m) => m.qualidade.refazer_por_vistoria);
  const mCop = md((m) => m.qualidade.copiloto_por_vistoria), mNova = md((m) => m.qualidade.pct_liberada_nova), mSem = md((m) => m.qualidade.pct_itens_sem_foto);
  const mCon = md((m) => m.qualidade.contestacoes_procedentes / Math.max(m.vistorias, 1));
  const mPont = md((m) => m.tempo.pct_pontual), mFora = md((m) => m.tempo.pct_fora), mAmb = md((m) => m.tempo.min_por_ambiente);
  const m10 = md((m) => m.tempo.min_por_10m2), mEnv = md((m) => m.tempo.conclusao_envio_min), mN = md((m) => m.vistorias);
  const pesos = { qualidade: 50, pontualidade: 20, velocidade: 15, volume: 15 };
  return base.map((m) => {
    const q = mediaNn(menor(m.qualidade.achados_por_vistoria, mAch), menor(m.qualidade.correcoes_por_vistoria, mCor), menor(m.qualidade.refazer_por_vistoria, mRef),
      menor(m.qualidade.copiloto_por_vistoria, mCop), menor(m.qualidade.contestacoes_procedentes / Math.max(m.vistorias, 1), mCon),
      maior(m.qualidade.pct_liberada_nova, mNova), menor(m.qualidade.pct_itens_sem_foto, mSem));
    const p = mediaNn(maior(m.tempo.pct_pontual, mPont), menor(m.tempo.pct_fora, mFora));
    const v = mediaNn(menor(m.tempo.min_por_ambiente, mAmb), menor(m.tempo.min_por_10m2, m10), menor(m.tempo.conclusao_envio_min, mEnv));
    const vol = maior(m.vistorias, mN);
    const score = ((q ?? 50) * pesos.qualidade + (p ?? 50) * pesos.pontualidade + (v ?? 50) * pesos.velocidade + (vol ?? 50) * pesos.volume) / 100;
    const conta = m.vistorias >= minimo;
    return {
      ...m, poucos_dados: !conta, score: conta ? Math.round(score) : null,
      notas: { qualidade: q == null ? null : Math.round(q), pontualidade: p == null ? null : Math.round(p), velocidade: v == null ? null : Math.round(v), volume: vol == null ? null : Math.round(vol) },
      semanas: [],
    };
  }).sort((a, b) => Number(b.score != null) - Number(a.score != null) || (b.score ?? 0) - (a.score ?? 0) || b.vistorias - a.vistorias);
}

function rankingDemo(de: string, ate: string, tipo?: string | null): OpRanking {
  const lista = rankingCalc(de, ate, 3, tipo);
  const semanas: { semana: string; scores: Record<string, number | null> }[] = [];
  for (let w = inicioSemana(de); w <= ate; w = somarDias(w, 7)) {
    const s = rankingCalc(w < de ? de : w, somarDias(w, 6) > ate ? ate : somarDias(w, 6), 1, tipo);
    semanas.push({ semana: w, scores: Object.fromEntries(s.map((x) => [x.email, x.score])) });
  }
  return {
    de, ate, pesos: { qualidade: 50, pontualidade: 20, velocidade: 15, volume: 15 }, min_vistorias: 3,
    vistoriadores: lista.map((v) => ({ ...v, semanas: semanas.map((s) => ({ semana: s.semana, score: s.scores[v.email] ?? null })) })),
  };
}

const PIORES: [string, string][] = [
  ['Cozinha', 'Paredes'], ['Banheiro', 'Box'], ['Sala', 'Piso'], ['Quarto 1', 'Janelas'], ['Área de serviço', 'Tanque'],
  ['Banheiro', 'Vaso sanitário'], ['Cozinha', 'Pia'], ['Sala', 'Portas'], ['Garagem', 'Portão'], ['Quarto 2', 'Teto'],
];

function detalheDemo(email: string, de: string, ate: string): OpRankDetalhe {
  const nome = EQUIPE.find((e) => e.email === email)?.nome ?? email;
  const r = rng(`det|${email}`);
  const semanas: OpRankDetalhe['semanas'] = [];
  for (let w = inicioSemana(de); w <= ate; w = somarDias(w, 7)) {
    const s = rankingCalc(w < de ? de : w, somarDias(w, 6) > ate ? ate : somarDias(w, 6), 1);
    const m = s.find((x) => x.email === email);
    semanas.push({ semana: w, metricas: m ? { ...m } : null });
  }
  const piores = PIORES.map(([ambiente, item], i) => {
    const ach = Math.round((10 - i) * (0.4 + r()) * 0.8);
    const cor = Math.round((10 - i) * (0.3 + r()) * 0.6);
    const ref = i < 3 ? Math.round(r() * 2) : 0;
    return { ambiente, item, total: ach + cor + ref, achados_graves: Math.round(ach * 0.4), achados: ach, correcoes: cor, refazer: ref };
  }).sort((a, b) => b.total - a.total);
  const amb = new Map<string, number>();
  piores.forEach((p) => amb.set(p.ambiente, (amb.get(p.ambiente) ?? 0) + p.total));
  const recentes = temposDemo(somarDias(ate, -13), ate).filter((t) => t.vistoriador_email === email && t.status === 'concluida').slice(0, 15).map((t) => ({
    vistoria_id: t.vistoria_id ?? '', codigo_rv: t.codigo_rv, dia: t.dia, tipo: t.tipo, endereco: t.endereco, duracao_min: t.duracao_min, fora: t.fora,
    dist_m: t.distancia_m, situacao: t.situacao, achados: Math.round(r() * 6), correcoes: Math.round(r() * 5), refazer: r() < 0.1 ? 1 : 0,
  }));
  return { email, nome, de, ate, semanas, piores, piores_ambientes: [...amb].map(([ambiente, total]) => ({ ambiente, total })).sort((a, b) => b.total - a.total), recentes };
}

function quadroDemo(): OpCartao[] {
  const hoje = hojeIso();
  const agora = Date.now();
  const h = (iso: string | null) => (iso ? Math.round(((agora - +new Date(iso)) / 3600_000) * 10) / 10 : null);
  const cartoes: OpCartao[] = [];
  for (const v of mapaDemo(hoje).vistoriadores) {
    for (const p of v.paradas) {
      const etapa = p.status === 'agendada' || p.status === 'atrasada' ? 'agendada' : p.status === 'em_andamento' ? 'no_app' : null;
      if (!etapa) continue;
      const desde = etapa === 'no_app' ? p.inicio_real : p.status === 'atrasada' ? p.previsto : null;
      cartoes.push({
        etapa, agenda_id: p.agenda_id, vistoria_id: p.vistoria_id, codigo_rv: p.codigo_rv, tipo: p.tipo, dia: hoje, previsto: p.previsto,
        endereco: p.endereco, bairro: p.bairro, vistoriador: v.nome, imobiliaria: p.empresa, desde, horas: h(desde), fotos: null, fotos_confirmadas: null,
        alerta: p.status === 'atrasada',
      });
    }
  }
  // as concluídas dos últimos dias se espalham pelas etapas seguintes
  const ETAPAS: { etapa: OpCartao['etapa']; horas: number; alerta: (hh: number) => boolean }[] = [
    { etapa: 'enviando', horas: 0.7, alerta: (x) => x > 2 }, { etapa: 'enviando', horas: 3.4, alerta: (x) => x > 2 },
    { etapa: 'em_revisao', horas: 2.5, alerta: (x) => x > 24 }, { etapa: 'em_revisao', horas: 6, alerta: (x) => x > 24 },
    { etapa: 'em_revisao', horas: 27, alerta: (x) => x > 24 }, { etapa: 'em_revisao', horas: 11, alerta: (x) => x > 24 },
    { etapa: 'refazer', horas: 5, alerta: (x) => x > 24 }, { etapa: 'contestacao', horas: 50, alerta: () => false },
    { etapa: 'liberada', horas: 20, alerta: () => false }, { etapa: 'liberada', horas: 30, alerta: () => false },
    { etapa: 'liberada', horas: 44, alerta: () => false }, { etapa: 'liberada', horas: 70, alerta: () => false },
    { etapa: 'encerrada', horas: 120, alerta: () => false }, { etapa: 'encerrada', horas: 150, alerta: () => false },
  ];
  const feitas = temposDemo(somarDias(hoje, -6), hoje).filter((t) => t.status === 'concluida');
  ETAPAS.forEach((e, i) => {
    const t = feitas[i * 2 % Math.max(feitas.length, 1)];
    if (!t) return;
    const desde = new Date(agora - e.horas * 3600_000).toISOString();
    cartoes.push({
      etapa: e.etapa, agenda_id: t.agenda_id, vistoria_id: t.vistoria_id, codigo_rv: t.codigo_rv, tipo: t.tipo, dia: t.dia, previsto: t.agendada,
      endereco: t.endereco, bairro: null, vistoriador: t.vistoriador, imobiliaria: t.empresa, desde, horas: e.horas,
      fotos: t.fotos, fotos_confirmadas: e.etapa === 'enviando' ? Math.round((t.fotos ?? 100) * (e.horas > 2 ? 0.4 : 0.8)) : t.fotos, alerta: e.alerta(e.horas),
    });
  });
  return cartoes;
}

function alertasDemo(): OpAlerta[] {
  const hoje = hojeIso();
  const agora = Date.now();
  const ago = (min: number) => new Date(agora - min * 60_000).toISOString();
  const mapa = mapaDemo(hoje).vistoriadores;
  const atr = mapa.flatMap((v) => v.paradas.filter((p) => p.status === 'atrasada').map((p) => ({ v, p })));
  const lista: Omit<OpAlerta, 'visto' | 'visto_em'>[] = [
    ...atr.map(({ v, p }) => ({
      chave: `atrasada:${p.agenda_id}`, tipo: 'atrasada', gravidade: 'alta' as const, titulo: `Vistoria atrasada · ${v.nome}`,
      texto: `${p.inicio?.slice(11, 16)} · ${p.empresa} · ${p.endereco}`, link: '/agenda', em: p.previsto,
    })),
    { chave: 'sem_gps:bruno', tipo: 'sem_gps', gravidade: 'media', titulo: 'Sem GPS há 95 min · Carla Nunes', texto: 'Em expediente (entre vistorias) e sem posição recente.', link: '/operacao', em: ago(95) },
    { chave: 'fotos:1', tipo: 'fotos', gravidade: 'alta', titulo: 'Fotos não enviadas · Bruno Martins', texto: '112 de 186 fotos faltando, 3 h depois de concluir · Rua da Penha, 410 - Ap 11', link: '/vistorias', em: ago(200) },
    { chave: 'fora:1', tipo: 'fora', gravidade: 'media', titulo: 'Concluída fora do endereço · Diego Ramos', texto: 'REVIST-2026-00511 · Rua Trujillo, 33 · 640 m do imóvel', link: '/vistorias', em: ago(240) },
    { chave: 'revisao:1', tipo: 'revisao', gravidade: 'media', titulo: 'Revisão parada há 27 h', texto: 'REVIST-2026-00466 · Av. Itavuvu, 3400 - Bloco B', link: '/vistorias', em: ago(27 * 60) },
    { chave: 'contestacao:1', tipo: 'contestacao', gravidade: 'alta', titulo: 'Contestação aberta há 4 dias', texto: 'Mariana Costa · REVIST-2026-00431', link: '/contestacoes', em: ago(4 * 1440) },
    { chave: 'lotado:1', tipo: 'lotado', gravidade: 'baixa', titulo: `Horário lotado · ${hoje.slice(8)}/${hoje.slice(5, 7)} 10:30`, texto: '5 vistorias na região SOROCABA (limite 5)', link: '/agenda', em: ago(30) },
    { chave: 'frustrada:1', tipo: 'frustrada', gravidade: 'baixa', titulo: 'Vistoria frustrada · Ana Souza', texto: 'Lar Ideal Imóveis · inquilino não estava no imóvel', link: '/operacao', em: ago(1300) },
  ];
  const ordem = { alta: 0, media: 1, baixa: 2 };
  return lista.map((a) => ({ ...a, visto: vistos.has(a.chave), visto_em: vistos.has(a.chave) ? new Date().toISOString() : null }))
    .sort((a, b) => Number(a.visto) - Number(b.visto) || ordem[a.gravidade] - ordem[b.gravidade]);
}

function imobsDemo(de: string, ate: string): OpRankImob[] {
  const ts = temposDemo(de, ate);
  return IMOBS.map((nome, i) => {
    const r = rng(`imob|${nome}|${de}`);
    const x = ts.filter((t) => t.empresa === nome);
    const lib = x.filter((t) => t.situacao === 'liberada').length;
    const fat = x.filter((t) => t.status === 'concluida').length;
    return {
      imob_id: `imob-${i}`, nome, cidade: 'Sorocaba', regiao: 'SOROCABA', agendadas: x.length, vistorias_app: fat, faturadas: fat,
      frustradas: Math.round(r() * 3), pct_frustradas: Math.round(r() * 60) / 10, agendamento_liberacao_h: Math.round((14 + r() * 30) * 10) / 10, liberadas: lib,
      pct_contestadas: Math.round(r() * 180) / 10, pct_procedentes: Math.round(r() * 400) / 10, pct_saidas_reparo: Math.round((40 + r() * 45) * 10) / 10,
    };
  }).sort((a, b) => b.agendadas - a.agendadas);
}

function metasDemo(semana?: string | null): OpMetas {
  const ini = inicioSemana(semana ?? hojeIso());
  const fim = somarDias(ini, 6);
  const ts = temposDemo(ini, fim > hojeIso() ? hojeIso() : fim);
  const rk = rankingCalc(ini, fim > hojeIso() ? hojeIso() : fim, 1);
  return {
    semana: ini, padrao: metasEstado.padrao,
    vistoriadores: EQUIPE.map((e) => {
      const m = metasEstado.por[e.email];
      return {
        email: e.email, nome: e.nome, meta_vistorias: m?.vistorias ?? metasEstado.padrao.vistorias, meta_score: m?.score_min ?? metasEstado.padrao.score_min,
        personalizada: !!m, feitas: ts.filter((t) => t.vistoriador_email === e.email && t.status === 'concluida').length,
        agendadas: temposDemo(ini, fim).filter((t) => t.vistoriador_email === e.email).length, score: rk.find((x) => x.email === e.email)?.score ?? null,
      };
    }),
  };
}

function resumoDiarioDemo(dia: string): OpResumoDiario {
  const ts = temposDemo(dia, dia);
  const r = resumoDeTempos(ts, dia, dia, ts);
  const atrasos = ts.filter((t) => (t.atraso_min ?? 0) > 30).map((t) => ({
    vistoriador: t.vistoriador ?? '', previsto: t.agendada ? new Date(t.agendada).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '',
    inicio: t.inicio ? new Date(t.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '',
    atraso_min: t.atraso_min ?? 0, endereco: t.endereco ?? '',
  }));
  const rk = rankingCalc(somarDias(dia, -29), dia, 3).filter((x) => x.score != null);
  const al: Record<string, number> = {};
  alertasDemo().forEach((a) => (al[a.tipo] = (al[a.tipo] ?? 0) + 1));
  const numeros = {
    agendadas: r.agendadas, concluidas: r.concluidas, em_andamento: r.em_andamento, sem_registro: r.atrasadas + r.sem_registro,
    fora: ts.filter((t) => t.fora).length, tempo_medio_min: r.tempo_medio_min,
    atraso_medio_min: Math.round(ts.filter((t) => t.atraso_min != null).reduce((s, t) => s + (t.atraso_min ?? 0), 0) / Math.max(1, ts.filter((t) => t.atraso_min != null).length)),
  };
  const melhores = rk.slice(0, 3).map((x) => ({ nome: x.nome, score: x.score!, vistorias: x.vistorias }));
  const atencao = [...rk].reverse().filter((x) => !melhores.some((m) => m.nome === x.nome)).slice(0, 3).map((x) => ({ nome: x.nome, score: x.score!, vistorias: x.vistorias }));
  const d = `${dia.slice(8)}/${dia.slice(5, 7)}`;
  const texto = [
    `Resumo da operação · ${d}/${dia.slice(0, 4)}`, '',
    `Agendadas: ${numeros.agendadas} · Concluídas: ${numeros.concluidas} · Em andamento: ${numeros.em_andamento} · Sem registro de campo: ${numeros.sem_registro}`,
    `Tempo médio em campo: ${numeros.tempo_medio_min ?? '—'} min · Atraso médio para começar: ${numeros.atraso_medio_min} min · Concluídas fora do endereço: ${numeros.fora}`, '',
    `Atrasos de mais de 30 min (${atrasos.length}):`, ...(atrasos.length ? atrasos.map((a) => `- ${a.vistoriador}: agendada ${a.previsto}, começou ${a.inicio} (+${a.atraso_min} min) · ${a.endereco}`) : ['- nenhum']), '',
    `Alertas ativos: ${Object.entries(al).map(([k, v]) => `${k} ${v}`).join(' · ')}`, '',
    `Ranking (30 dias) · melhores: ${melhores.map((x) => `${x.nome} ${x.score}`).join(', ')}`,
    `Precisam de atenção: ${atencao.map((x) => `${x.nome} ${x.score}`).join(', ')}`, '',
    'Ver no painel: https://portal.renovavistoria.com.br/painel/operacao',
  ].join('\n');
  return { dia, assunto: `Resumo da operação · ${d}`, texto, numeros, atrasos, alertas: al, melhores, atencao };
}

export const demoExtra: Extra = {
  async imobiliarias() {
    return IMOBS.map((nome, i) => ({ id: `imob-${i}`, nome }));
  },
  async posicoesAgora() {
    await espera();
    return posicoesDemo();
  },
  async trilha(email, dia) {
    await espera();
    return trilhaDemo(email, dia);
  },
  async ranking(de, ate, f) {
    await espera(200);
    return rankingDemo(de, ate, f.tipo);
  },
  async rankingDetalhe(email, de, ate) {
    await espera(200);
    return detalheDemo(email, de, ate);
  },
  async quadro() {
    await espera();
    return { gerado_em: new Date().toISOString(), limites: { revisao_h: 24, enviando_h: 2 }, cartoes: quadroDemo() };
  },
  async alertas() {
    await espera();
    return alertasDemo();
  },
  async alertaVisto(chave, visto) {
    if (visto) vistos.add(chave); else vistos.delete(chave);
  },
  async rankingImobiliarias(de, ate) {
    await espera();
    return imobsDemo(de, ate);
  },
  async metas(semana) {
    await espera();
    return metasDemo(semana);
  },
  async salvarMeta(email, vistorias, scoreMin) {
    if (!email || email === 'padrao') {
      metasEstado.padrao = { vistorias: vistorias ?? metasEstado.padrao.vistorias, score_min: scoreMin ?? metasEstado.padrao.score_min };
    } else if (vistorias == null && scoreMin == null) {
      delete metasEstado.por[email];
    } else {
      metasEstado.por[email] = { ...(vistorias != null ? { vistorias } : {}), ...(scoreMin != null ? { score_min: scoreMin } : {}) };
    }
  },
  async resumoDiario(dia) {
    await espera();
    return resumoDiarioDemo(dia);
  },
  async enviarResumo() {
    await espera(300);
    return 3;
  },
};
