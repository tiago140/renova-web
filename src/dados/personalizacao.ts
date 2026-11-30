// Personalização do laudo (white-label) por imobiliária — regras em docs/WHITE_LABEL.md.
// Mesmos padrões e validações de tools/personalizacao_laudo.py (PDF) e de rv_salvar_personalizacao
// (backend/supabase/sql/painel_rv.sql, seção 14); tools/test_personalizacao_laudo.py confere que os textos batem.
//
// - carregarPersonalizacao(imobId): rpc rv_personalizacao (já mesclada com o padrão) + URL assinada do logo;
// - salvarPersonalizacao(imobId, dados): rpc rv_salvar_personalizacao (só gestor; nova versão);
// - enviarLogo(imobId, arquivo): reduz no navegador (≤ 600 px, PNG; SVG vira PNG) e envia ao bucket `marcas`;
// - aplicarPersonalizacao(laudoWeb, p): prévia ao vivo (mesmo resultado do servidor) para a tela e a demonstração.
import { DEMO } from '../config';
import type { LaudoWebDados } from '../externo/laudoWebTipos';

export type TipoLaudo = 'entrada' | 'saida' | 'constatacao' | 'revistoria';
export const TIPOS: TipoLaudo[] = ['entrada', 'saida', 'constatacao', 'revistoria'];
export const ROTULO_TIPO: Record<TipoLaudo, string> = { entrada: 'Entrada', saida: 'Saída', constatacao: 'Constatação', revistoria: 'Revistoria' };
const TIPO_MINUSCULO: Record<TipoLaudo, string> = { entrada: 'entrada', saida: 'saída', constatacao: 'constatação', revistoria: 'revistoria' };

/** Cores FIXAS por tipo (não personalizáveis). */
export const CORES_TIPO: Record<TipoLaudo, string> = { entrada: '#137A45', saida: '#B42318', constatacao: '#255EC9', revistoria: '#F26B1D' };
export const COR_PRIMARIA_PADRAO = '#212226';
export const COR_DESTAQUE_PADRAO = '#255EC9';
export const CONTRASTE_MINIMO = 4.5;
export const LIMITES = { nome_exibicao: 60, texto: 2000, rodape: 140, logo_bytes: 1024 * 1024, logo_lado_max: 600, logo_lado_min: 120 };
export const PLACEHOLDERS: { chave: string; rotulo: string }[] = [
  { chave: 'imobiliaria', rotulo: 'Nome da imobiliária' },
  { chave: 'prazo_contestacao', rotulo: 'Prazo de contestação' },
  { chave: 'tipo', rotulo: 'Tipo da vistoria' },
  { chave: 'endereco', rotulo: 'Endereço do imóvel' },
  { chave: 'codigo', rotulo: 'Código do laudo' },
];

// ---------------------------------------------------------------- textos-padrão (= tools/personalizacao_laudo.py)

const INICIAL_ENTRADA =
  'O locatário é responsável por testar todas as tomadas do imóvel antes de ligar qualquer aparelho elétrico, eximindo o locador e a administradora de qualquer responsabilidade por danos causados pelo uso indevido da eletricidade. Também cabe ao locatário trocar os segredos das fechaduras principais, para maior segurança, eximindo o locador e a administradora de qualquer responsabilidade.';
export const INICIAIS_PADRAO: Record<TipoLaudo, string> = {
  entrada: INICIAL_ENTRADA,
  constatacao:
    'A vistoria de constatação verifica e documenta as condições atuais do imóvel durante a locação, registrando manutenções, benfeitorias, reformas, renovação de contrato e quaisquer alterações realizadas. Este laudo serve de referência para conferências futuras e eventuais negociações entre as partes.',
  saida:
    'Este laudo registra as condições do imóvel na devolução, comparadas item a item com a vistoria de entrada. Constam apenas os itens com alteração e as faxinas necessárias; os demais foram devolvidos conforme a entrada. Os reparos devem usar materiais de boa qualidade, mantendo as cores e os acabamentos do início da locação. Devem ser devolvidas as mesmas chaves recebidas na entrada, inclusive as cópias. A rescisão do contrato e a entrega das chaves só ocorrem após a conclusão dos reparos descritos neste laudo, se houver.',
  revistoria:
    'Esta revistoria confere, item a item, os reparos pedidos na vistoria de saída. Cada item recebe **APROVADO** (reparo concluído conforme o pedido, com materiais de boa qualidade e as mesmas cores e acabamentos do início da locação) ou **REPROVADO** (reparo não feito ou fora do padrão, com o que ainda falta). Os apontamentos da saída só são liberados quando todos os itens estiverem aprovados.',
};
export const FINAIS_PADRAO: Record<TipoLaudo, string> = { entrada: '', saida: '', constatacao: '', revistoria: '' };

const LEGAL_PRAZO_ENTRADA =
  'O locatário terá **{prazo_contestacao} corridos**, a contar da posse do imóvel, para contestar este laudo; somente será aceita a contestação feita pelo link disponibilizado neste documento. Não havendo manifestação do locatário nesse prazo, fica caracterizada sua concordância com os itens descritos neste relatório, sem possibilidade de contestação na rescisão do contrato.';
const LEI =
  'Este laudo foi elaborado nos termos da Lei nº 8.245/91 (Lei do Inquilinato), art. 22, inciso V, e art. 23, inciso III. Tem caráter estético e de acabamento: registra o estado aparente do imóvel no momento da vistoria, sem avaliar estrutura, fundações, instalações embutidas ou vícios ocultos.';
const FINAIS_SAIDA =
  'Em caso de desacordo com os itens apontados, locador e locatário terão **{prazo_contestacao} {prazo_obs}**, para se manifestar, somente pelo link de contestação deste documento. O laudo demonstra o estado e o funcionamento geral do imóvel no momento da vistoria, nos termos da Lei nº 8.245/91 (Lei do Inquilinato), art. 22, inciso V, e art. 23, inciso III; tem caráter estético e de acabamento, sem avaliar estrutura, fundações, instalações embutidas ou vícios ocultos.';
const LIBERACAO =
  'Os apontamentos só serão liberados após revistoria feita por um vistoriador da Renova, que confirma os reparos em relação à vistoria de entrada; a Renova não se responsabiliza por liberação feita sem essa análise.';
/** Parágrafos LEGAIS fixos: sempre acrescentados depois do texto editável; não podem ser editados nem removidos. */
export const LEGAL_INICIAIS: Record<TipoLaudo, string> = { entrada: LEGAL_PRAZO_ENTRADA, constatacao: '', saida: '', revistoria: '' };
export const LEGAL_FINAIS: Record<TipoLaudo, string> = { entrada: LEI, constatacao: LEI, saida: `${FINAIS_SAIDA}\n\n${LIBERACAO}`, revistoria: FINAIS_SAIDA };

// ---------------------------------------------------------------- tipos

export interface Personalizacao {
  imob_id: string;
  nome_cadastro: string;
  versao: number; // 0 = nunca personalizada (padrão Renova)
  personalizada: boolean;
  nome_exibicao: string; // já com o nome do cadastro como reserva
  nome_exibicao_proprio: string | null;
  logo_path: string | null;
  logo_url?: string | null; // URL assinada (ou data: na demonstração)
  cor_primaria: string;
  cor_destaque: string;
  consideracoes_iniciais: Record<TipoLaudo, string>;
  consideracoes_finais: Record<TipoLaudo, string>;
  mostrar_sugestao_reparos: boolean;
  /** Assinaturas do vistoriador e da Renova no laudo: fora do automático (30/11/2026); a imobiliária marca se quiser. */
  assinatura_vistoriador?: boolean;
  assinatura_renova?: boolean;
  /** Onde a seção Medidores sai no laudo (PDF e web): antes dos ambientes ou no fim (padrão). */
  medidores_posicao: PosicaoMedidores;
  rodape: string;
  atualizado_em: string | null;
  atualizado_por: string | null;
}

/** O que a tela grava (substitui a personalização inteira; null/'' = padrão). */
export type PosicaoMedidores = 'inicio' | 'fim';

export interface DadosPersonalizacao {
  nome_exibicao: string | null;
  logo_path: string | null;
  cor_primaria: string | null;
  cor_destaque: string | null;
  consideracoes_iniciais: Partial<Record<TipoLaudo, string | null>>;
  consideracoes_finais: Partial<Record<TipoLaudo, string | null>>;
  mostrar_sugestao_reparos: boolean;
  assinatura_vistoriador?: boolean;
  assinatura_renova?: boolean;
  medidores_posicao: PosicaoMedidores;
  rodape: string | null;
}

export function padraoPersonalizacao(imobId: string, nome = ''): Personalizacao {
  return {
    imob_id: imobId, nome_cadastro: nome, versao: 0, personalizada: false, nome_exibicao: nome, nome_exibicao_proprio: null,
    logo_path: null, logo_url: null, cor_primaria: COR_PRIMARIA_PADRAO, cor_destaque: COR_DESTAQUE_PADRAO,
    consideracoes_iniciais: { ...INICIAIS_PADRAO }, consideracoes_finais: { ...FINAIS_PADRAO },
    mostrar_sugestao_reparos: false, assinatura_vistoriador: false, assinatura_renova: false, medidores_posicao: 'fim', rodape: '', atualizado_em: null, atualizado_por: null,
  };
}

// ---------------------------------------------------------------- cores e contraste (WCAG 2.x)

export const corValida = (c: unknown): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c.trim());
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.trim().slice(i, i + 2), 16));

export function luminancia(cor: string) {
  const [r, g, b] = rgb(cor).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b = '#FFFFFF') {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Escurece mantendo o matiz até ter contraste AA com o branco (cor já legível volta igual). */
export function ajustarCor(cor: string, minimo = CONTRASTE_MINIMO): string {
  if (!corValida(cor)) return COR_DESTAQUE_PADRAO;
  const c = cor.trim().toUpperCase();
  if (contraste(c) >= minimo) return c;
  const [r, g, b] = rgb(c);
  for (let passo = 1; passo <= 100; passo++) {
    const f = 1 - passo / 100;
    const nova = '#' + [r, g, b].map((v) => Math.round(v * f).toString(16).padStart(2, '0')).join('').toUpperCase();
    if (contraste(nova) >= minimo) return nova;
  }
  return '#000000';
}

export const formatarContraste = (v: number) => `${v.toFixed(1).replace('.', ',')}:1`;

// ---------------------------------------------------------------- validação (= rv_salvar_personalizacao)

const PH = /\{([^{}]*)\}/g;
export const placeholdersInvalidos = (t: string) => [...new Set([...(t ?? '').matchAll(PH)].map((m) => m[1]).filter((k) => !PLACEHOLDERS.some((p) => p.chave === k)))].sort();

export function validar(d: DadosPersonalizacao): string[] {
  const erros: string[] = [];
  if ((d.nome_exibicao ?? '').trim().length > LIMITES.nome_exibicao) erros.push(`Nome de exibição: no máximo ${LIMITES.nome_exibicao} caracteres.`);
  for (const [campo, rot] of [['cor_primaria', 'Cor principal'], ['cor_destaque', 'Cor de destaque']] as const) {
    const cor = d[campo];
    if (!cor) continue;
    if (!corValida(cor)) erros.push(`${rot}: use o formato #RRGGBB.`);
    else if (contraste(cor) < CONTRASTE_MINIMO) erros.push(`${rot}: contraste ${formatarContraste(contraste(cor))} com o branco é baixo (mínimo 4,5:1). Sugestão: ${ajustarCor(cor)}.`);
  }
  for (const [campo, rot] of [['consideracoes_iniciais', 'Considerações iniciais'], ['consideracoes_finais', 'Considerações finais']] as const) {
    for (const [tipo, texto] of Object.entries(d[campo] ?? {})) {
      if (texto == null) continue;
      const t = TIPO_MINUSCULO[tipo as TipoLaudo] ?? tipo;
      if (texto.length > LIMITES.texto) erros.push(`${rot} (${t}): no máximo ${LIMITES.texto} caracteres.`);
      const ruins = placeholdersInvalidos(texto);
      if (ruins.length) erros.push(`${rot} (${t}): marcador desconhecido ${ruins.map((x) => `{${x}}`).join(', ')}.`);
    }
  }
  if ((d.rodape ?? '').trim().length > LIMITES.rodape) erros.push(`Rodapé: no máximo ${LIMITES.rodape} caracteres.`);
  return erros;
}

/** Personalização (tela) -> o que vai ao banco: textos iguais ao padrão vão como null (seguem o padrão Renova). */
export function paraGravar(p: Personalizacao): DadosPersonalizacao {
  const textos = (atual: Record<TipoLaudo, string>, padrao: Record<TipoLaudo, string>) =>
    Object.fromEntries(TIPOS.map((t) => [t, atual[t] === padrao[t] ? null : atual[t]])) as Record<TipoLaudo, string | null>;
  const cor = (c: string, padrao: string) => (c.toUpperCase() === padrao ? null : c.toUpperCase());
  return {
    nome_exibicao: p.nome_exibicao.trim() && p.nome_exibicao.trim() !== p.nome_cadastro ? p.nome_exibicao.trim() : null,
    logo_path: p.logo_path,
    cor_primaria: cor(p.cor_primaria, COR_PRIMARIA_PADRAO),
    cor_destaque: cor(p.cor_destaque, COR_DESTAQUE_PADRAO),
    consideracoes_iniciais: textos(p.consideracoes_iniciais, INICIAIS_PADRAO),
    consideracoes_finais: textos(p.consideracoes_finais, FINAIS_PADRAO),
    mostrar_sugestao_reparos: p.mostrar_sugestao_reparos,
    assinatura_vistoriador: p.assinatura_vistoriador === true,
    assinatura_renova: p.assinatura_renova === true,
    medidores_posicao: p.medidores_posicao === 'inicio' ? 'inicio' : 'fim',
    rodape: p.rodape.trim() || null,
  };
}

// ---------------------------------------------------------------- textos (= renderizar do Python)

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Texto simples -> parágrafos HTML: escapa, **negrito**, {marcadores}, linha em branco = parágrafo. */
export function renderizar(texto: string, ctx: Record<string, string>): string[] {
  if (!texto || !texto.trim()) return [];
  return texto.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/).map((bloco) => {
    let h = escapar(bloco.trim());
    h = h.replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>');
    h = h.replace(PH, (m, k: string) => (k in ctx ? escapar(String(ctx[k])) : m));
    return h.replace(/\n/g, '<br/>');
  });
}

const EXTENSO = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte'];
export const prazoExtenso = (dias?: number | null) => (!dias ? '—' : `${dias} (${EXTENSO[dias] ?? dias}) ${dias === 1 ? 'dia' : 'dias'}`);

export function tipoDoLaudo(t: string): TipoLaudo {
  const s = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return TIPOS.find((k) => s.startsWith(k.slice(0, 4))) ?? 'entrada';
}

/** Aplica a personalização a um laudo web (prévia na tela e demonstração): mesmo resultado de para_web no servidor. */
export function aplicarPersonalizacao(laudo: LaudoWebDados, p: Personalizacao): LaudoWebDados {
  const l: LaudoWebDados = structuredClone(laudo);
  const tipo = tipoDoLaudo(l.tipo);
  const base = l.contexto ?? { prazo_contestacao: '', tipo: TIPO_MINUSCULO[tipo], endereco: l.cabecalho.imovel, codigo: l.codigo, prazo_obs: '' };
  const ctx: Record<string, string> = { ...base, imobiliaria: p.nome_exibicao || 'a administradora' };
  const juntar = (...xs: string[][]) => xs.flat().join('<br/><br/>');
  l.consideracoes_iniciais_html = juntar(renderizar(p.consideracoes_iniciais[tipo] ?? INICIAIS_PADRAO[tipo], ctx), renderizar(LEGAL_INICIAIS[tipo], ctx));
  l.consideracoes_finais_html = juntar(renderizar(p.consideracoes_finais[tipo] ?? '', ctx));
  l.texto_legal_html = juntar(renderizar(LEGAL_FINAIS[tipo], ctx));
  l.texto_legal = undefined;
  l.marca = {
    versao: p.versao, personalizada: p.personalizada, nome_exibicao: p.nome_exibicao, cor_primaria: ajustarCor(p.cor_primaria),
    cor_destaque: ajustarCor(p.cor_destaque), rodape: p.rodape, mostrar_sugestao_reparos: p.mostrar_sugestao_reparos,
    logo_path: p.logo_path, logo_url: p.logo_url ?? null,
  };
  l.mostrar_reparos = p.mostrar_sugestao_reparos;
  l.medidores_posicao = p.medidores_posicao;
  if (!p.mostrar_sugestao_reparos) {
    l.reparos = [];
    l.reparos_resumo = '';
  }
  if (p.nome_exibicao) l.cabecalho.imobiliaria = p.nome_exibicao;
  return l;
}

// ---------------------------------------------------------------- logo (redução no navegador)

/** Lê PNG/JPG/SVG (≤ 1 MB), reduz para no máximo 600 px e devolve PNG (transparência mantida). */
export async function prepararLogo(arquivo: File): Promise<{ blob: Blob; largura: number; altura: number }> {
  if (!/^image\/(png|jpeg|svg\+xml)$/.test(arquivo.type)) throw new Error('Use um logo em PNG, JPG ou SVG.');
  if (arquivo.size > LIMITES.logo_bytes) throw new Error('O logo pode ter no máximo 1 MB.');
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falha(new Error('Não foi possível ler a imagem do logo.'));
      i.src = url;
    });
    let w = img.naturalWidth || 600;
    let h = img.naturalHeight || 240;
    const svg = arquivo.type === 'image/svg+xml';
    if (!svg && Math.min(w, h) < LIMITES.logo_lado_min && Math.max(w, h) < 2 * LIMITES.logo_lado_min) {
      throw new Error(`Logo muito pequeno (${w}×${h} px). Envie com pelo menos ${LIMITES.logo_lado_min} px no menor lado para sair nítido no PDF.`);
    }
    const esc = Math.min(1, LIMITES.logo_lado_max / Math.max(w, h)) || 1;
    // SVG sem tamanho próprio: desenha no lado máximo
    const k = svg ? LIMITES.logo_lado_max / Math.max(w, h) : esc;
    w = Math.max(1, Math.round(w * k));
    h = Math.max(1, Math.round(h * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('Não foi possível converter o logo.');
    if (blob.size > LIMITES.logo_bytes) throw new Error('O logo ficou maior que 1 MB mesmo reduzido. Use uma imagem mais simples.');
    return { blob, largura: w, altura: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------- demonstração (dados fictícios, só nesta aba)

/** Logo INVENTADO para a demonstração (Horizonte Imóveis Exemplo). */
export const LOGO_DEMO =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="220" viewBox="0 0 600 220"><path d="M40 140a80 80 0 0 1 160 0z" fill="#F2A01E"/><path d="M20 150 120 70l100 80z" fill="#0B3D5C"/><path d="M55 145h130v60H55z" fill="#0B3D5C"/><path d="M105 165h30v40h-30z" fill="#fff"/><text x="238" y="122" font-family="Lato,Arial,sans-serif" font-weight="900" font-size="58" fill="#0B3D5C">HORIZONTE</text><text x="242" y="166" font-family="Lato,Arial,sans-serif" font-weight="700" font-size="28" fill="#0F6E75">imóveis · exemplo</text></svg>',
  );

/** Personalização fictícia (mesma de tools/exemplo_snapshot.py personalizacao_ficticia). */
export function personalizacaoDemo(imobId = 'imob-demo', nome = 'Imobiliária Exemplo'): Personalizacao {
  return {
    ...padraoPersonalizacao(imobId, nome),
    versao: 3, personalizada: true, nome_exibicao: 'Horizonte Imóveis Exemplo', nome_exibicao_proprio: 'Horizonte Imóveis Exemplo',
    logo_path: `${imobId}/logo-exemplo.png`, logo_url: LOGO_DEMO, cor_primaria: '#0B3D5C', cor_destaque: '#0F6E75',
    consideracoes_iniciais: {
      ...INICIAIS_PADRAO,
      entrada: 'Bem-vindo ao seu novo lar! A **{imobiliaria}** preparou este laudo de {tipo} do imóvel {endereco} (laudo {codigo}) para registrar, com fotos, o estado de cada ambiente.\n\nTeste as tomadas antes de ligar aparelhos e troque o segredo das fechaduras principais. Dúvidas: fale com a nossa equipe de locação.',
      saida: 'Laudo de {tipo} do imóvel {endereco}, comparado item a item com a vistoria de entrada. Os reparos devem manter as cores e os acabamentos do início da locação. Prazo para manifestação: **{prazo_contestacao}**.',
    },
    consideracoes_finais: {
      ...FINAIS_PADRAO,
      entrada: 'A **{imobiliaria}** agradece a confiança. Guarde este laudo junto com o seu contrato.',
      saida: 'Agende a revistoria com a {imobiliaria} assim que os reparos estiverem concluídos.',
    },
    mostrar_sugestao_reparos: false,
    medidores_posicao: 'fim',
    rodape: 'Horizonte Imóveis Exemplo · (15) 0000-0000 · contato@horizonte.exemplo',
    atualizado_em: '2026-10-20T13:00:00Z', atualizado_por: 'gestor@renova.exemplo',
  };
}

const demo = new Map<string, Personalizacao>();
const demoLogos = new Map<string, string>();

function salvarDemo(imobId: string, nome: string, dados: DadosPersonalizacao): Personalizacao {
  const atual = demo.get(imobId);
  const p = padraoPersonalizacao(imobId, nome);
  const novo: Personalizacao = {
    ...p, versao: (atual?.versao ?? 0) + 1, personalizada: true,
    nome_exibicao: dados.nome_exibicao || nome, nome_exibicao_proprio: dados.nome_exibicao,
    logo_path: dados.logo_path, logo_url: dados.logo_path ? demoLogos.get(dados.logo_path) ?? (dados.logo_path.includes('logo-exemplo') ? LOGO_DEMO : null) : null,
    cor_primaria: dados.cor_primaria || COR_PRIMARIA_PADRAO, cor_destaque: dados.cor_destaque || COR_DESTAQUE_PADRAO,
    consideracoes_iniciais: { ...INICIAIS_PADRAO, ...Object.fromEntries(Object.entries(dados.consideracoes_iniciais).filter(([, v]) => v != null)) },
    consideracoes_finais: { ...FINAIS_PADRAO, ...Object.fromEntries(Object.entries(dados.consideracoes_finais).filter(([, v]) => v != null)) },
    mostrar_sugestao_reparos: dados.mostrar_sugestao_reparos, assinatura_vistoriador: dados.assinatura_vistoriador === true, assinatura_renova: dados.assinatura_renova === true, medidores_posicao: dados.medidores_posicao, rodape: dados.rodape ?? '',
    atualizado_em: new Date().toISOString(), atualizado_por: 'demonstracao@renova.exemplo',
  };
  demo.set(imobId, novo);
  return novo;
}

// ---------------------------------------------------------------- servidor

async function cliente() {
  return (await import('./supabase')).sb();
}

function erroDe(e: { message?: string; code?: string } | null, oQue: string): never {
  const m = e?.message || '';
  if (e?.code === '42501' || /permission|row-level security/i.test(m)) throw new Error(`Sem permissão para ${oQue}.`);
  if (/function .*rv_(salvar_)?personalizacao.* does not exist|Could not find the function/i.test(m)) {
    throw new Error('A personalização do laudo ainda não foi instalada no banco (painel_rv.sql, seção 14).');
  }
  throw new Error(/[ãçéêíóú]/i.test(m) ? m : `Não foi possível ${oQue}. ${m}`.trim());
}

export async function urlLogo(caminho: string | null | undefined): Promise<string | null> {
  if (!caminho) return null;
  if (DEMO) return demoLogos.get(caminho) ?? (caminho.includes('logo-exemplo') ? LOGO_DEMO : null);
  const { data } = await (await cliente()).storage.from('marcas').createSignedUrl(caminho, 3600);
  return data?.signedUrl ?? null;
}

/** Personalização vigente (mesclada com o padrão) + URL do logo. Gestor: qualquer imobiliária; imobiliária: a sua. */
export async function carregarPersonalizacao(imobId: string, nomeCadastro = ''): Promise<Personalizacao> {
  if (DEMO) {
    // demonstração: "Lar Ideal Imóveis" já vem personalizada (white-label fictício); as outras no padrão Renova
    if (!demo.has(imobId) && imobId === 'imob-lar') demo.set(imobId, personalizacaoDemo(imobId, nomeCadastro));
    return structuredClone(demo.get(imobId) ?? padraoPersonalizacao(imobId, nomeCadastro));
  }
  const r = await (await cliente()).rpc('rv_personalizacao', { p_imob_id: imobId });
  if (r.error) erroDe(r.error, 'ler a personalização do laudo');
  const p = r.data as Personalizacao;
  return { ...padraoPersonalizacao(imobId, nomeCadastro), ...p, logo_url: await urlLogo(p.logo_path).catch(() => null) };
}

/** Grava (só gestor): o servidor valida de novo e cria a versão seguinte. */
export async function salvarPersonalizacao(imobId: string, nomeCadastro: string, dados: DadosPersonalizacao): Promise<Personalizacao> {
  const erros = validar(dados);
  if (erros.length) throw new Error(erros.join(' '));
  if (DEMO) return structuredClone(salvarDemo(imobId, nomeCadastro, dados));
  const r = await (await cliente()).rpc('rv_salvar_personalizacao', { p_imob_id: imobId, p_dados: dados });
  if (r.error) erroDe(r.error, 'salvar a personalização do laudo');
  const p = r.data as Personalizacao;
  return { ...padraoPersonalizacao(imobId, nomeCadastro), ...p, logo_url: await urlLogo(p.logo_path).catch(() => null) };
}

/** Reduz e envia o logo para `marcas/{imobId}/logo-<data>.png`. Só fica valendo depois de "Salvar". */
export async function enviarLogo(imobId: string, arquivo: File): Promise<{ caminho: string; url: string | null; largura: number; altura: number }> {
  const { blob, largura, altura } = await prepararLogo(arquivo);
  const caminho = `${imobId}/logo-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}.png`;
  if (DEMO) {
    const url = await new Promise<string>((ok) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.readAsDataURL(blob);
    });
    demoLogos.set(caminho, url);
    return { caminho, url, largura, altura };
  }
  const sb = await cliente();
  const { error } = await sb.storage.from('marcas').upload(caminho, blob, { contentType: 'image/png', upsert: true });
  if (error) erroDe({ message: error.message }, 'enviar o logo');
  return { caminho, url: await urlLogo(caminho), largura, altura };
}
