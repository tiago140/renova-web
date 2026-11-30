// Nomes bonitos para cidade/região (no banco a cidade vem em maiúsculas e sem acento, e a região é o "grupo" da agenda).
const ACENTOS: Record<string, string> = {
  PAULINIA: 'Paulínia', TIETE: 'Tietê', COSMOPOLIS: 'Cosmópolis', 'SAO PAULO': 'São Paulo', 'SAO PEDRO': 'São Pedro', JUNDIAI: 'Jundiaí',
  'SANTA BARBARA D OESTE': "Santa Bárbara d'Oeste", 'SANTA BARBARA DOESTE': "Santa Bárbara d'Oeste", ITU: 'Itu', IPERO: 'Iperó', BOITUVA: 'Boituva',
  LIMEIRAPAULINIA: 'Limeira e Paulínia', LIMEIRA: 'Limeira', PAULINIA: 'Paulínia, Campinas e Cosmópolis', 'CERQUILHO E TIETE': 'Cerquilho e Tietê', 'CERQUILHO E TIETÊ': 'Cerquilho e Tietê',
  'PAULÍNIA / CAMPINAS': 'Paulínia e Campinas', 'SOROCABA / CAPIVARI': 'Sorocaba e Capivari',
};
const MINUSC = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
export function nomeLugar(s: string | null | undefined, sem = '—'): string {
  if (!s) return sem;
  const k = s.trim().toUpperCase();
  if (ACENTOS[k]) return ACENTOS[k]!;
  return s.trim().toLowerCase().split(/\s+/).map((p, i) => (i > 0 && MINUSC.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');
}
export const iniciais = (s: string | null | undefined) =>
  (s ?? '').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
/** Nome curto da imobiliária (as do banco vêm em maiúsculas). */
export function nomeImob(s: string | null | undefined): string {
  if (!s) return 'Sem imobiliária';
  return s === s.toUpperCase() ? nomeLugar(s).replace(/\bRe\/max\b/i, 'RE/MAX') : s;
}
export const LETRA_TIPO: Record<string, string> = { ENTRADA: 'E', CONSTATACAO: 'C', SAIDA: 'S', REVISTORIA: 'R', OUTRO: '·' };
