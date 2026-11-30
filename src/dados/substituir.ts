// Localizar e substituir nos textos dos itens (igual ao Word): acha todas as ocorrências, mostra antes × depois e
// troca as marcadas de uma vez. Sem React: a tela (telas/LocalizarSubstituir.tsx) e os testes usam estas funções.

export interface OpcoesBusca {
  /** Só a palavra inteira ("porta" não pega "portão" nem "portas"). */
  palavraInteira: boolean;
  /** Diferenciar maiúsculas e minúsculas. */
  maiusculas: boolean;
  /** "macaneta" também acha "maçaneta". */
  semAcento: boolean;
}

export interface Trecho {
  inicio: number;
  fim: number;
  /** O texto achado, como está no laudo. */
  achado: string;
  /** Troca própria deste trecho (aba Português); sem ela vale o "Trocar por" da busca. */
  novo?: string;
}

const VARIANTES: Record<string, string> = {
  a: 'aáàâãä', e: 'eéèêë', i: 'iíìîï', o: 'oóòôõö', u: 'uúùûü', c: 'cç', n: 'nñ',
};
const tirarAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
const ehLetraOuNumero = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
const ehMaiuscula = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();

/** Expressão da busca, ou null quando não há o que procurar. Espaços seguidos valem como um (e acham quebra de linha). */
export function montarBusca(termo: string, o: OpcoesBusca): RegExp | null {
  const t = (termo ?? '').normalize('NFC');
  if (!t.trim()) return null;
  let corpo = '';
  for (let k = 0; k < t.length; k++) {
    const c = t[k];
    if (/\s/.test(c)) {
      while (k + 1 < t.length && /\s/.test(t[k + 1])) k++;
      corpo += '\\s+';
      continue;
    }
    const base = tirarAcento(c).toLowerCase();
    if (o.semAcento && VARIANTES[base]) {
      const v = VARIANTES[base];
      // diferenciando maiúsculas, a classe fica na caixa digitada; senão a flag i cuida das duas
      corpo += `[${o.maiusculas && ehMaiuscula(c) ? v.toUpperCase() : v}]`;
    } else {
      corpo += escapar(c);
    }
  }
  const ini = o.palavraInteira && ehLetraOuNumero(t.trimStart()[0]) ? '(?<![\\p{L}\\p{N}_])' : '';
  const fim = o.palavraInteira && ehLetraOuNumero(t.trimEnd().slice(-1)) ? '(?![\\p{L}\\p{N}_])' : '';
  try {
    return new RegExp(ini + corpo + fim, o.maiusculas ? 'gu' : 'giu');
  } catch {
    return null;
  }
}

/** Todas as ocorrências da busca num texto (sem sobreposição, na ordem). */
export function acharNoTexto(texto: string, re: RegExp | null): Trecho[] {
  if (!re || !texto) return [];
  const out: Trecho[] = [];
  for (const m of texto.matchAll(new RegExp(re.source, re.flags))) {
    if (!m[0]) continue;
    out.push({ inicio: m.index!, fim: m.index! + m[0].length, achado: m[0] });
  }
  return out;
}

/**
 * Sem diferenciar maiúsculas, a troca segue a caixa do que foi achado (como o Word): "Porta" → "Janela",
 * "PORTA" → "JANELA", "porta" → como foi digitado.
 */
export function ajustarCaixa(achado: string, novo: string): string {
  if (!novo) return novo;
  const letras = achado.replace(/[^\p{L}]/gu, '');
  if (letras.length > 1 && ehMaiuscula(letras)) return novo.toUpperCase();
  const primeira = achado.match(/\p{L}/u)?.[0];
  if (primeira && ehMaiuscula(primeira)) {
    const k = novo.search(/\p{L}/u);
    if (k >= 0) return novo.slice(0, k) + novo[k].toUpperCase() + novo.slice(k + 1);
  }
  return novo;
}

/** O que entra no lugar de um trecho. */
// 30/11/2026 (Tiago): a troca sai exatamente como foi digitada. Antes seguia a caixa do que foi achado ("PORTA" →
// "JANELA", "Porta" → "Janela") e o texto novo aparecia com maiúscula sem ninguém ter pedido.
export const trocaDe = (_t: Trecho, novo: string, _o: OpcoesBusca) => novo;

/**
 * Cola o que vem depois de um trecho apagado sem deixar espaço dobrado, espaço antes de pontuação nem ", ,".
 * Só mexe na emenda: o resto do texto fica como estava.
 */
function colar(antes: string, depois: string, maiusculaNoInicio: boolean): string {
  const a = antes.replace(/\s+$/, '');
  const d = depois.replace(/^\s+/, '');
  // apagou o começo do texto: "Uma porta…" sem "Uma" → "Porta…"
  if (!a) return maiusculaNoInicio && /^\p{Ll}/u.test(d) ? d[0].toUpperCase() + d.slice(1) : d;
  if (!d) return a;
  if (/[,;]$/.test(a) && /^[,;.]/.test(d)) return a.slice(0, -1) + d; // "a, , c" → "a, c" · "a, ." → "a."
  if (/^[,.;:!?)]/.test(d)) return a + d; // "porta ," → "porta,"
  if (a !== antes || d !== depois) return `${a} ${d}`; // um espaço só
  return antes + depois; // apagou o meio de uma palavra
}

/** Aplica as trocas dos trechos escolhidos e devolve o texto novo. */
export function substituirNoTexto(texto: string, trechos: Trecho[], novo: string, o: OpcoesBusca): string {
  const ord = [...trechos].sort((x, y) => x.inicio - y.inicio);
  const maiusculaNoInicio = /^\s*\p{Lu}/u.test(texto);
  let saida = '';
  let pos = 0;
  let apagou = false;
  const juntar = (pedaco: string) => (saida = apagou ? colar(saida, pedaco, maiusculaNoInicio) : saida + pedaco);
  for (const t of ord) {
    if (t.inicio < pos) continue; // sobreposição: fica a primeira
    juntar(texto.slice(pos, t.inicio));
    const r = t.novo ?? trocaDe(t, novo, o);
    saida += r;
    apagou = r === '';
    pos = t.fim;
  }
  juntar(texto.slice(pos));
  return saida;
}

/** Pedaço do texto em volta do trecho, para a lista (corta em palavra inteira). */
export function contexto(texto: string, t: Trecho, folga = 42): { antes: string; depois: string } {
  let a = Math.max(0, t.inicio - folga);
  let b = Math.min(texto.length, t.fim + folga);
  if (a > 0) {
    const k = texto.indexOf(' ', a);
    if (k >= 0 && k < t.inicio) a = k + 1;
  }
  if (b < texto.length) {
    const k = texto.lastIndexOf(' ', b);
    if (k > t.fim) b = k;
  }
  return {
    antes: (a > 0 ? '…' : '') + texto.slice(a, t.inicio),
    depois: texto.slice(t.fim, b) + (b < texto.length ? '…' : ''),
  };
}
