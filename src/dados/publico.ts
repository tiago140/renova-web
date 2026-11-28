// Páginas externas (/l/:token): tudo passa pela Edge Function painel-publico (sem login).
import { DEMO, SUPABASE_ANON_KEY, URL_FUNCAO_PUBLICA } from '../config';
import type { ApontamentoPublico, DadosPublicos } from './tipos';

export class ErroPublico extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const cabecalhos = (): Record<string, string> =>
  SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } : {};

async function resposta<T>(r: Response): Promise<T> {
  let corpo: unknown = null;
  try {
    corpo = await r.json();
  } catch {
    /* sem corpo */
  }
  if (!r.ok) {
    const msg = (corpo as { erro?: string } | null)?.erro;
    const padrao = r.status === 404 ? 'Link não encontrado.' : r.status === 410 ? 'Este link expirou ou foi cancelado.'
      : r.status === 403 ? 'Esta vistoria voltou para revisão. Tente de novo mais tarde.' : 'Não foi possível carregar. Tente de novo.';
    throw new ErroPublico(msg || padrao, r.status);
  }
  return corpo as T;
}

async function post<T>(corpo: Record<string, unknown>): Promise<T> {
  const r = await fetch(URL_FUNCAO_PUBLICA, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabecalhos() },
    body: JSON.stringify(corpo),
  });
  return resposta<T>(r);
}

export interface PreparoFotos {
  contestacao_id: string;
  uploads: { caminho: string; url_assinada_upload: string; token_upload?: string }[];
}

export interface Publico {
  carregar(token: string): Promise<DadosPublicos>;
  /** cpf: de quem se identificou — o servidor usa para achar a contestação desta parte (locador ou locatário). */
  prepararFotos(token: string, quantidade: number, cpf?: string): Promise<PreparoFotos>;
  enviarFoto(url: string, foto: Blob): Promise<void>;
  /** Quem vai contestar (nome completo, CPF e e-mail): obrigatório antes de começar. */
  identificar(token: string, nome: string, cpf: string, email: string, parte?: 'locador' | 'locatario'): Promise<{ parte?: string | null; cpf_mascarado: string; email_mascarado: string }>;
  contestar(token: string, nome: string, cpf: string, apontamentos: ApontamentoPublico[]): Promise<void>;
  /** Depois de enviada: a contestação com as respostas (só leitura), conferindo o CPF de quem enviou. */
  consultar(token: string, cpf: string): Promise<NonNullable<DadosPublicos['contestacao']>>;
  assinar(token: string, nome: string, documento: string): Promise<{ aceite_em: string }>;
}

const real: Publico = {
  async carregar(token) {
    const r = await fetch(`${URL_FUNCAO_PUBLICA}?token=${encodeURIComponent(token)}`, { headers: cabecalhos() });
    return resposta<DadosPublicos>(r);
  },
  prepararFotos: (token, quantidade, cpf) => post<PreparoFotos>({ acao: 'preparar_fotos', token, quantidade, cpf }),
  async enviarFoto(url, foto) {
    // PUT na url_assinada_upload (o token já vai na própria URL), Content-Type image/jpeg.
    const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: foto });
    if (!r.ok) throw new ErroPublico('Uma foto não subiu. Confira a internet e tente de novo.', r.status);
  },
  identificar: (token, nome, cpf, email, parte) => post<{ cpf_mascarado: string; email_mascarado: string; parte?: string | null }>({ acao: 'identificar', token, nome, cpf, email, parte }),
  async contestar(token, nome, cpf, apontamentos) {
    await post({ acao: 'contestar', token, nome, cpf, apontamentos });
  },
  async consultar(token, cpf) {
    const r = await post<{ contestacao: NonNullable<DadosPublicos['contestacao']> }>({ acao: 'consultar', token, cpf });
    return r.contestacao;
  },
  async assinar(token, nome, documento) {
    // → {ok, ja_assinado, assinatura:{aceite_em, nome, hash_snapshot}}
    const r = await post<{ ok: boolean; ja_assinado?: boolean; assinatura: { aceite_em: string; nome: string; hash_snapshot?: string } }>({ acao: 'assinar', token, nome, documento });
    return { aceite_em: r.assinatura.aceite_em };
  },
};

/** Em modo demo, tokens "demo-..." usam dados fictícios. */
export async function publico(token: string): Promise<Publico> {
  if (DEMO || token.startsWith('demo-')) return (await import('./demo')).publicoDemo;
  return real;
}
