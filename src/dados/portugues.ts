// Revisão de português sem IA (aba "Português" do Localizar e substituir): regras da norma-padrão do Brasil que mais
// aparecem em laudo — concordância nominal e verbal, Acordo Ortográfico de 2009, mau × mal, palavras parecidas,
// crase em locução, espaços e pontuação. A ortografia palavra por palavra vem do dicionário (ortografia.worker.ts).
// Regra boa aqui é regra que quase nunca erra: na dúvida, não aponta.

export type TipoProblema = 'ortografia' | 'concordancia' | 'acordo' | 'uso' | 'pontuacao';

export interface Problema {
  inicio: number;
  fim: number;
  achado: string;
  /** Primeira sugestão (a que "Trocar" usa). */
  sugestao: string;
  /** Outras sugestões (ortografia). */
  outras?: string[];
  tipo: TipoProblema;
  /** Explicação curta para a pessoa entender por que mudar. */
  motivo: string;
}

export const ROTULO_TIPO: Record<TipoProblema, string> = {
  ortografia: 'Ortografia',
  concordancia: 'Concordância',
  acordo: 'Acordo Ortográfico',
  uso: 'Palavras e expressões',
  pontuacao: 'Pontuação e espaços',
};

// ---------- léxico: substantivos do laudo (gênero e plural) ----------

type Genero = 'm' | 'f';
interface Subst { g: Genero; sg: string; pl: string; n: 's' | 'p' }

// "palavra:g[:plural]" — plural regular calculado (portão → portões, interruptor → interruptores, flexível → flexíveis).
const SUBSTANTIVOS = [
  // femininos
  'porta:f', 'janela:f', 'parede:f', 'tomada:f', 'torneira:f', 'lâmpada:f', 'chave:f', 'fechadura:f', 'maçaneta:f',
  'dobradiça:f', 'grade:f', 'pia:f', 'cuba:f', 'bancada:f', 'pastilha:f', 'telha:f', 'viga:f', 'luminária:f', 'arandela:f',
  'cortina:f', 'persiana:f', 'soleira:f', 'pingadeira:f', 'numeração:f', 'pintura:f', 'tampa:f', 'válvula:f', 'ducha:f',
  'caixa:f', 'banheira:f', 'piscina:f', 'escada:f', 'calha:f', 'laje:f', 'mureta:f', 'cerca:f', 'lixeira:f', 'prateleira:f',
  'gaveta:f', 'divisória:f', 'moldura:f', 'sanca:f', 'cobertura:f', 'churrasqueira:f', 'coifa:f', 'fiação:f', 'tubulação:f',
  'infiltração:f', 'mancha:f', 'trinca:f', 'rachadura:f', 'fissura:f', 'peça:f', 'placa:f', 'tela:f', 'trava:f', 'tranca:f',
  'campainha:f', 'câmera:f', 'antena:f', 'bomba:f', 'haste:f', 'alça:f', 'veneziana:f', 'esquadria:f', 'guarnição:f',
  'canaleta:f', 'folha:f', 'ferragem:f', 'roldana:f', 'corrediça:f', 'chapa:f', 'manta:f', 'fachada:f', 'calçada:f',
  'floreira:f', 'jardineira:f', 'lareira:f', 'geladeira:f', 'cama:f', 'mesa:f', 'cadeira:f', 'estante:f', 'cômoda:f',
  'lâmina:f', 'mola:f', 'base:f', 'borda:f', 'junta:f', 'parte:f', 'cabeceira:f', 'vidraça:f', 'bica:f', 'saboneteira:f',
  'papeleira:f', 'toalheira:f', 'cuba:f', 'tampa:f', 'banca:f', 'pedra:f', 'fita:f', 'emenda:f', 'rede:f', 'boia:f',
  'descarga:f', 'caixa-d\'água:f:caixas-d\'água', 'mão-francesa:f:mãos-francesas', 'ponteira:f', 'roseta:f', 'espelheira:f',
  'luz:f:luzes', 'cor:f:cores', 'parede:f', 'tinta:f', 'massa:f', 'argamassa:f', 'tabica:f', 'porta-janela:f:portas-janelas',
  // masculinos
  'piso:m', 'rodapé:m', 'teto:m', 'forro:m', 'interruptor:m', 'espelho:m', 'armário:m', 'puxador:m', 'registro:m', 'ralo:m',
  'vaso:m', 'box:m:box', 'batente:m', 'vidro:m', 'azulejo:m', 'trinco:m', 'controle:m', 'motor:m', 'portão:m', 'tanque:m',
  'chuveiro:m', 'sifão:m', 'vitrô:m', 'basculante:m', 'plafon:m', 'spot:m', 'lustre:m', 'ventilador:m', 'gabinete:m',
  'assento:m', 'acabamento:m', 'revestimento:m', 'rejunte:m', 'porcelanato:m', 'carpete:m', 'laminado:m', 'taco:m',
  'degrau:m', 'corrimão:m:corrimãos', 'guarda-corpo:m:guarda-corpos', 'telhado:m', 'muro:m', 'quadro:m', 'disjuntor:m',
  'medidor:m', 'hidrômetro:m', 'aquecedor:m', 'fogão:m', 'forno:m', 'cooktop:m', 'exaustor:m', 'toalheiro:m', 'cabide:m',
  'suporte:m', 'nicho:m', 'tampo:m', 'friso:m', 'peitoril:m', 'caixilho:m', 'trilho:m', 'painel:m:painéis', 'varal:m',
  'portal:m', 'alçapão:m', 'rufo:m', 'ladrilho:m', 'cano:m', 'flexível:m:flexíveis', 'engate:m', 'filtro:m', 'dreno:m',
  'furo:m', 'risco:m', 'desgaste:m', 'dano:m', 'defeito:m', 'parafuso:m', 'gancho:m', 'interfone:m', 'cabo:m', 'fio:m',
  'bocal:m:bocais', 'soquete:m', 'pendente:m', 'móvel:m:móveis', 'sofá:m', 'banco:m', 'balcão:m', 'tapete:m', 'colchão:m',
  'mármore:m', 'granito:m', 'lavatório:m', 'tubo:m', 'ar-condicionado:m:ares-condicionados', 'condensador:m', 'olho-mágico:m:olhos-mágicos',
  'cadeado:m', 'lambri:m', 'deck:m', 'rack:m', 'closet:m', 'boiler:m:boilers', 'pilar:m', 'vão:m:vãos', 'gradil:m:gradis',
  'canteiro:m', 'gramado:m', 'jardim:m:jardins', 'banheiro:m', 'quarto:m', 'corredor:m', 'hall:m', 'quintal:m:quintais',
  'mictório:m', 'bidê:m', 'chuveirinho:m', 'misturador:m', 'monocomando:m', 'aquecimento:m', 'sensor:m', 'refletor:m',
  'cabideiro:m', 'freezer:m:freezers', 'micro-ondas:m:micro-ondas', 'lustre:m', 'prego:m', 'buraco:m', 'emboço:m', 'reboco:m',
];

const tirar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
function pluralDe(sg: string): string {
  if (/ão$/.test(sg)) return sg.replace(/ão$/, 'ões');
  if (/[rzs]$/.test(sg)) return sg + 'es';
  if (/el$/.test(sg)) return sg.replace(/el$/, 'éis');
  if (/[aeou]l$/.test(sg)) return sg.replace(/l$/, 'is');
  if (/il$/.test(sg)) return sg.replace(/il$/, 'is');
  if (/m$/.test(sg)) return sg.replace(/m$/, 'ns');
  return sg + 's';
}
const LEXICO = new Map<string, Subst>();
for (const e of SUBSTANTIVOS) {
  const [sg, g, pl0] = e.split(':');
  const pl = pl0 ?? pluralDe(sg);
  LEXICO.set(sg, { g: g as Genero, sg, pl, n: 's' });
  if (pl !== sg) LEXICO.set(pl, { g: g as Genero, sg, pl, n: 'p' });
}
const subst = (w: string) => LEXICO.get(w.toLowerCase());

// ---------- adjetivos e particípios que variam em -o/-a/-os/-as ----------

const ADJ_LISTA = new Set([
  'novo', 'velho', 'completo', 'incompleto', 'solto', 'sujo', 'limpo', 'aberto', 'torto', 'frouxo', 'branco', 'preto',
  'amarelo', 'vermelho', 'roxo', 'escuro', 'claro', 'liso', 'áspero', 'rústico', 'metálico', 'cerâmico', 'embutido',
  'sobreposto', 'exposto', 'interno', 'externo', 'quebrado', 'único', 'duplo', 'pequeno', 'médio', 'alto', 'baixo',
  'largo', 'estreito', 'comprido', 'curto', 'redondo', 'quadrado', 'antigo', 'moderno', 'perfeito', 'danificado',
  'conservado', 'molhado', 'úmido', 'seco', 'oxidado', 'enferrujado', 'encardido', 'empenado', 'estufado', 'desbotado',
]);
/** Substantivos com cara de particípio (não são adjetivo). */
const NOMES_ADO = new Set([
  'estado', 'lado', 'telhado', 'gramado', 'cadeado', 'teclado', 'tecido', 'ruído', 'sentido', 'cuidado', 'dado', 'mercado',
  'prado', 'sobrado', 'soldado', 'vestido', 'partido', 'pedido', 'período', 'bordado', 'cercado', 'marido', 'ouvido',
  'resultado', 'chiado', 'enfeitado', 'cuidada', 'entrada', 'saída', 'escada', 'calçada', 'tomada', 'bancada', 'sacada',
  'fachada', 'jornada', 'camada', 'chegada', 'mudada', 'virada', 'parada', 'pancada', 'geada', 'enxurrada', 'empada',
  'vida', 'medida', 'ida', 'comida', 'bebida', 'descida', 'subida', 'batida', 'ferida', 'saída', 'avenida', 'partida',
]);

/** Raiz e terminação de um adjetivo variável, ou null. */
function adjetivo(w: string): { raiz: string; g: Genero; n: 's' | 'p' } | null {
  const l = w.toLowerCase();
  if (NOMES_ADO.has(l) || LEXICO.has(l) || NOMES_ADO.has(l.replace(/s$/, ''))) return null;
  const m = l.match(/^(.{2,}?)(o|a|os|as)$/);
  if (!m) return null;
  const [, raiz, fim] = m;
  const base = raiz + 'o';
  if (NOMES_ADO.has(base) || NOMES_ADO.has(raiz + 'a')) return null;
  const participio = /(ad|id)$/.test(raiz) && raiz.length >= 4;
  if (!participio && !ADJ_LISTA.has(base)) return null;
  return { raiz, g: fim.startsWith('o') ? 'm' : 'f', n: fim.endsWith('s') ? 'p' : 's' };
}
const flexionar = (raiz: string, g: Genero, n: 's' | 'p') => raiz + (g === 'm' ? 'o' : 'a') + (n === 'p' ? 's' : '');

/** Mantém a caixa do original ("Duas" → "Duas"). */
function comCaixa(original: string, novo: string) {
  if (original.length > 1 && original === original.toUpperCase() && original !== original.toLowerCase()) return novo.toUpperCase();
  if (original[0] && original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) return novo[0].toUpperCase() + novo.slice(1);
  return novo;
}

// ---------- palavras do texto ----------

interface Palavra { w: string; i: number; f: number }
function palavras(texto: string): Palavra[] {
  const out: Palavra[] = [];
  for (const m of texto.matchAll(/[\p{L}\p{N}]+(?:[-'’][\p{L}]+)*/gu)) out.push({ w: m[0], i: m.index!, f: m.index! + m[0].length });
  return out;
}
/** Só espaço entre duas palavras (sem vírgula, ponto…). */
const juntas = (t: string, a: Palavra, b: Palavra) => /^\s+$/.test(t.slice(a.f, b.i));
const PREP_GENITIVO = new Set(['de', 'do', 'da', 'dos', 'das']);

// ---------- concordância nominal: determinante + substantivo ----------

const DET: Record<string, { g?: Genero; n: 's' | 'p'; par?: string }> = {
  um: { g: 'm', n: 's', par: 'uma' }, uma: { g: 'f', n: 's', par: 'um' },
  uns: { g: 'm', n: 'p', par: 'umas' }, umas: { g: 'f', n: 'p', par: 'uns' },
  dois: { g: 'm', n: 'p', par: 'duas' }, duas: { g: 'f', n: 'p', par: 'dois' },
  ambos: { g: 'm', n: 'p', par: 'ambas' }, ambas: { g: 'f', n: 'p', par: 'ambos' },
  vários: { g: 'm', n: 'p', par: 'várias' }, várias: { g: 'f', n: 'p', par: 'vários' },
  alguns: { g: 'm', n: 'p', par: 'algumas' }, algumas: { g: 'f', n: 'p', par: 'alguns' },
  muitos: { g: 'm', n: 'p', par: 'muitas' }, muitas: { g: 'f', n: 'p', par: 'muitos' },
  poucos: { g: 'm', n: 'p', par: 'poucas' }, poucas: { g: 'f', n: 'p', par: 'poucos' },
  nenhum: { g: 'm', n: 's', par: 'nenhuma' }, nenhuma: { g: 'f', n: 's', par: 'nenhum' },
  o: { g: 'm', n: 's', par: 'a' }, os: { g: 'm', n: 'p', par: 'as' }, as: { g: 'f', n: 'p', par: 'os' },
  três: { n: 'p' }, quatro: { n: 'p' }, cinco: { n: 'p' }, seis: { n: 'p' }, sete: { n: 'p' }, oito: { n: 'p' },
  nove: { n: 'p' }, dez: { n: 'p' },
};

function concordanciaNominal(t: string, ps: Palavra[], out: Problema[]) {
  for (let k = 0; k + 1 < ps.length; k++) {
    const a = ps[k], b = ps[k + 1];
    if (!juntas(t, a, b)) continue;
    const det = /^\d+$/.test(a.w) ? (Number(a.w) >= 2 ? { n: 'p' as const } : Number(a.w) === 1 ? { n: 's' as const } : null) : DET[a.w.toLowerCase()];
    const s = subst(b.w);
    if (!det || !s) continue;
    // "a" e "o" antes de número/sigla etc. já ficaram de fora; "o" só com substantivo do léxico
    let novoDet = a.w, novoSub = b.w;
    if (det.g && det.g !== s.g && det.par) novoDet = comCaixa(a.w, det.par);
    if (det.n !== s.n) novoSub = comCaixa(b.w, det.n === 'p' ? s.pl : s.sg);
    if (novoDet === a.w && novoSub === b.w) continue;
    out.push({
      inicio: a.i, fim: b.f, achado: t.slice(a.i, b.f), sugestao: `${novoDet} ${novoSub}`, tipo: 'concordancia',
      motivo: novoDet !== a.w ? `"${s.sg}" é ${s.g === 'f' ? 'feminino' : 'masculino'}: o número e o artigo concordam com ele.` : 'O substantivo concorda em número com o numeral/artigo.',
    });
  }
}

// ---------- concordância nominal: substantivo + adjetivo ----------

function substantivoAdjetivo(t: string, ps: Palavra[], out: Problema[]) {
  for (let k = 0; k + 1 < ps.length; k++) {
    const a = ps[k], b = ps[k + 1];
    if (!juntas(t, a, b)) continue;
    const s = subst(a.w);
    const adj = adjetivo(b.w);
    if (!s || !adj) continue;
    if (k > 0 && PREP_GENITIVO.has(ps[k - 1].w.toLowerCase())) continue; // "piso de madeira danificado": o adjetivo pode ser do piso
    // "maçaneta e fechadura completa": quem cuida é a regra da coordenação
    if (k >= 2 && ps[k - 1].w.toLowerCase() === 'e' && subst(ps[k - 2].w)) continue;
    if (adj.g === s.g && adj.n === s.n) continue;
    const certo = comCaixa(b.w, flexionar(adj.raiz, s.g, s.n));
    out.push({
      inicio: b.i, fim: b.f, achado: b.w, sugestao: certo, tipo: 'concordancia',
      motivo: `Concorda com "${a.w}" (${s.g === 'f' ? 'feminino' : 'masculino'}, ${s.n === 'p' ? 'plural' : 'singular'}).`,
    });
  }
}

/** "maçaneta e fechadura completa" → "completas"; "piso e rodapé danificado" → "danificados". */
function coordenacao(t: string, ps: Palavra[], out: Problema[]) {
  for (let k = 0; k + 3 < ps.length; k++) {
    const [n1, e, n2, ad] = [ps[k], ps[k + 1], ps[k + 2], ps[k + 3]];
    if (e.w.toLowerCase() !== 'e' || !juntas(t, n1, e) || !juntas(t, e, n2) || !juntas(t, n2, ad)) continue;
    if (k > 0 && PREP_GENITIVO.has(ps[k - 1].w.toLowerCase())) continue;
    const s1 = subst(n1.w), s2 = subst(n2.w), adj = adjetivo(ad.w);
    if (!s1 || !s2 || !adj || adj.n === 'p') continue;
    const g: Genero = s1.g === 'm' || s2.g === 'm' ? 'm' : 'f';
    out.push({
      inicio: ad.i, fim: ad.f, achado: ad.w, sugestao: comCaixa(ad.w, flexionar(adj.raiz, g, 'p')), tipo: 'concordancia',
      motivo: 'Se vale para os dois, o adjetivo vai para o plural (masculino se algum for masculino). Se for só do último, deixe como está.',
    });
  }
}

// ---------- concordância verbal ----------

const VERBOS: [string, string][] = [
  ['está', 'estão'], ['estava', 'estavam'], ['esteve', 'estiveram'], ['é', 'são'], ['era', 'eram'], ['foi', 'foram'],
  ['fica', 'ficam'], ['ficou', 'ficaram'], ['funciona', 'funcionam'], ['funcionou', 'funcionaram'], ['apresenta', 'apresentam'],
  ['apresentou', 'apresentaram'], ['possui', 'possuem'], ['tem', 'têm'], ['contém', 'contêm'], ['mantém', 'mantêm'],
  ['vem', 'vêm'], ['abre', 'abrem'], ['fecha', 'fecham'], ['liga', 'ligam'], ['acende', 'acendem'], ['vaza', 'vazam'],
  ['precisa', 'precisam'], ['necessita', 'necessitam'], ['aparenta', 'aparentam'], ['encontra-se', 'encontram-se'],
  ['trava', 'travam'], ['range', 'rangem'], ['goteja', 'gotejam'], ['escoa', 'escoam'],
];
const VSG = new Map(VERBOS.map(([s, p]) => [s, p]));
const VPL = new Map(VERBOS.map(([s, p]) => [p, s]));
const ADV = new Set(['não', 'também', 'ainda', 'já', 'só']);
const PREPOSICAO = /^(de|do|da|dos|das|em|no|na|nos|nas|com|sem|para|por|pelo|pela|pelos|pelas|sobre|sob|entre)$/i;

function concordanciaVerbal(t: string, ps: Palavra[], out: Problema[]) {
  for (let k = 0; k + 1 < ps.length; k++) {
    const s = subst(ps[k].w);
    if (!s) continue;
    if (k > 0 && PREPOSICAO.test(ps[k - 1].w)) continue;
    let j = k + 1;
    if (j < ps.length && ADV.has(ps[j].w.toLowerCase()) && juntas(t, ps[j - 1], ps[j])) j++;
    if (j >= ps.length || !juntas(t, ps[j - 1], ps[j])) continue;
    const v = ps[j].w.toLowerCase();
    // sujeito composto: "maçaneta e fechadura funciona"
    // ("porta com maçaneta e fechadura funciona": o sujeito é a porta — preposição antes do primeiro, não conta)
    const composto = k >= 2 && ps[k - 1].w.toLowerCase() === 'e' && !!subst(ps[k - 2].w) && juntas(t, ps[k - 2], ps[k - 1]) && juntas(t, ps[k - 1], ps[k])
      && !(k >= 3 && PREPOSICAO.test(ps[k - 3].w));
    const plural = s.n === 'p' || composto;
    if (plural && VSG.has(v)) {
      out.push({ inicio: ps[j].i, fim: ps[j].f, achado: ps[j].w, sugestao: comCaixa(ps[j].w, VSG.get(v)!), tipo: 'concordancia',
        motivo: composto ? 'Sujeito composto (dois itens): o verbo vai para o plural.' : `O verbo concorda com "${ps[k].w}" (plural).` });
    } else if (!plural && VPL.has(v)) {
      out.push({ inicio: ps[j].i, fim: ps[j].f, achado: ps[j].w, sugestao: comCaixa(ps[j].w, VPL.get(v)!), tipo: 'concordancia',
        motivo: `O verbo concorda com "${ps[k].w}" (singular).` });
    }
  }
  // haver = existir fica no singular; "existe"/"falta" + plural
  for (let k = 0; k + 1 < ps.length; k++) {
    const v = ps[k].w.toLowerCase(), prox = ps[k + 1];
    if (!juntas(t, ps[k], prox)) continue;
    const pl = (w: string) => { const s = subst(w); return (s && s.n === 'p') || (DET[w.toLowerCase()]?.n === 'p') || (/^\d+$/.test(w) && Number(w) >= 2); };
    if ((v === 'haviam' || v === 'houveram') && !/(ad|id)[oa]s?$|^(feito|posto|aberto|sido)/i.test(prox.w)) {
      out.push({ inicio: ps[k].i, fim: ps[k].f, achado: ps[k].w, sugestao: comCaixa(ps[k].w, v === 'haviam' ? 'havia' : 'houve'), tipo: 'concordancia',
        motivo: 'Haver no sentido de existir fica no singular (havia trincas, houve infiltração).' });
    } else if ((v === 'existe' || v === 'falta' || v === 'existia' || v === 'faltava') && pl(prox.w)) {
      const certo = { existe: 'existem', falta: 'faltam', existia: 'existiam', faltava: 'faltavam' }[v]!;
      out.push({ inicio: ps[k].i, fim: ps[k].f, achado: ps[k].w, sugestao: comCaixa(ps[k].w, certo), tipo: 'concordancia',
        motivo: 'O verbo concorda com o que vem depois (existem trincas, faltam duas chaves).' });
    }
  }
}

// ---------- expressões (regex sobre o texto) ----------

interface RegraTexto { re: RegExp; troca: (m: RegExpExecArray) => string | null; tipo: TipoProblema; motivo: string }
const L = '\\p{L}';
const ini = `(?<![${L}\\p{N}])`, fim = `(?![${L}\\p{N}])`;
const R = (s: string) => new RegExp(s, 'giu');
const REGRAS: RegraTexto[] = [
  { re: R(`${ini}mal(\\s+)(estado|funcionamento|cheiro|uso|contato|acabamento|aspecto|odor|posicionamento)${fim}`), tipo: 'uso',
    troca: (m) => `${comCaixa(m[0], 'mau')}${m[1]}${m[2]}`, motivo: 'Mau é o contrário de bom (mau estado, mau uso); mal é o contrário de bem.' },
  { re: R(`${ini}mau(\\s+)(${L}+(?:ad|id)[oa]s?|feit[oa]s?|post[oa]s?)${fim}`), tipo: 'uso',
    troca: (m) => (NOMES_ADO.has(m[2].toLowerCase().replace(/s$/, '')) ? null : `${comCaixa(m[0], 'mal')}${m[1]}${m[2]}`), motivo: 'Antes de particípio é mal, o contrário de bem (mal fixado, mal instalado).' },
  { re: R(`${ini}acento(s?)(\\s+)(sanit[áa]ri[oa]s?|do vaso|da bacia|de vaso|soft)${fim}`), tipo: 'uso',
    troca: (m) => `${comCaixa(m[0], 'assento')}${m[1]}${m[2]}${m[3]}`, motivo: 'Assento é onde se senta; acento é o sinal gráfico.' },
  { re: R(`${ini}concert(o|os|ar|ado|ada|ados|adas|ar)${fim}`), tipo: 'uso',
    troca: (m) => comCaixa(m[0], `consert${m[1]}`), motivo: 'Conserto é reparo; concerto é apresentação musical.' },
  { re: R(`${ini}à(\\s+)partir${fim}`), tipo: 'uso', troca: (m) => `${comCaixa(m[0], 'a')}${m[1]}partir`, motivo: 'Não há crase antes de verbo (a partir de).' },
  { re: R(`${ini}afim(\\s+)de${fim}`), tipo: 'uso', troca: (m) => `${comCaixa(m[0], 'a fim')}${m[1]}de`, motivo: '"A fim de" (finalidade) é separado.' },
  { re: R(`${ini}encima(\\s+)d([aoe]s?)${fim}`), tipo: 'uso', troca: (m) => `${comCaixa(m[0], 'em cima')}${m[1]}d${m[2]}`, motivo: '"Em cima de" é separado (encima é do verbo encimar).' },
  { re: R(`${ini}em(\\s+)baixo(\\s+)d([aoe]s?)${fim}`), tipo: 'uso', troca: (m) => `${comCaixa(m[0], 'embaixo')}${m[2]}d${m[3]}`, motivo: '"Embaixo de" é junto.' },
  { re: R(`(?<!(?:^|[^\\p{L}])cima\\s)${ini}a(\\s+)baixo${fim}`), tipo: 'uso', troca: (m) => comCaixa(m[0], 'abaixo'), motivo: '"Abaixo" é junto (de cima a baixo é a exceção).' },
  { re: R(`(?<!(?:^|[^\\p{L}])(?:de|para|pra)\\s)${ini}a(\\s+)cima${fim}`), tipo: 'uso', troca: (m) => comCaixa(m[0], 'acima'), motivo: '"Acima" é junto.' },
  { re: R(`(?<!(?:^|[^\\p{L}])(?:para|pra|pela|com|da|na|até|desde|a)\\s)${ini}a(\\s+)(direita|esquerda)${fim}`), tipo: 'uso',
    troca: (m) => `${comCaixa(m[0], 'à')}${m[1]}${m[2]}`, motivo: 'Locução feminina leva crase: à direita, à esquerda.' },
  // Acordo Ortográfico de 2009
  { re: R(`${ini}(p)ára${fim}`), tipo: 'acordo', troca: (m) => `${m[1]}ara`, motivo: 'Pelo Acordo de 2009, "para" (do verbo parar) perdeu o acento.' },
  { re: R(`${ini}(p)(ê)lo(s?)${fim}`), tipo: 'acordo', troca: (m) => `${m[1]}elo${m[3]}`, motivo: 'Pelo Acordo de 2009, "pelo" perdeu o acento.' },
  { re: R(`${ini}(v|enj|abenç|perd)ôo(s?)${fim}`), tipo: 'acordo', troca: (m) => `${m[1]}oo${m[2]}`, motivo: 'Pelo Acordo de 2009, "oo" não tem acento (voo, enjoo).' },
  { re: R(`${ini}(l|cr|d|v)êem${fim}`), tipo: 'acordo', troca: (m) => `${m[1]}eem`, motivo: 'Pelo Acordo de 2009, "eem" não tem acento (leem, deem, veem).' },
  { re: R(`${ini}(${L}*)ü(${L}*)${fim}`), tipo: 'acordo', troca: (m) => (/^\p{Lu}/u.test(m[0]) && !/^\p{Lu}+$/u.test(m[0]) ? null : `${m[1]}u${m[2]}`), motivo: 'O trema foi abolido pelo Acordo de 2009 (frequente, linguiça).' },
  { re: R(`${ini}(id|assembl|estr|jib|her|epop|plat|colm|onomatop)éi(a|as|co|ca|cos|cas)${fim}`), tipo: 'acordo',
    troca: (m) => `${m[1]}ei${m[2]}`, motivo: 'Ditongo aberto "ei" em paroxítona perdeu o acento (ideia, assembleia).' },
  { re: R(`${ini}(jib|her|paran)ói(a|as|co|ca|cos|cas)${fim}`), tipo: 'acordo', troca: (m) => `${m[1]}oi${m[2]}`, motivo: 'Ditongo aberto "oi" em paroxítona perdeu o acento (heroico, jiboia).' },
];

function regrasDeTexto(t: string, out: Problema[]) {
  for (const r of REGRAS) {
    r.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = r.re.exec(t))) {
      const s = r.troca(m);
      if (s != null && s !== m[0]) out.push({ inicio: m.index, fim: m.index + m[0].length, achado: m[0], sugestao: s, tipo: r.tipo, motivo: r.motivo });
      if (!m[0]) r.re.lastIndex++;
    }
  }
}

// ---------- palavra repetida, espaços e pontuação ----------

function pontuacao(t: string, ps: Palavra[], out: Problema[]) {
  for (let k = 0; k + 1 < ps.length; k++) {
    const a = ps[k], b = ps[k + 1];
    if (a.w.toLowerCase() === b.w.toLowerCase() && !/^\d+$/.test(a.w) && juntas(t, a, b)) {
      out.push({ inicio: a.i, fim: b.f, achado: t.slice(a.i, b.f), sugestao: a.w, tipo: 'pontuacao', motivo: 'Palavra repetida.' });
    }
  }
  const rx = (re: RegExp, sug: (m: RegExpExecArray) => string, motivo: string) => {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(t))) out.push({ inicio: m.index, fim: m.index + m[0].length, achado: m[0], sugestao: sug(m), tipo: 'pontuacao', motivo });
  };
  rx(/(?<=\S) {2,}(?=\S)/g, () => ' ', 'Espaço dobrado.');
  rx(/(?<=[\p{L}\p{N})]) +([,.;:!?])(?!\d)/gu, (m) => m[1], 'Sem espaço antes da pontuação.');
  rx(/(?<=\p{L})([,;])(?=\p{L})/gu, (m) => `${m[1]} `, 'Espaço depois da vírgula.');
  rx(/(?<=\p{Ll}{2})\.(?=\p{Lu}\p{Ll})/gu, () => '. ', 'Espaço depois do ponto.');
  const ini0 = t.search(/\S/);
  if (ini0 >= 0 && /\p{Ll}/u.test(t[ini0])) {
    out.push({ inicio: ini0, fim: ini0 + 1, achado: t[ini0], sugestao: t[ini0].toUpperCase(), tipo: 'pontuacao', motivo: 'O texto começa com letra maiúscula.' });
  }
  const fimT = t.trimEnd();
  const ult = fimT.match(/[\p{L}\p{N}]+\)?$/u);
  if (ult) {
    const u = fimT.length - ult[0].length;
    out.push({ inicio: u, fim: fimT.length, achado: ult[0], sugestao: `${ult[0]}.`, tipo: 'pontuacao', motivo: 'O texto termina com ponto final.' });
  }
}

/** Problemas de português de um texto (sem a ortografia do dicionário). Sem sobreposição: fica o primeiro achado. */
export function revisarRegras(texto: string): Problema[] {
  if (!texto?.trim()) return [];
  const t = texto;
  const ps = palavras(t);
  const out: Problema[] = [];
  regrasDeTexto(t, out);
  concordanciaNominal(t, ps, out);
  coordenacao(t, ps, out);
  substantivoAdjetivo(t, ps, out);
  concordanciaVerbal(t, ps, out);
  pontuacao(t, ps, out);
  return semSobreposicao(out);
}

export function semSobreposicao(ps: Problema[]): Problema[] {
  const ord = [...ps].sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const out: Problema[] = [];
  let ate = -1;
  for (const p of ord) {
    if (p.inicio < ate) continue;
    out.push(p);
    ate = p.fim;
  }
  return out;
}

// ---------- ortografia: o que mandar ao dicionário ----------

/**
 * Palavras que vão ao dicionário: sem número, sem sigla (PVC, LED), sem nome próprio/marca no meio da frase
 * (palavra com maiúscula que não começa frase), com 2+ letras.
 */
export function palavrasParaConferir(texto: string): { w: string; i: number; f: number }[] {
  const out: { w: string; i: number; f: number }[] = [];
  for (const m of texto.matchAll(/\p{L}+(?:[-'’]\p{L}+)*/gu)) {
    const w = m[0], i = m.index!, f = i + w.length;
    if (w.length < 2) continue;
    if (/\p{N}/u.test(texto[i - 1] ?? '') || /\p{N}/u.test(texto[f] ?? '')) continue;
    if (w === w.toUpperCase() && /\p{Lu}/u.test(w)) continue; // sigla
    if (/^\p{Lu}/u.test(w)) {
      const antes = texto.slice(0, i).trimEnd();
      if (antes && !/[.!?]$/.test(antes)) continue; // nome próprio ou marca
    }
    if (/\p{Lu}/u.test(w.slice(1))) continue; // MiXto (marca)
    out.push({ w, i, f });
  }
  return out;
}

/** Sugestão na mesma caixa da palavra. */
export const caixaDaPalavra = comCaixa;
export { tirar as semAcentos };
