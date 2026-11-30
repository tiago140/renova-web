// Pendências de dados (Tiago, 11/11/2026): conferências simples nos dados da vistoria, mostradas ao revisor ANTES de
// liberar. Dois laudos saíram com dado errado: capa "13:50 às 09:06" (o "fim" é a hora em que tocaram em "concluir"),
// os três medidores como "não possui" num apartamento, ambiente "Ha" (era "Hall"), metragem em branco, "Fazer pintura"
// para pintura em bom estado, revistoria aprovada sem foto e item sem estado. Só avisa: não impede liberar.
//
// Função pura (sem banco, sem React): recebe o laudo já montado (dados/snapshot.ts) e devolve a lista de avisos.
import type { ItemLaudo, Laudo } from './tipos';

export interface PendenciaDado {
  codigo: 'horario' | 'metragem' | 'medidores' | 'nome_ambiente' | 'sem_estado' | 'pintura' | 'aprovado_sem_foto' | 'chaves';
  mensagem: string;
  /** Para a tela levar o revisor até o lugar. */
  ambienteId?: string;
  itemId?: string;
}

const sem = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dois = (n: number) => String(n).padStart(2, '0');

// ---------------------------------------------------------------- horário (mesma regra de tools/snapshot_para_laudo.py)

/** Acima disso o PDF não mostra o horário de término (snapshot_para_laudo.py: DURACAO_MAXIMA). */
export const DURACAO_MAXIMA_MIN = 5 * 60;
const FUSO_MIN = -3 * 60; // Brasília, sem horário de verão desde 2019 (snapshot_para_laudo.py: FUSO)

/** Texto do app (UTC; sem fuso = UTC, como no conversor do laudo) → milissegundos, ou null. */
function instante(v: string | null | undefined): number | null {
  const t = (v ?? '').trim();
  if (!t) return null;
  const comFuso = /(z|[+-]\d{2}:?\d{2})$/i.test(t) || !t.includes('T') ? t : `${t}Z`;
  const ms = Date.parse(comFuso);
  return Number.isNaN(ms) ? null : ms;
}

/** Dia e hora de Brasília: { dia: "09/11/2026", hora: "13:50" }. */
function local(ms: number) {
  const d = new Date(ms + FUSO_MIN * 60_000);
  return { dia: `${dois(d.getUTCDate())}/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`, hora: `${dois(d.getUTCHours())}:${dois(d.getUTCMinutes())}` };
}

function duracao(min: number) {
  const h = Math.floor(min / 60);
  return h ? `${h}h${dois(min % 60)}min` : `${min}min`;
}

function horario(inicio: string | null | undefined, fim: string | null | undefined): PendenciaDado[] {
  const i = instante(inicio);
  const f = instante(fim);
  if (i == null || f == null) return [];
  const li = local(i);
  const lf = local(f);
  const fecho = 'o laudo vai mostrar só o horário de início.';
  if (f < i) {
    return [{ codigo: 'horario', mensagem: `A conclusão (${lf.dia} às ${lf.hora}) está antes do início (${li.dia} às ${li.hora}): ${fecho}` }];
  }
  if (li.dia !== lf.dia) {
    return [{ codigo: 'horario', mensagem: `A vistoria começou em ${li.dia} às ${li.hora} e só foi concluída no app em ${lf.dia} às ${lf.hora} (outro dia): ${fecho}` }];
  }
  const min = Math.floor((f - i) / 60_000);
  if (f - i > DURACAO_MAXIMA_MIN * 60_000) {
    return [{ codigo: 'horario', mensagem: `Entre o início (${li.hora}) e a conclusão no app (${lf.hora}) passaram ${duracao(min)}, mais de 5 horas: ${fecho}` }];
  }
  return [];
}

// ---------------------------------------------------------------- nome do ambiente

/** Siglas de ambiente que valem com duas letras (app/lib/dominio/nome_digitado.dart). */
const SIGLAS_AMBIENTE = new Set(['wc']);

/** Quantas letras o nome tem (números, espaços e pontuação não contam). */
export const letrasDoNome = (nome: string) => (nome.match(/\p{L}/gu) ?? []).length;

export const nomeCurto = (nome: string) => letrasDoNome(nome) < 3 && !SIGLAS_AMBIENTE.has(sem(nome).replace(/[^a-z]/g, ''));

// ---------------------------------------------------------------- estado do item

// Vocabulário de estado do padrão Renova (docs/PADRAO_IA_v1.md): a mesma lista de
// backend/supabase/functions/_compartilhado/estado_item.ts (ESTADO). Texto sem acento, minúsculo.
const ESTADO = new RegExp(
  '\\b(' + [
    'novos?', 'novas?', 'em bom estado', 'bom estado', 'em otimo estado', 'em perfeito estado', 'seminov[oa]s?',
    'com desgastes?', 'desgastad[oa]s?', 'danificad[oa]s?', 'velh[oa]s?', 'com marcas de uso', 'marcas de uso',
    'manchad[oa]s?', 'com manchas?', 'riscad[oa]s?', 'com riscos?', 'trincad[oa]s?', 'com trincas?', 'rachad[oa]s?',
    'com rachaduras?', 'quebrad[oa]s?', 'lascad[oa]s?', 'com lascas?', 'amassad[oa]s?', 'enferrujad[oa]s?',
    'com ferrugem', 'oxidad[oa]s?', 'descascand[oa]', 'encardid[oa]s?', 'solt[oa]s?', 'soltando', 'faltando',
    'sem (avarias|danos|defeitos)', 'conservad[oa]s?', 'com defeitos?', 'com furos?', 'furad[oa]s?', 'empenad[oa]s?',
    'estufad[oa]s?', 'suj[oa]s?', 'com sujeira', 'ressecad[oa]s?', 'mofad[oa]s?', 'com mofo', 'com infiltracao',
    'com umidade', 'com falhas?', 'desbotad[oa]s?', 'fissurad[oa]s?', 'com fissuras?', 'com vazamento', 'vazando',
    'no mesmo padrao', 'do mesmo padrao', 'mesmo estado', 'funcionando', 'nao funciona', 'nao funcionam', 'nao acende',
    'nao acendem', 'inoperante', 'sem condicoes de uso', 'com avarias?', 'avariad[oa]s?', 'deteriorad[oa]s?',
    'com pintura (nova|velha|usada|em bom estado)', 'pintura (nova|velha|usada)', 'espanad[oa]s?', 'com cupim', 'cupim',
    'correndo sem dificuldade', 'sem dificuldade', 'abrindo e fechando', 'abre e fecha', 'emperrad[oa]s?', 'travad[oa]s?',
  ].join('|') + ')\\b',
);

/** O texto diz algum estado (conservação, pintura, defeito descrito ou funcionamento)? */
export const temEstado = (texto: string) => ESTADO.test(sem(texto));

/** Pintura dita boa no texto: "pintura em bom estado", "pintura acrílica nova", "com pintura nova". */
const PINTURA_BOA = /\bpintura(?: (?!em |nova|velha|usada)[a-z]+){0,2} (em bom estado|nova)\b/;

export function pinturaBoa(texto: string): 'em bom estado' | 'nova' | null {
  const m = PINTURA_BOA.exec(sem(texto));
  return m ? (m[1] as 'em bom estado' | 'nova') : null;
}

// ---------------------------------------------------------------- sugestão de reparos
// Porte de tools/snapshot_para_laudo.py (reparos_do_item e o que ela usa), que por sua vez é o porte de
// app/lib/dominio/reparos.dart: é assim que a seção SUGESTÃO DE REPAROS do laudo de entrada/constatação nasce.

const DEFEITOS: [string, string][] = [
  ['mancha', 'manchas?|manchad[oa]s?'],
  ['furo', 'furos?|furad[oa]s?|buracos?'],
  ['trinca', 'trincas?|trincad[oa]s?|rachaduras?|rachad[oa]s?|fissuras?'],
  ['descascado', 'descascad[oa]s?|descascando|bolhas?'],
  ['umidade', 'umidade|infiltra[cç](ão|ões)|mofo|bolor'],
  ['quebrado', 'quebrad[oa]s?|danificad[oa]s?|lascad[oa]s?'],
  ['risco', 'riscos?|riscad[oa]s?|arranh(ão|ões|ad[oa]s?)'],
  ['sujeira', 'sujeiras?|suj[oa]s?|encardid[oa]s?'],
  ['vazamento', 'vazamentos?|vazando|goteira'],
  ['desgaste', 'desgastes?|desgastad[oa]s?'],
  ['não funciona', 'não funciona|não acende|não aquece|queimad[oa]s?'],
];
const PREFIXO_DEFEITO = 'Defeito: ';
const palavra = (padrao: string, flags = 'i') => new RegExp(`(?<![a-zà-ú])(${padrao})(?![a-zà-ú])`, flags);
const padraoDe = (defeito: string) => DEFEITOS.find(([n]) => n === defeito)?.[1];

/** Defeitos citados de forma afirmativa ("sem manchas" não conta), na ordem de DEFEITOS. */
export function defeitosNoTexto(texto: string): string[] {
  const t = (texto || '').toLowerCase();
  const saida: string[] = [];
  for (const [nome, padrao] of DEFEITOS) {
    const ms = [...t.matchAll(palavra(padrao, 'gi'))];
    if (!ms.length) continue;
    const negado = ms.every((m) => /(sem|nenhum|nenhuma)$/.test(t.slice(0, m.index).trimEnd()));
    if (!negado) saida.push(nome);
  }
  return saida;
}

const LIGACAO = new Set(['com', 'e', 'que', 'mas', 'porém', 'porem', 'está', 'esta', 'estão', 'estao', 'apresenta', 'apresentam',
  'apresentando', 'também', 'tambem', 'ainda', 'porque', 'pois']);
const ultimo = (texto: string, sinais: string, ate: number) => Math.max(...[...sinais].map((x) => (ate < 0 ? -1 : texto.lastIndexOf(x, ate))));

/** Oração do texto onde o defeito aparece (oração sem sujeito volta uma oração para dizer de quem se fala). */
function trechoDoDefeito(texto: string, defeito: string, estender = true): string {
  const padrao = padraoDe(defeito);
  if (!padrao) return defeito;
  const m = palavra(padrao).exec(texto);
  if (!m) return defeito;
  const fimM = m.index + m[0].length;
  // rfind(x, 0, n) do Python procura até n-1 (o fim é exclusivo)
  let ini = ultimo(texto, ',;.', m.index - 1);
  ini = ini < 0 ? 0 : ini + 1;
  const entre = texto.slice(ini, m.index).split(/\s+/).filter(Boolean);
  if (estender && ini > 0 && entre.every((w) => LIGACAO.has(w.toLowerCase()))) {
    let bloco = ultimo(texto, ';.', ini - 2);
    bloco = bloco < 0 ? 0 : bloco + 1;
    if (m.index - bloco <= 180) {
      ini = bloco;
    } else {
      const antes = ultimo(texto, ',;.', ini - 2);
      ini = antes < 0 ? 0 : antes + 1;
    }
  }
  const fins = [...',;.'].map((x) => texto.indexOf(x, fimM)).filter((i) => i >= 0);
  const fim = fins.length ? Math.min(...fins) : texto.length;
  return texto.slice(ini, fim).trim() || defeito;
}

const COMPONENTES: [string, RegExp][] = ([
  ['vidro', 'vidros?|espelhos?|blindex'],
  ['ventilador', 'ventilador(es)?|exaustor(es)?|ar[- ]condicionados?|coifas?'],
  ['chuveiro', 'chuveiros?|duchas?|aquecedor(es)?'],
  ['eletrico', 'tomadas?|interruptor(es)?|campainhas?|interfones?|disjuntor(es)?|fia[cç][aã]o'],
  ['lampada', 'l[aâ]mpadas?|lumin[aá]rias?|plafons?|spots?|lustres?|arandelas?|refletor(es)?|pendentes?'],
  ['torneira', 'torneiras?|misturador(es)?|monocomando'],
  ['hidraulica', 'sif[aã]o|sif[oõ]es|flex[ií]ve(l|is)|registros?|descargas?|v[aá]lvulas?|caixa acoplada|engates?|canos?|encanamentos?'],
  ['louca', 'cubas?|tanques?|pias?|vasos?|lavat[oó]rios?|bancadas?|granito|m[aá]rmore|bacias?'],
  ['revestimento', 'pisos?|azulejos?|cer[aâ]micas?|porcelanatos?|pastilhas?|revestimentos?|rodap[eé]s?|soleiras?|ladrilhos?|rejuntes?'],
  ['calcada', 'cal[cç]adas?|cimentados?|contrapisos?|concreto|asfalto|paralelep[ií]pedos?'],
  ['pintado', 'paredes?|tetos?|forros?|muros?|fachadas?|reboco|massa corrida|pintura|gesso|alvenaria|laje'],
] as [string, string][]).map(([g, p]) => [g, palavra(p)]);

const componenteDoDefeito = (texto: string) => COMPONENTES.find(([, r]) => r.test(texto || ''))?.[0] ?? null;

/** O que tem o defeito: o que vem ANTES do defeito no trecho; senão o item; senão o trecho todo. */
function componente(defeito: string, trecho: string, item: string) {
  const padrao = padraoDe(defeito);
  const m = padrao ? palavra(padrao).exec(trecho) : null;
  const antes = m ? trecho.slice(0, m.index) : '';
  return componenteDoDefeito(antes) ?? componenteDoDefeito(item) ?? componenteDoDefeito(trecho);
}

function reparoPara(defeito: string, item: string, trecho = ''): string {
  const t = (trecho || '').toLowerCase();
  const comp = componente(defeito, t, item);
  const pintado = comp === 'pintado';
  if (defeito === 'descascado') return 'Fazer pintura';
  if (defeito === 'mancha') return pintado || comp == null ? 'Fazer pintura' : 'Fazer reparo';
  if (defeito === 'sujeira') return 'Fazer faxina';
  if (defeito === 'quebrado') {
    if (comp === 'vidro') return t.includes('espelho') ? 'Trocar o espelho' : 'Trocar o vidro';
    if (comp === 'torneira') return 'Trocar torneira';
    return 'Fazer substituição';
  }
  if (defeito === 'não funciona') {
    if (comp === 'lampada' || /n[aã]o acende|queimad/.test(t)) return 'Trocar a lâmpada';
    if (comp === 'torneira') return 'Trocar torneira';
    return 'Fazer reparo';
  }
  if (defeito === 'vazamento') return comp === 'torneira' ? 'Trocar torneira' : 'Fazer reparo';
  if (defeito === 'umidade') return pintado || comp == null ? 'Fazer reparo (verificar infiltração) e pintura' : 'Fazer reparo (verificar infiltração)';
  if (defeito === 'furo' || defeito === 'trinca') {
    if (comp === 'vidro') return t.includes('espelho') ? 'Trocar o espelho' : 'Trocar o vidro';
    if (comp === 'revestimento') return 'Trocar as peças danificadas';
    return pintado ? 'Fazer reparo e pintura' : 'Fazer reparo';
  }
  if (defeito === 'risco') return pintado ? 'Fazer pintura' : 'Fazer reparo';
  return 'Fazer reparo';
}

/** Reparo para um defeito escrito livre ("tomada danificada", "lâmpada que não acende"). */
function reparoParaTexto(defeito: string, item: string): string {
  const cats = defeitosNoTexto(defeito);
  if (cats.length) return reparoPara(cats[0], item, defeito);
  return (defeito || '').toLowerCase().includes('faltando') ? 'Fazer substituição' : 'Fazer reparo';
}

const FORA_DA_PINTURA = ['vidro', 'louca', 'revestimento', 'calcada', 'torneira', 'hidraulica', 'eletrico', 'ventilador', 'chuveiro', 'lampada'];

/** Reparo sugerido (pela IA) que contradiz o defeito volta para a regra. */
function reparoCoerente(reparo: string, defeito: string, item: string): string {
  const r = (reparo || '').toLowerCase();
  const d = (defeito || '').toLowerCase();
  const cats = defeitosNoTexto(d);
  const comp = componente(cats[0] ?? '', d, item);
  if (r.includes('lâmpada') && comp !== 'lampada' && !/l[aâ]mpada|n[aã]o acende|queimad/.test(d)) return reparoParaTexto(defeito, item);
  if (r.includes('pintura') && comp != null && FORA_DA_PINTURA.includes(comp)) return reparoParaTexto(defeito, item);
  return reparo;
}

function categoriaDaMarcacao(marcacao: string): string {
  const d = (marcacao || '').startsWith(PREFIXO_DEFEITO) ? marcacao.slice(PREFIXO_DEFEITO.length).trim().toLowerCase() : '';
  return defeitosNoTexto(d)[0] ?? d;
}

const chaveDefeito = (d: string) => d.toLowerCase().replace(/\(ver foto\)/g, '').trim().replace(/^(uma?|duas?|\d+)\s+/, '').trim();

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null);
const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

function fichaDe(v: unknown): Obj {
  if (typeof v === 'string') {
    try {
      return obj(JSON.parse(v)) ?? {};
    } catch {
      return {};
    }
  }
  return obj(v) ?? {};
}

export interface ReparoSugerido {
  defeito: string;
  reparo: string;
  origem: 'texto' | 'ia' | 'foto' | 'manual';
}

/** Sugestão de reparos de um item (entrada/constatação), como o laudo monta: texto, IA, fotos marcadas e manuais. */
export function reparosDoItem(i: Pick<ItemLaudo, 'nome' | 'texto' | 'ficha' | 'entradaItemId' | 'entradaTexto' | 'fotos'>): ReparoSugerido[] {
  const ficha = fichaDe(i.ficha);
  const ajustes = obj(ficha._reparos) ?? {};
  const lista: ReparoSugerido[] = [];
  const vistos: string[] = [];
  const add = (defeito: string, reparo: string, origem: ReparoSugerido['origem'], antigo = '') => {
    const k = chaveDefeito(defeito);
    if (!k || vistos.some((v) => k.includes(v) || v.includes(k))) return;
    vistos.push(k);
    const aj = obj(ajustes[`${origem}:${k}`]) ?? (antigo ? obj(ajustes[`${origem}:${chaveDefeito(antigo)}`]) : null) ?? {};
    if (aj.removido === true) return;
    lista.push({ defeito, reparo: txt(aj.reparo) || reparo, origem });
  };
  const semEntrada = !i.entradaItemId && !txt(i.entradaTexto);
  const doTexto = semEntrada ? defeitosNoTexto(i.texto) : [];
  for (const d of doTexto) {
    const trecho = trechoDoDefeito(i.texto, d);
    add(trecho, reparoPara(d, i.nome, trecho), 'texto', trechoDoDefeito(i.texto, d, false));
  }
  for (const bruto of Array.isArray(ficha._defeitos) ? ficha._defeitos : []) {
    const d = obj(bruto);
    const desc = txt(d?.descricao);
    if (!d || !desc) continue;
    const rep = txt(d.reparo);
    add(desc, rep ? reparoCoerente(rep, desc, i.nome) : reparoParaTexto(desc, i.nome), 'ia');
  }
  for (const f of i.fotos) {
    const m = f.marcacao ?? '';
    if (f.midia === 'video' || !m.startsWith(PREFIXO_DEFEITO)) continue;
    const d = m.slice(PREFIXO_DEFEITO.length).trim();
    if (doTexto.includes(categoriaDaMarcacao(m))) continue; // o texto já descreve este defeito
    add(`${d} (ver foto)`, reparoPara(categoriaDaMarcacao(m), i.nome, d), 'foto');
  }
  for (const bruto of Array.isArray(ficha._reparos_manuais) ? ficha._reparos_manuais : []) {
    const d = obj(bruto);
    if (d && txt(d.descricao)) lista.push({ defeito: txt(d.descricao), reparo: txt(d.reparo) || 'Fazer reparo', origem: 'manual' });
  }
  return lista;
}

// ---------------------------------------------------------------- a lista

const ROTULO_MEDIDOR: Record<string, string> = { energia: 'energia', agua: 'água', gas: 'gás' };

export function pendenciasDados(
  laudo: Laudo,
  /** Metragem do agendamento (portal_agenda.m2). `undefined` = não deu para ler: aí a metragem não é apontada. */
  m2Agendamento?: number | null,
): PendenciaDado[] {
  const p: PendenciaDado[] = [];
  const c = laudo.cabecalho;
  const tipo = sem(c.tipo || 'entrada');
  const entradaOuSaida = tipo === 'entrada' || tipo === 'saida';
  // Constatação sai pelo mesmo gerador da entrada (mesma seção SUGESTÃO DE REPAROS): os itens são conferidos igual.
  const comoEntrada = tipo === 'entrada' || tipo === 'constatacao';

  p.push(...horario(c.data, c.fim));

  if (!(Number(c.metragem) > 0) && m2Agendamento !== undefined && !(Number(m2Agendamento) > 0)) {
    p.push({ codigo: 'metragem', mensagem: 'Metragem em branco na vistoria e no agendamento: o laudo vai sair sem a metragem do imóvel.' });
  }

  if (entradaOuSaida) {
    const ms = laudo.medidores ?? [];
    if (Object.keys(ROTULO_MEDIDOR).every((t) => ms.some((m) => m.tipo === t && m.naoPossui))) {
      p.push({ codigo: 'medidores', mensagem: 'Os três medidores (energia, água e gás) estão marcados como "não possui". Confirme com o vistoriador se o imóvel realmente não tem nenhum medidor.' });
    }
    // Chaves: o app não trava mais a conclusão; o que faltou aparece aqui.
    const ch = c.chaves;
    if (ch) {
      const falta = ch.com == null ? ['dizer se tem chaves']
        : ch.com ? [ch.quantidade > 0 ? '' : 'a quantidade', ch.fotos > 0 ? '' : 'a foto', ch.local.trim() ? '' : 'com quem estão'].filter(Boolean)
        : ch.motivo.trim() ? [] : ['o motivo de estar sem chaves'];
      if (falta.length) p.push({ codigo: 'chaves', mensagem: `Chaves: falta ${falta.join(', ')}.` });
    }
  }

  for (const a of laudo.ambientes) {
    if (nomeCurto(a.nome)) {
      p.push({ codigo: 'nome_ambiente', ambienteId: a.id, mensagem: `Ambiente ${a.numero} com nome muito curto: "${a.nome}". Confira se o nome está completo.` });
    }
    for (const i of a.itens) {
      const onde = `${a.nome} › ${i.numero} ${i.nome}`;
      const base = { ambienteId: a.id, itemId: i.id };
      const texto = (i.texto || '').trim();
      if (tipo === 'revistoria') {
        if (i.situacao === 'aprovado' && !i.fotos.length) p.push({ codigo: 'aprovado_sem_foto', ...base, mensagem: `${onde}: aprovado sem nenhuma foto do reparo feito.` });
        continue;
      }
      if (!entradaOuSaida && !comoEntrada) continue;
      // Saída: item igual à entrada ("Sem divergências.") não descreve estado; item sem texto já é outro aviso da revisão.
      const semDivergencia = tipo === 'saida' && (i.situacao === 'igual' || /\bsem divergencias?\b/.test(sem(texto)));
      if (texto && !semDivergencia && !temEstado(texto)) {
        p.push({ codigo: 'sem_estado', ...base, mensagem: `${onde}: o texto não diz o estado (novo, em bom estado, com desgastes, danificado, funcionando…).` });
      }
      // Só a pintura NOVA com pedido de pintura é contradição. "Em bom estado, com manchas" pedindo pintura é a regra
      // normal do laudo (bom estado = marcas leves de uso) e não entra aqui, para o aviso não disparar à toa.
      const boa = pinturaBoa(texto);
      if (boa === 'nova') {
        // Entrada: a seção SUGESTÃO DE REPAROS (regra do laudo); saída: o reparo escrito no item.
        const reparos = comoEntrada ? reparosDoItem(i).map((r) => r.reparo) : [i.reparo ?? ''];
        const pintura = reparos.find((r) => /pintura/i.test(r));
        if (pintura) {
          p.push({ codigo: 'pintura', ...base, mensagem: `${onde}: a sugestão de reparos pede "${pintura}", mas o texto diz que a pintura é nova.` });
        }
      }
    }
  }
  return p;
}
