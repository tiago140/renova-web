// "Descrever com IA" no painel (Tiago, 28/11/2026): só ADM master, e só quando a descrição do item está vazia ou
// muito fora do padrão. A MESMA regra roda no servidor (painel-ia, descricaoForaDoPadrao) — manter as duas iguais.
// "Muito fora do padrão" = texto curto demais, texto de enchimento ("ok", "conforme foto") ou sem dizer o estado.

const ENCHIMENTO = /^(ok|okay|item ok|normal|n\/?a|nada|sem obs\.?|sem observa[cç](ao|oes|ão|ões)|conforme fotos?|ver fotos?|idem|-+|\.+|x+)$/i;
const ESTADO = /(bom|boa|[oó]tim|regular|ruim|nov[oa]s?\b|conservad|desgast|avari|danific|trinc|quebrad|rachad|manchad|riscad|amassad|descascad|oxidad|enferruj|solt[oa]|faltand|ausente|funcionand|funcional|perfeit|[ií]ntegr|limp|suj|defeito|vazament|infiltr|mofo|bolor|desbotad|lascad|empenad|furad|estufad)/i;

export function descricaoForaDoPadrao(texto: string | null | undefined): boolean {
  const t = (texto ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  if (ENCHIMENTO.test(t.replace(/[.!]+$/, '').trim())) return true;
  const palavras = t.split(' ').filter((w) => /[a-zà-ú]/i.test(w));
  if (palavras.length < 6) return true;
  if (!ESTADO.test(t.normalize('NFC'))) return true;
  return false;
}
