// Laudo web e PDF: tudo passa pela função Python painel/api/laudo_pdf.py (Vercel).
// - painel (logado): {vistoria_id} com o JWT da sessão do Supabase;
// - página externa /l/:token: {token} (sem login).
// Modo demonstração (ou token "demo-…"): JSON fictício gerado por tools/exemplo_snapshot.py (laudoDemo.json);
// token "demo-marca…": o mesmo laudo com a personalização fictícia (dados/personalizacao.ts personalizacaoDemo).
import { DEMO } from '../config';
import type { LaudoWebDados, PdfLaudo, RespostaLaudoWeb } from './laudoWebTipos';

/** URL da função. Padrão: /api/laudo_pdf no mesmo domínio do painel; VITE_LAUDO_PDF_URL se ficar em outro. */
export const URL_LAUDO_PDF = (import.meta.env.VITE_LAUDO_PDF_URL as string | undefined) || '/api/laudo_pdf';

export type Alvo = { vistoriaId: string; token?: undefined } | { token: string; vistoriaId?: undefined };

export class ErroLaudo extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const ehDemo = (alvo: Alvo) => DEMO || (alvo.token ?? '').startsWith('demo-');

async function chamar<T>(alvo: Alvo, acao: 'web' | 'pdf' | 'contestacao' | 'contestacao_baixar', extra: Record<string, unknown> = {}): Promise<T> {
  const cab: Record<string, string> = { 'Content-Type': 'application/json' };
  const corpo: Record<string, unknown> = { acao, ...extra };
  if (alvo.token) corpo.token = alvo.token;
  else {
    corpo.vistoria_id = alvo.vistoriaId ?? '';
    const { sb } = await import('../dados/supabase');
    const { data } = await sb().auth.getSession();
    const jwt = data.session?.access_token;
    if (!jwt) throw new ErroLaudo('Sessão expirada. Entre de novo.', 401);
    cab.Authorization = `Bearer ${jwt}`;
  }
  let r: Response;
  try {
    r = await fetch(URL_LAUDO_PDF, { method: 'POST', headers: cab, body: JSON.stringify(corpo) });
  } catch {
    throw new ErroLaudo('Sem conexão com o gerador do laudo. Confira a internet e tente de novo.', 0);
  }
  let j: unknown = null;
  try {
    j = await r.json();
  } catch {
    /* sem corpo (ex.: função não publicada) */
  }
  if (!r.ok || !j) {
    const msg = (j as { erro?: string } | null)?.erro;
    throw new ErroLaudo(msg || (r.status === 404 ? 'Gerador do laudo indisponível.' : `Não foi possível abrir o laudo (erro ${r.status}).`), r.status);
  }
  return j as T;
}

let demoCache: Promise<Record<string, LaudoWebDados>> | null = null;
async function laudosDemo() {
  demoCache ??= (async () => {
    const [{ default: bruto }, { fotoFicticia }] = await Promise.all([import('./laudoDemo.json?raw'), import('../dados/demo')]);
    const todos = JSON.parse(bruto) as Record<string, LaudoWebDados>;
    // fotos fictícias no lugar das URLs assinadas
    const preencher = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(preencher);
      else if (x && typeof x === 'object') {
        const o = x as Record<string, unknown>;
        if (typeof o.caminho === 'string' && o.caminho) o.url = o.mini = fotoFicticia(o.caminho);
        Object.values(o).forEach(preencher);
      }
    };
    preencher(todos);
    return todos;
  })();
  return demoCache;
}

/** Demonstração: laudo fictício do mesmo tipo, com endereço e código da vistoria de exemplo aberta. */
async function webDemo(tipo = 'entrada', extra?: { endereco?: string; codigo?: string | null }): Promise<RespostaLaudoWeb> {
  const todos = await laudosDemo();
  const base = structuredClone(todos[tipo] ?? todos.entrada);
  if (extra?.endereco) base.cabecalho.imovel = extra.endereco;
  if (extra?.codigo) base.codigo = base.cabecalho.codigo = extra.codigo;
  return { laudo: base, pdf: null };
}

export async function carregarLaudoWeb(alvo: Alvo, demo?: { tipo?: string; endereco?: string; codigo?: string | null }): Promise<RespostaLaudoWeb> {
  if (ehDemo(alvo)) {
    const r = await webDemo(demo?.tipo ?? (alvo.token?.includes('saida') ? 'saida' : 'entrada'), demo);
    if (alvo.token?.includes('marca')) {
      // /l/demo-marca (ou demo-marca-saida): o mesmo laudo com a personalização fictícia (white-label)
      const { aplicarPersonalizacao, personalizacaoDemo } = await import('../dados/personalizacao');
      r.laudo = aplicarPersonalizacao(r.laudo, personalizacaoDemo());
    }
    return r;
  }
  return chamar<RespostaLaudoWeb>(alvo, 'web');
}

/** Gera (ou reaproveita) o PDF final e devolve a URL assinada (baixa como "Laudo REVIST-….pdf").
 *  `forcar` pede um PDF novo mesmo que o último seja do mesmo laudo (ex.: fotos faltaram na geração anterior). */
/** Versões do PDF: completo (oficial, com fotos), sem fotos (todos os tipos) e só reparos com/sem fotos (saída e
 *  revistoria: só a situação atual e o REPARO NECESSÁRIO, sem o texto e as fotos da vistoria anterior). */
export type VariantePdf = 'completo' | 'sem_fotos' | 'reparo' | 'reparo_sem_fotos' | 'comparativo' | 'parecer' | 'parecer_sem_fotos' | 'pendencias' | 'versao_locador' | 'versao_locatario';

export async function pdfDoLaudo(alvo: Alvo, forcar = false, variante: VariantePdf = 'completo', assinaturas = true, reparos?: boolean): Promise<PdfLaudo> {
  if (ehDemo(alvo)) throw new ErroLaudo('No modo demonstração o PDF não é gerado. Use “Imprimir” para ver a versão em papel.', 0);
  const extra: Record<string, unknown> = forcar ? { forcar: true } : {};
  if (variante !== 'completo') extra.variante = variante;
  if (!assinaturas) extra.assinaturas = false;   
  if (reparos !== undefined) extra.reparos = reparos;   // true: com a SUGESTÃO DE REPAROS; false: sem (gerado na hora, não registrado)   // sem a folha ASSINATURAS (gerado na hora, não registrado)
  const r = await chamar<PdfLaudo>(alvo, 'pdf', extra);
  // Sem URL o download navegaria para "null": melhor dizer o que houve.
  if (!r || typeof r.url !== 'string' || !/^(https?:|\/)/.test(r.url)) throw new ErroLaudo('O PDF não veio com o link para baixar. Tente de novo em instantes.', 0);
  return r;
}

/** Laudo de Contestação (tools/contestacao_pdf.py). `url_ver` abre no navegador; `url` baixa com o nome do arquivo. */
export interface PdfContestacao { url: string; url_ver: string; id?: string; versao?: number; itens?: number; paginas?: number; pendentes?: number }

/** Gera a PRÉVIA do laudo de contestação (só a equipe Renova). Ainda não vale: falta "Confirmar e salvar". */
export async function gerarLaudoContestacao(vistoriaId: string): Promise<PdfContestacao> {
  if (DEMO) throw new ErroLaudo('No modo demonstração o laudo de contestação não é gerado.', 0);
  const r = await chamar<PdfContestacao>({ vistoriaId }, 'contestacao');
  if (!r?.url_ver || !r.id) throw new ErroLaudo('O laudo de contestação não veio com o link. Tente de novo em instantes.', 0);
  return r;
}

/** Link do laudo de contestação: a versão pedida (prévia) ou, sem `id`, o último confirmado. */
export async function abrirLaudoContestacao(vistoriaId: string, id?: string): Promise<PdfContestacao> {
  if (DEMO) throw new ErroLaudo('No modo demonstração o laudo de contestação não é gerado.', 0);
  const r = await chamar<PdfContestacao>({ vistoriaId }, 'contestacao_baixar', id ? { id } : {});
  if (!r?.url_ver) throw new ErroLaudo('Não foi possível abrir o laudo de contestação. Tente de novo.', 0);
  return r;
}

/** Abre o download sem sair da página (a URL assinada já pede "download" com o nome do arquivo). */
export function baixar(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// Assinaturas automáticas da Renova e do(s) vistoriador(es) no laudo (assinaturas_renova.sql) — só a equipe Renova.
export type AssinaturasAuto = { renova: boolean; vistoriador: boolean };
const ASS_PADRAO: AssinaturasAuto = { renova: false, vistoriador: false };   // fora do automático (30/11/2026)

export async function assinaturasDoLaudo(vistoriaId: string): Promise<AssinaturasAuto | null> {
  if (DEMO) return ASS_PADRAO;
  const { sb } = await import('../dados/supabase');
  const { data, error } = await sb().rpc('rv_assinaturas_do_laudo', { p_vistoria: vistoriaId });
  if (error || !data) return null;   // não é gestor, ou a função ainda não existe: as opções não aparecem
  return { renova: data.renova === true, vistoriador: data.vistoriador === true };
}

export async function alterarAssinaturasDoLaudo(vistoriaId: string, novo: AssinaturasAuto): Promise<AssinaturasAuto> {
  if (DEMO) return novo;
  const { sb } = await import('../dados/supabase');
  const { data, error } = await sb().rpc('rv_alterar_assinaturas', { p_vistoria: vistoriaId, p_renova: novo.renova, p_vistoriador: novo.vistoriador });
  if (error) throw new Error(error.message);
  return { renova: data?.renova === true, vistoriador: data?.vistoriador === true };
}
