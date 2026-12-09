// Implementação real (Supabase). Nomes e formatos das RPCs: painel/BACKEND.md
// (backend/supabase/sql/painel_rv.sql). Leituras de detalhe vão direto às tabelas
// (RLS: gestor lê tudo); escritas sensíveis passam pelas RPCs rv_*.
import { fotosZipPorItem, type IndiceZip } from './zipEntrada';
import type { PostgrestError } from '@supabase/supabase-js';
import type { Agendado, Dados, Escopo, NovoLink, Sessao } from './api';
import { montarLaudo, type FotoServidor } from './snapshot';
import { sb } from './supabase';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';
import type {
  AcessoImob, AchadoIa, Agendamento, AgendamentoForm, AgendamentoImob, Apontamento, Assinatura, AtribuicaoCfg, AtribuicaoInfo, Bloqueio, BloqueiosLiberacao, CandidatoVistoriador,
  ContestacaoQuadro, ContestacaoResumo, Correcao, EventoLinha, ExecucaoIa, ResultadoAtribuicao, IaPendentes, Imobiliaria, Imovel, LinkExterno, Locacao, Membro, Parte, PartesVistoria, Perfil, Pessoa, Refazer, Rescisao, ResultadoBusca, Revisao, SituacaoRevisao, Vaga, VistoriaResumo,
  EquipeRegioes, LimiteRegiao, ResultadoTroca, SituacaoDataLaudo, AlteracaoDataLaudo, AlteracaoRegistrada, VisitaFrustrada, Garantia, ChavesDoLaudo, SugestaoContestacao, MedidoresDoLaudo,
  FotoLaudo, ClassificacaoConferida,
} from './tipos';
import { dataBr, enderecoLinha, linkDaRescisao, rotuloSituacao, rotuloTipo, soDigitos } from '../util';

// ---------- auxiliares ----------

class ErroDados extends Error {}

/** A função ainda não existe no servidor (migração não aplicada): PGRST202 / 42883. */
const semFuncao = (e: PostgrestError) => e.code === 'PGRST202' || e.code === '42883';

function ok<T>(r: { data: T | null; error: PostgrestError | null }, oQue: string): T {
  if (r.error) {
    console.error(oQue, r.error);
    const m = r.error.message || '';
    // As RPCs do backend mandam mensagens em português (P0001 regra, 22023 dado inválido, P0002 não encontrado, 42501 sem acesso).
    if (r.error.code === 'P0001' || r.error.code === '22023' || r.error.code === 'P0002' || /[ãçéêíóú]/i.test(m)) throw new ErroDados(m);
    if (r.error.code === '42501' || /permission|row-level security/i.test(m)) throw new ErroDados(`Sem permissão para ${oQue}.`);
    if (r.error.code === '23505') throw new ErroDados(`Já existe um registro igual (${oQue}).`);
    if (r.error.code === '23514') throw new ErroDados(`Dado recusado pelo banco (${oQue}).`);
    throw new ErroDados(`Não foi possível ${oQue}. ${m}`);
  }
  return r.data as T;
}

/** Como ok(), para listas (null → []). */
function lista<T>(r: { data: T[] | null; error: PostgrestError | null }, oQue: string): T[] {
  return ok(r, oQue) ?? [];
}

type R<T> = { data: T | null; error: PostgrestError | null };
const vazio = <T,>(): Promise<R<T[]>> => Promise.resolve({ data: [] as T[], error: null });

/** O servidor devolve no máximo 1.000 linhas por consulta: vistoria grande (mais de 1.000 fotos) é lida em páginas. */
type FotoLinha = { id: string; storage_path: string; confirmada: boolean; item_id: string };
async function fotosDaVistoria(vistoriaId: string): Promise<R<FotoLinha[]>> {
  const PAG = 1000;
  const tudo: FotoLinha[] = [];
  for (let de = 0; de < 20000; de += PAG) {
    const r = await sb().from('app_fotos').select('id,storage_path,confirmada,item_id').eq('vistoria_id', vistoriaId).order('id').range(de, de + PAG - 1);
    if (r.error) return { data: null, error: r.error };
    const parte = (r.data ?? []) as FotoLinha[];
    tudo.push(...parte);
    if (parte.length < PAG) break;
  }
  return { data: tudo, error: null };
}

/** rv_ia_achados: evidencia jsonb {texto?, fotos?:[i], fotos_entrada?:[i], copiloto?}; foto_indice = foto do item que mostra o achado. */
type LinhaAchado = Omit<AchadoIa, 'evidencia' | 'foto_indice' | 'em'> & { evidencia: unknown; foto_indice: number | null; criado_em: string; em: string | null };
function deAchado(a: LinhaAchado): AchadoIa {
  const e = a.evidencia;
  let texto: string | null = null;
  let foto: number | null = a.foto_indice ?? null;
  if (typeof e === 'string') texto = e || null;
  else if (e && typeof e === 'object') {
    const o = e as { texto?: unknown; fotos?: unknown };
    texto = typeof o.texto === 'string' && o.texto ? o.texto : null;
    if (foto == null && Array.isArray(o.fotos) && typeof o.fotos[0] === 'number') foto = o.fotos[0];
  }
  return { ...a, evidencia: texto, foto_indice: foto, em: a.em ?? a.criado_em };
}
/** rv_ia_execucoes: situacao é coluna gerada ('rodando' | 'concluida' | 'erro'). */
type LinhaExec = { item_id: string | null; situacao: ExecucaoIa['situacao']; em: string | null; iniciado_em: string; erro: string | null };
const deExecucao = (x: LinhaExec): ExecucaoIa => ({ item_id: x.item_id ?? null, situacao: x.situacao, em: x.em ?? x.iniciado_em, erro: x.erro });

let emailAtual = '';

let cacheMembros: Promise<Membro[]> | null = null;
let cacheImobs: Promise<Imobiliaria[]> | null = null;

/** Linha de rv_vistorias / rv_imob_vistorias. */
type LinhaRvVistoria = {
  id: string; codigo_rv: string | null; tipo: string; status: string; endereco: string; data: string | null; vistoriador: string;
  vistoriador_email: string; total_fotos: number; fotos_confirmadas: number; situacao: VistoriaResumo['situacao']; concluida: boolean;
  imovel_id: string | null; agenda_id: string | null; imob_id: string | null; imobiliaria: string | null; revisor_email: string | null;
  liberada_em: string | null; liberada_pela_ia: boolean; ia_em: string | null; contestacoes_abertas: number; achados_abertos: number;
  atualizado_em: string;
};
const deRvVistoria = (v: LinhaRvVistoria): VistoriaResumo => ({
  id: v.id, tipo: v.tipo, status: v.status, endereco: v.endereco, vistoriador_email: v.vistoriador_email,
  vistoriador_nome: v.vistoriador || v.vistoriador_email, agenda_id: v.agenda_id, data: v.data,
  total_fotos: v.total_fotos ?? 0, fotos_confirmadas: v.fotos_confirmadas ?? 0, atualizado_em: v.atualizado_em,
  situacao: v.situacao ?? null, concluida: !!v.concluida, imovel_id: v.imovel_id, contestacoes_abertas: v.contestacoes_abertas ?? 0,
  achados_abertos: v.achados_abertos ?? 0, revisor_email: v.revisor_email, liberada_em: v.liberada_em, liberada_pela_ia: !!v.liberada_pela_ia,
  ia_em: v.ia_em, imob_id: v.imob_id, imobiliaria: v.imobiliaria, codigo_rv: v.codigo_rv,
});

/** Agendamento recém-salvo: rv_salvar_agendamento / rv_imob_agendar devolvem só o id; o código RV vem de rv_agendamento. */
async function comCodigo(id: string): Promise<Agendado> {
  const r = await sb().rpc('rv_agendamento', { agenda_id: id });
  const a = ((r.data ?? []) as Agendamento[])[0];
  return { id, codigo_rv: a?.codigo_rv ?? null };
}

/** Só as chaves com valor (rv_upsert_imovel com id atualiza só as chaves enviadas). */
const semVazios = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));

/** URLs assinadas (1 h). Um lote que falha é tentado de novo uma vez; `falhou` = algum lote ficou sem URL. */
async function urlsAssinadas(bucket: string, caminhos: string[]): Promise<{ urls: Record<string, string>; falhou: boolean }> {
  const unicos = [...new Set(caminhos.filter(Boolean))];
  const saida: Record<string, string> = {};
  let falhou = false;
  for (let i = 0; i < unicos.length; i += 200) {
    const parte = unicos.slice(i, i + 200);
    let r = await sb().storage.from(bucket).createSignedUrls(parte, 3600);
    if (r.error) r = await sb().storage.from(bucket).createSignedUrls(parte, 3600);
    if (r.error) {
      console.error('URLs assinadas', r.error);
      falhou = true;
      continue;
    }
    for (const d of r.data ?? []) if (d.signedUrl && d.path) saida[d.path] = d.signedUrl;
  }
  return { urls: saida, falhou };
}

/** Chama a Edge Function painel-ia com o JWT de quem está logado. */
// Falha passageira do servidor (função da IA não subiu a tempo — BOOT_ERROR —, 502/503/504 ou rede caiu): tenta de
// novo sozinho, até 2 vezes, antes de mostrar erro.
const ESPERAS_IA_MS = [1500, 4000];

async function painelIa(corpo: Record<string, unknown>) {
  const { data } = await sb().auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) throw new ErroDados('Sessão expirada. Entre de novo.');
  let r: Response | null = null;
  for (let tentativa = 0; ; tentativa++) {
    try {
      r = await fetch(`${SUPABASE_URL}/functions/v1/painel-ia`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` },
        body: JSON.stringify(corpo),
      });
    } catch (e) {
      if (tentativa >= ESPERAS_IA_MS.length) throw new ErroDados('Sem conexão com a IA agora. Tente de novo.');
      await new Promise((ok) => setTimeout(ok, ESPERAS_IA_MS[tentativa]));
      continue;
    }
    if (![502, 503, 504].includes(r.status) || tentativa >= ESPERAS_IA_MS.length) break;
    await new Promise((ok) => setTimeout(ok, ESPERAS_IA_MS[tentativa]));
  }
  let j: unknown = null;
  try {
    j = await r.json();
  } catch {
    /* sem corpo */
  }
  // Outro gestor (ou outra aba) já está revisando o mesmo item: o servidor recusa a duplicata com
  // {em_andamento: true, codigo: 'em_andamento'} — não é erro, o item só é pulado.
  if ((j as { codigo?: string } | null)?.codigo === 'em_andamento') return j;
  if (!r.ok) throw new ErroDados((j as { erro?: string } | null)?.erro || `A IA não respondeu (erro ${r.status}).`);
  return j;
}

const apenasGestor = (e: Escopo | undefined) => !e?.imobId;
const LIMITE_PESSOAS = 300;

// ---------- implementação ----------

export const real: Dados = {
  async sessao() {
    const { data } = await sb().auth.getSession();
    emailAtual = data.session?.user.email?.toLowerCase() ?? '';
    return data.session?.user.email ? { email: data.session.user.email } : null;
  },
  aoMudarSessao(cb) {
    const { data } = sb().auth.onAuthStateChange((_ev, s) => {
      emailAtual = s?.user.email?.toLowerCase() ?? '';
      cb(s?.user.email ? ({ email: s.user.email } as Sessao) : null);
    });
    return () => data.subscription.unsubscribe();
  },
  async entrar(email, senha) {
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) {
      if (/invalid login/i.test(error.message)) throw new ErroDados('E-mail ou senha não conferem.');
      if (/not confirmed/i.test(error.message)) throw new ErroDados('Confirme o e-mail antes de entrar.');
      throw new ErroDados(error.message);
    }
  },
  async recuperarSenha(email) {
    const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}nova-senha` });
    if (error) throw new ErroDados(error.message);
  },
  async definirSenha(senha) {
    const { error } = await sb().auth.updateUser({ password: senha });
    if (error) throw new ErroDados(error.message);
  },
  async sair() {
    cacheMembros = cacheImobs = null;
    await sb().auth.signOut();
  },
  async perfil(): Promise<Perfil> {
    const email = emailAtual;
    const g = await sb().rpc('app_eh_gestor');
    if (g.error) throw new ErroDados('Não foi possível conferir o seu acesso. Tente de novo.');
    if (g.data === true) {
      // ADM master: sem a função (ou erro) entra como gestor comum, com as travas.
      const m = await sb().rpc('rv_eh_master');
      return { tipo: 'gestor', email, master: m.data === true };
    }
    // Uma imobiliária por usuário: rv_minhas_imobiliarias → [{imob_id, nome, cidade}] (0 ou 1 linha).
    const im = await sb().rpc('rv_minhas_imobiliarias');
    // Erro passageiro (rede, banco ocupado) não é "sem acesso": mostra o erro com "Tentar de novo".
    if (im.error) {
      console.error('rv_minhas_imobiliarias', im.error);
      throw new ErroDados('Não foi possível conferir o seu acesso. Tente de novo.');
    }
    const linhas = (im.data ?? []) as { imob_id: string; nome: string; cidade: string | null }[];
    if (!linhas.length) return { tipo: 'nenhum', email };
    // A região (para as vagas) vem de rv_imobiliarias, que para a imobiliária devolve só a dela.
    const regioes = await real.imobiliarias().then((is) => new Map(is.map((i) => [i.id, i.regiao])), () => new Map<string, string | null>());
    const adm = await sb().rpc('rv_minhas_imobs_admin');
    // Sem esta leitura um administrador entraria como usuário comum (sem as telas de administrador): melhor avisar.
    if (adm.error && adm.error.code !== 'PGRST202') {
      console.error('rv_minhas_imobs_admin', adm.error);
      throw new ErroDados('Não foi possível conferir o seu acesso. Tente de novo.');
    }
    const admins = new Set(((adm.data ?? []) as unknown[]).map((x) => String(typeof x === 'object' && x ? Object.values(x)[0] : x)));
    const imobs = linhas.map((x) => ({ id: x.imob_id, nome: x.nome, cidade: x.cidade, regiao: regioes.get(x.imob_id) ?? null, admin: admins.has(x.imob_id) }));
    return { tipo: 'imob', email, imobs };
  },

  membros() {
    cacheMembros ??= (async () => {
      const r = await sb().rpc('rv_vistoriadores');
      return (ok(r, 'ler os vistoriadores') as Membro[]) ?? [];
    })();
    cacheMembros.catch(() => (cacheMembros = null));
    return cacheMembros;
  },
  imobiliarias() {
    cacheImobs ??= (async () => (ok(await sb().rpc('rv_imobiliarias'), 'ler as imobiliárias') as Imobiliaria[]) ?? [])();
    cacheImobs.catch(() => (cacheImobs = null));
    return cacheImobs;
  },

  // ---------- agenda ----------
  async agenda(de, ate, escopo) {
    if (apenasGestor(escopo)) return lista(await sb().rpc('rv_agenda', { de, ate }), 'ler a agenda') as Agendamento[];
    return lista(await sb().rpc('rv_imob_agenda', { p_imob_id: escopo!.imobId, de, ate }), 'ler a agenda') as Agendamento[];
  },
  async agendamento(id) {
    // rv_agendamento em vez de portal_agenda direto (a política antiga da tabela não reconhece app_eh_gestor()).
    const r = lista(await sb().rpc('rv_agendamento', { agenda_id: id }), 'ler o agendamento') as Agendamento[];
    return r[0] ?? null;
  },
  async salvarAgendamento(f: AgendamentoForm) {
    // Não cria mais locação nem pessoa (as partes do contrato ficam no agendamento). A locação já ligada continua se
    // o imóvel não mudou (histórico do imóvel); trocou o imóvel, sai sem locação.
    let locacaoId = f.locacao_id;
    if (locacaoId) {
      const atual = ok(await sb().from('rv_locacoes').select('imovel_id').eq('id', locacaoId).maybeSingle(), 'ler a locação') as { imovel_id: string } | null;
      if (!atual || atual.imovel_id !== f.imovel.id) locacaoId = null;
    }
    // Cadastro único: guarda no imóvel o que foi informado agora (só as chaves preenchidas).
    ok(await sb().rpc('rv_upsert_imovel', { dados: semVazios({ id: f.imovel.id, m2: f.m2, mobilia: f.mobilia, planejados: f.planejados, imob_id: f.imob_id,
      ...(f.imovel.codigo_imobiliaria ? {} : { codigo_imobiliaria: f.codigo_cliente?.trim().toUpperCase() || null }) }) }), 'atualizar o imóvel');
    const id = ok(await sb().rpc('rv_salvar_agendamento', {
      dados: {
        id: f.id ?? null, imovel_id: f.imovel.id, dia: f.dia, hora: f.hora, tipo: f.tipo, acompanhada: f.acompanhada, imob_id: f.imob_id,
        vist_email: f.vist_email || null, m2: f.m2, mobilia: f.mobilia, planejados: f.planejados,
        chaves_local: f.chaves_local, chaves_contato: f.chaves_contato || null, locacao_id: locacaoId, garantia: f.garantia ?? null, obs: f.obs || null,
        ...(f.origem_id !== undefined ? { origem_id: f.origem_id ?? '' } : {}),
      },
    }), 'salvar o agendamento') as string;
    // Código do cliente (ex.: CA0028): fica no agendamento; o banco também completa o cadastro do imóvel sem código.
    if (f.codigo_cliente !== undefined) {
      const r = await sb().rpc('rv_definir_codigo_cliente', { p_agenda: id, p_codigo: f.codigo_cliente.trim() || null });
      if (r.error && !semFuncao(r.error)) ok(r, 'salvar o código do cliente');
    }
    if (f.extras !== undefined) ok(await sb().rpc('rv_agenda_extras_definir', { p_agenda: id, p_extras: f.extras }), 'salvar os serviços extras');
    if (f.partes) {
      const r = await sb().rpc('rv_agenda_partes_salvar', { p_agenda_id: id, p_partes: f.partes });
      if (r.error && !semFuncao(r.error)) ok(r, 'salvar as partes do contrato');
      if (r.error) console.warn('rv_agenda_partes_salvar ainda não existe no servidor: partes não gravadas.');
    }
    return comCodigo(id);
  },
  async imobAgendar(p) {
    const im = p.imovel;
    const p_dados = {
      tipo: p.tipo, dia: p.dia, hora: p.hora, acompanhada: p.acompanhada,
      // imóvel já cadastrado: vai o id e também os dados da tela, para o banco preencher o que estava vazio no cadastro
      ...(p.imovel_id ? { imovel_id: p.imovel_id } : {}),
      ...(!im ? {} : { imovel: { cep: soDigitos(im?.cep) || null, logradouro: im?.logradouro?.trim() ?? '', numero: im?.numero?.trim() ?? '', complemento: im?.complemento?.trim() ?? '', bairro: im?.bairro?.trim() ?? '', cidade: im?.cidade?.trim() ?? '', uf: im?.uf?.trim().toUpperCase() ?? '', tipo: im?.tipo || null } }),
      m2: p.m2, mobilia: p.mobilia, planejados: p.planejados, chaves_local: p.chaves_local, chaves_contato: p.chaves_contato || null,
      garantia: p.garantia ?? null, obs: p.obs.trim() || null, ...(p.partes.length ? { partes: p.partes } : {}),
    };
    const id = ok(await sb().rpc('rv_imob_agendar', { p_imob_id: p.imob_id, p_dados }), 'pedir o agendamento') as string;
    // Extras (telhado, drone) e código do contrato: o pedido já está feito; se um deles não gravar, dá para pôr depois
    // editando o agendamento (o aviso não derruba o pedido).
    if (p.extras?.length) {
      const r = await sb().rpc('rv_agenda_extras_definir', { p_agenda: id, p_extras: p.extras });
      if (r.error) console.warn('extras do agendamento não gravados:', r.error.message);
    }
    const cod = p.codigo_cliente?.trim();
    if (cod) {
      const r = await sb().rpc('rv_definir_codigo_cliente', { p_agenda: id, p_codigo: cod });
      if (r.error) console.warn('código do contrato não gravado:', r.error.message);
    }
    return comCodigo(id);
  },
  async imobAgendamento(imobId, id) {
    return (ok(await sb().rpc('rv_imob_agendamento', { p_imob_id: imobId, p_agenda: id }), 'ler o agendamento') as AgendamentoImob | null) ?? null;
  },
  async imobEditarAgendamento(p) {
    const im = p.imovel;
    const p_dados = {
      tipo: p.tipo, dia: p.dia, hora: p.hora, acompanhada: p.acompanhada, manter_quando: p.manter_quando,
      ...(p.trocar_imovel ? {
        trocar_imovel: true,
        ...(p.imovel_id ? { imovel_id: p.imovel_id } : {}),
        ...(!im ? {} : { imovel: { cep: soDigitos(im?.cep) || null, logradouro: im?.logradouro?.trim() ?? '', numero: im?.numero?.trim() ?? '', complemento: im?.complemento?.trim() ?? '', bairro: im?.bairro?.trim() ?? '', cidade: im?.cidade?.trim() ?? '', uf: im?.uf?.trim().toUpperCase() ?? '', tipo: im?.tipo || null } }),
      } : {}),
      m2: p.m2, mobilia: p.mobilia, planejados: p.planejados, chaves_local: p.chaves_local, chaves_contato: p.chaves_contato || null,
      garantia: p.garantia ?? null, obs: p.obs.trim() || null, partes: p.partes, extras: p.extras ?? [],
      ...(p.codigo_mudou ? { codigo_cliente: p.codigo_cliente?.trim() || null } : {}),
    };
    const id = ok(await sb().rpc('rv_imob_editar_agendamento', { p_imob_id: p.imob_id, p_agenda: p.id, p_dados }), 'salvar o agendamento') as string;
    return comCodigo(id);
  },
  async vagas(dia, regiao) {
    return lista(await sb().rpc('rv_vagas', { p_dia: dia, p_regiao: regiao }), 'ler as vagas') as Vaga[];
  },
  async vistoriaDoAgendamento(a, escopo) {
    // rv_vistorias busca também pelo código RV; sem código, pelo endereço.
    const busca = a.codigo_rv || a.imovel || '';
    if (!busca) return null;
    const r = apenasGestor(escopo)
      ? await sb().rpc('rv_vistorias', { busca, filtro_tipo: null, filtro_situacao: null, limite: 50 })
      : await sb().rpc('rv_imob_vistorias', { p_imob_id: escopo!.imobId, busca, limite: 50 });
    const v = lista(r as R<LinhaRvVistoria[]>, 'ler a vistoria do agendamento').find((x) => x.agenda_id === a.id);
    return v ? deRvVistoria(v) : null;
  },
  async atribuirVistoriador(agendaId, vistEmail) {
    ok(await sb().rpc('rv_atribuir_vistoriador', { agenda_id: agendaId, email: vistEmail }), 'atribuir o vistoriador');
  },
  async atribuicaoInfo(ids) {
    if (!ids.length) return [];
    const r = ok(await sb().rpc('rv_agenda_atribuicao_info', { p_ids: ids }) as R<AtribuicaoInfo[]>, 'ler o andamento da atribuição');
    return Array.isArray(r) ? r : [];
  },
  async sugerirVistoriador(agendaId) {
    return lista(await sb().rpc('rv_sugerir_vistoriador', { agenda_id: agendaId }) as R<CandidatoVistoriador[]>, 'sugerir o vistoriador');
  },
  async atribuirAuto(agendaId, modo) {
    return ok(await sb().rpc('rv_atribuir_auto', { agenda_id: agendaId, p_modo: modo ?? null }) as R<ResultadoAtribuicao>, 'atribuir automaticamente');
  },
  async atribuicaoConfig() {
    return ok(await sb().rpc('rv_atribuicao_config') as R<AtribuicaoCfg>, 'ler o ajuste da atribuição');
  },
  async salvarAtribuicao(c) {
    return ok(await sb().rpc('rv_salvar_atribuicao', { p: c }) as R<AtribuicaoCfg>, 'salvar o ajuste da atribuição');
  },
  async equipeRegioes() {
    return ok(await sb().rpc('rv_equipe_regioes') as R<EquipeRegioes>, 'ler os vistoriadores por região');
  },
  async definirRegioesVistoriador(email, regioes) {
    ok(await sb().rpc('rv_definir_regioes_vistoriador', { p_email: email, p_regioes: regioes }), 'salvar as regiões do vistoriador');
    cacheMembros = null;   // a lista de vistoriadores (com a região) é lida de novo
  },
  async limitesHorario() {
    return lista(await sb().rpc('rv_limites_horario') as R<LimiteRegiao[]>, 'ler a lotação por região');
  },
  async situacaoDataLaudo(vistoriaId) {
    return ok(await sb().rpc('rv_data_laudo_situacao', { p_vistoria: vistoriaId }) as R<SituacaoDataLaudo>, 'ler a data do laudo');
  },
  async alterarDataLaudo(vistoriaId, data, motivo) {
    return ok(await sb().rpc('rv_alterar_data_laudo', { p_vistoria: vistoriaId, p_data: data, p_motivo: motivo }) as R<{ mudou: boolean; futura?: boolean }>, 'alterar a data do laudo');
  },
  async logDatasLaudo() {
    return lista(await sb().rpc('rv_log_datas_laudo', { p_limite: 500 }) as R<AlteracaoDataLaudo[]>, 'ler o registro de datas do laudo');
  },
  async logAlteracoes() {
    return lista(await sb().rpc('rv_log_alteracoes', { p_limite: 1000 }) as R<AlteracaoRegistrada[]>, 'ler o registro de alterações');
  },
  async frustradas(de, ate) {
    return lista(await sb().rpc('rv_frustradas_lista', { p_de: de, p_ate: ate }) as R<VisitaFrustrada[]>, 'ler as visitas frustradas');
  },
  async urlFotoFrustrada(caminho) {
    const { urls } = await urlsAssinadas('vistorias', [caminho]);
    return urls[caminho] ?? null;
  },
  async corrigirFrustrada(id, f) {
    return ok(await sb().rpc('rv_frustrada_corrigir', { p_id: id, p_cobrar: f.cobrar, p_motivo: f.motivo, p_anular: f.anular ?? false, p_imob: f.imob ?? null }) as R<{ cobrar: boolean; situacao: string; lancada: boolean }>, 'corrigir a visita frustrada');
  },
  async garantiaDaVistoria(vistoriaId) {
    const r = await sb().rpc('rv_garantia_da_vistoria', { p_vistoria: vistoriaId });
    if (r.error) throw new Error(`Não foi possível ler a garantia: ${r.error.message}`);
    return (r.data as Garantia | null) ?? null;
  },
  async medidoresDoLaudo(vistoriaId) {
    const r = await sb().rpc('rv_medidores_do_laudo', { p_vistoria: vistoriaId });
    if (r.error) throw new Error(`Não foi possível ler a posição dos medidores: ${r.error.message}`);
    return (r.data as MedidoresDoLaudo | null) ?? null;
  },
  async alterarMedidor(vistoriaId, tipo, dados) {
    return ok(await sb().rpc('rv_alterar_medidor', { p_vistoria: vistoriaId, p_tipo: tipo, p_dados: dados }) as R<{ mudou: boolean }>, 'gravar o medidor');
  },
  async alterarMedidores(vistoriaId, posicao) {
    return ok(await sb().rpc('rv_alterar_medidores', { p_vistoria: vistoriaId, p_posicao: posicao }) as R<{ mudou: boolean }>, 'escolher a posição dos medidores');
  },
  async chavesDoLaudo(vistoriaId) {
    const x = await sb().rpc('rv_chaves_do_laudo', { p_vistoria: vistoriaId });
    if (x.error) throw new Error(`Não foi possível ler as chaves do laudo: ${x.error.message}`);
    return (x.data as ChavesDoLaudo | null) ?? null;
  },
  async padraoEscrita(imobId) {
    return ok(await sb().rpc('rv_padrao_escrita_ler', { p_imob_id: imobId }) as R<Record<string, string | null>>, 'ler o padrão de escrita');
  },
  async salvarPadraoEscrita(imobId, tipo, texto) {
    return ok(await sb().rpc('rv_padrao_escrita_salvar', { p_imob_id: imobId, p_tipo: tipo, p_texto: texto }) as R<Record<string, string | null>>, 'salvar o padrão de escrita');
  },
  async historicoCampo(vistoriaId, campo) {
    const x = await sb().rpc('rv_historico_campo', { p_vistoria: vistoriaId, p_campo: campo });
    return x.error || !Array.isArray(x.data) ? [] : (x.data as { em: string; quem: string; antes: unknown; depois: unknown }[]);
  },
  async senhaFechadura(vistoriaId) {
    const x = await sb().rpc('rv_chaves_senha_ler', { p_vistoria: vistoriaId });
    return x.error ? '' : String(x.data ?? '');
  },
  async salvarSenhaFechadura(vistoriaId, senha) {
    ok(await sb().rpc('rv_chaves_senha_salvar', { p_vistoria: vistoriaId, p_senha: senha }), 'gravar a senha da fechadura');
  },
  async alterarChaves(vistoriaId, chaves) {
    return ok(await sb().rpc('rv_alterar_chaves', { p_vistoria: vistoriaId, p_chaves: chaves }) as R<{ mudou: boolean }>, 'alterar as chaves');
  },
  async alterarGarantia(vistoriaId, garantia) {
    return ok(await sb().rpc('rv_alterar_garantia', { p_vistoria: vistoriaId, p_garantia: garantia }) as R<{ mudou: boolean }>, 'alterar a garantia');
  },
  async rescisoes() {
    // A imobiliária só recebe as dela (filtro no banco).
    const [linhas, imobs] = await Promise.all([
      sb().rpc('rv_listar_rescisoes', {}).then((r) => lista(r as R<Omit<Rescisao, 'regiao'>[]>, 'ler as rescisões')),
      real.imobiliarias().catch(() => [] as Imobiliaria[]),
    ]);
    const regiao = new Map(imobs.map((i) => [i.id, i.regiao]));
    return linhas.map((r) => ({ ...r, regiao: (r.imob_id && regiao.get(r.imob_id)) || null }));
  },
  async agendarDaRescisao(id, d) {
    const r = ok(await sb().rpc('rv_agendar_da_rescisao', {
      p_rescisao_id: id, p_dia: d.dia, p_inicio: d.hora, p_vistoriador_email: d.vist_email || null, p_obs: d.obs.trim() || null,
      p_garantia: d.garantia ?? null, // sempre: a versão com garantia leva m², mobília e todas as partes da rescisão
    }), 'agendar a vistoria de saída') as { agenda_id: string; codigo_rv: string | null };
    return { id: r.agenda_id, codigo_rv: r.codigo_rv };
  },
  async rescisao(id, escopo) {
    const [r, imobs] = await Promise.all([
      sb().rpc('rv_listar_rescisoes', {}).eq('id', id).maybeSingle(),
      real.imobiliarias().catch(() => [] as Imobiliaria[]),
    ]);
    const l = ok(r as R<Omit<Rescisao, 'regiao'>>, 'ler a rescisão');
    if (!l || (escopo?.imobId && l.imob_id !== escopo.imobId)) return null;
    return { ...l, regiao: (l.imob_id && imobs.find((i) => i.id === l.imob_id)?.regiao) || null };
  },
  async buscar(texto, escopo) {
    // Não há RPC de busca global: junta vistorias (busca no banco por endereço/código), imóveis, agenda e rescisões.
    // Agenda e rescisões são filtradas no banco (ilike + limite) — só os achados vêm para o navegador.
    const t = texto.trim();
    if (!t) return [];
    const termo = t.replace(/[,()*%\\:"]+/g, '*').replace(/^\*+|\*+$/g, '').trim(); // seguro dentro do or() do PostgREST (* = curinga)
    const num = /^\d{1,9}$/.test(t) ? Number(t) : null;
    const hoje = new Date();
    const dia = (n: number) => new Date(hoje.getTime() + n * 86400000).toISOString().slice(0, 10);
    const gestor = apenasGestor(escopo);
    const filtroAgenda = [`codigo_rv.ilike.*${termo}*`, `imovel.ilike.*${termo}*`, `codigo_cliente.ilike.*${termo}*`, `bairro.ilike.*${termo}*`].join(',');
    const filtroResc = [`codigo_rv.ilike.*${termo}*`, `imovel.ilike.*${termo}*`, `inq_nome.ilike.*${termo}*`, ...(num != null ? [`numero.eq.${num}`] : [])].join(',');
    const [vs, ims, ag, rs] = await Promise.all([
      (gestor
        ? sb().rpc('rv_vistorias', { busca: t, filtro_tipo: null, filtro_situacao: null, limite: 20 })
        : sb().rpc('rv_imob_vistorias', { p_imob_id: escopo!.imobId, busca: t, limite: 20 })
      ).then((r) => lista(r as R<LinhaRvVistoria[]>, 'buscar vistorias').map(deRvVistoria)),
      real.buscarImoveis(t, escopo).catch(() => [] as Imovel[]),
      // A agenda da imobiliária é pesquisada no banco (a janela de 92 dias da rv_imob_agenda não serve para busca).
      // Se a agenda falhar, a busca segue com o resto (vistorias, imóveis, rescisões) em vez de dar erro.
      termo
        ? Promise.resolve(gestor
          ? sb().rpc('rv_agenda', { de: dia(-400), ate: dia(120) }).or(filtroAgenda).order('dia', { ascending: false }).limit(30)
          : sb().rpc('rv_imob_agenda_busca', { p_imob_id: escopo!.imobId, busca: t, limite: 30 }))
          .then((r) => lista(r as R<Agendamento[]>, 'buscar na agenda'))
          .catch(() => [] as Agendamento[])
        : Promise.resolve([] as Agendamento[]),
      termo || num != null
        ? sb().rpc('rv_listar_rescisoes', {}).or(filtroResc).limit(20)
          .then((r) => lista(r as R<Omit<Rescisao, 'regiao'>[]>, 'buscar rescisões'), () => [] as Omit<Rescisao, 'regiao'>[])
        : Promise.resolve([] as Omit<Rescisao, 'regiao'>[]),
    ]);
    return [
      ...vs.map((v): ResultadoBusca => ({
        tipo: 'vistoria', codigo_rv: v.codigo_rv ?? null, titulo: v.endereco, detalhe: `Vistoria de ${rotuloTipo(v.tipo)} · ${v.vistoriador_nome}`, link: `/vistorias/${v.id}`,
      })),
      // A imobiliária só lê o laudo liberado; a vistoria já feita e ainda em correção aparece pelo agendamento, com a etapa.
      ...ag.filter((a) => gestor || !a.codigo_rv || !vs.some((v) => v.codigo_rv === a.codigo_rv)).map((a): ResultadoBusca => ({
        tipo: 'agendamento', codigo_rv: a.codigo_rv ?? null, titulo: a.imovel ?? '',
        detalhe: `${rotuloTipo(a.tipo)} · ${dataBr(a.dia)}${a.vist_nome ? ` · ${a.vist_nome}` : ''}${!gestor && a.dia < dia(0) ? ' · vistoria feita, laudo em revisão pela Renova' : ''}`,
        link: gestor ? `/agenda/${encodeURIComponent(a.id)}` : `/agenda?d=${a.dia}`,
      })),
      ...ims.slice(0, 20).map((i): ResultadoBusca => ({ tipo: 'imovel', codigo_rv: null, titulo: enderecoLinha(i), detalhe: [i.bairro, i.cidade].filter(Boolean).join(' · '), link: `/imoveis/${i.id}` })),
      ...rs.filter((r) => !escopo?.imobId || r.imob_id === escopo.imobId).map((r): ResultadoBusca => ({
        tipo: 'rescisao', codigo_rv: r.codigo_rv, titulo: r.imovel ?? '', detalhe: `Rescisão nº ${r.numero ?? '—'}${r.inq_nome ? ` · ${r.inq_nome}` : ''}`, link: linkDaRescisao(r, gestor),
      })),
    ];
  },

  // ---------- imóveis ----------
  async buscarImoveis(texto, escopo) {
    const r = apenasGestor(escopo)
      ? await sb().rpc('rv_buscar_imoveis', { busca: texto.trim() })
      : await sb().rpc('rv_imob_imoveis', { p_imob_id: escopo!.imobId, busca: texto.trim() });
    return lista(r as R<Imovel[]>, 'buscar imóveis');
  },
  async imovel(id) {
    return ok(await sb().from('rv_imoveis').select('*').eq('id', id).maybeSingle(), 'ler o imóvel') as Imovel | null;
  },
  async salvarImovel(i, escopo) {
    const dados = {
      id: i.id ?? null, cep: soDigitos(i.cep) || null, logradouro: i.logradouro.trim(), numero: i.numero?.trim() ?? '',
      complemento: i.complemento?.trim() ?? '', bairro: i.bairro?.trim() ?? '', cidade: i.cidade?.trim() ?? '',
      uf: i.uf?.trim().toUpperCase() ?? '', tipo: i.tipo || null, m2: i.m2 ?? null, mobilia: i.mobilia ?? null,
      planejados: i.planejados ?? null, imob_id: i.imob_id ?? null, codigo_imobiliaria: i.codigo_imobiliaria?.trim() || null, obs: i.obs?.trim() ?? '',
    };
    // imobiliária: corrige só o imóvel dela (rv_imob_imovel_editar); equipe Renova: rv_upsert_imovel
    const id = ok(escopo?.imobId
      ? await sb().rpc('rv_imob_imovel_editar', { p_imob: escopo.imobId, p_dados: dados })
      : await sb().rpc('rv_upsert_imovel', { dados }), 'salvar o imóvel') as string;
    const im = await real.imovel(id);
    if (!im) throw new ErroDados('Imóvel salvo, mas não foi possível abrir de novo.');
    return im;
  },
  async locacoes(imovelId) {
    const r = await sb().from('rv_locacoes').select('*').eq('imovel_id', imovelId).order('criado_em', { ascending: false });
    return comPessoas(lista(r, 'ler as locações') as Locacao[]);
  },
  async locacao(id) {
    const r = await sb().from('rv_locacoes').select('*').eq('id', id).maybeSingle();
    const l = ok(r, 'ler a locação') as Locacao | null;
    return l ? (await comPessoas([l]))[0] : null;
  },
  async salvarLocacao(l) {
    const dados = {
      imovel_id: l.imovel_id, imob_id: l.imob_id ?? null, inquilino_id: l.inquilino_id ?? null, locador_id: l.locador_id ?? null,
      inicio: l.inicio || null, fim: l.fim || null, contrato: l.contrato || null, garantia: l.garantia ?? null, ativo: l.ativo ?? true,
    };
    if (l.id) {
      // imovel_id nunca muda numa locação que já existe (trocar o imóvel = locação nova)
      const parcial = Object.fromEntries(Object.entries(dados).filter(([k]) => k in l && k !== 'imovel_id'));
      return ok(await sb().from('rv_locacoes').update(parcial).eq('id', l.id).select('*').single(), 'salvar a locação') as Locacao;
    }
    return ok(await sb().from('rv_locacoes').insert(dados).select('*').single(), 'criar a locação') as Locacao;
  },
  async linhaDoTempo(imovel, escopo) {
    type L = { quando: string; fonte: 'agenda' | 'vistoria'; id: string; tipo: string; situacao: string | null; vistoriador: string | null; endereco: string; imobiliaria: string | null; vistoria_id: string | null; codigo_rv: string | null };
    const r = apenasGestor(escopo)
      ? await sb().rpc('rv_linha_do_tempo', { imovel_id: imovel.id })
      : await sb().rpc('rv_imob_linha_do_tempo', { p_imob_id: escopo!.imobId, imovel_id: imovel.id });
    const linhas = lista(r as R<L[]>, 'ler a linha do tempo');
    const sit = (s: string | null) => (s === 'em_andamento' ? 'em andamento no app' : s === 'agendada' ? 'agendada' : s === 'realizada' ? 'realizada' : s ? rotuloSituacao(s) : null);
    const ev: EventoLinha[] = linhas.map((l) =>
      l.fonte === 'agenda'
        ? { quando: l.quando, tipo: 'agendamento', titulo: `Agendamento · ${rotuloTipo(l.tipo)}${l.codigo_rv ? ` · ${l.codigo_rv}` : ''}`, detalhe: [l.vistoriador, l.imobiliaria, sit(l.situacao)].filter(Boolean).join(' · '), link: apenasGestor(escopo) ? `/agenda/${encodeURIComponent(l.id)}` : undefined }
        : { quando: l.quando, tipo: 'vistoria', titulo: `Vistoria · ${rotuloTipo(l.tipo)}${l.codigo_rv ? ` · ${l.codigo_rv}` : ''}`, detalhe: [l.vistoriador, sit(l.situacao)].filter(Boolean).join(' · '), link: `/vistorias/${l.vistoria_id ?? l.id}` },
    );
    if (apenasGestor(escopo)) {
      for (const l of await real.locacoes(imovel.id).catch(() => [] as Locacao[])) {
        ev.push({
          quando: l.inicio || (l as unknown as { criado_em: string }).criado_em, tipo: 'locacao', titulo: l.ativo ? 'Locação' : 'Locação encerrada',
          detalhe: [l.inquilino?.nome && `Inquilino: ${l.inquilino.nome}`, l.locador?.nome && `Locador: ${l.locador.nome}`].filter(Boolean).join(' · ') || 'Sem pessoas ligadas',
        });
      }
    }
    return ev.sort((a, b) => (a.quando < b.quando ? 1 : -1));
  },

  // ---------- pessoas ----------
  async pessoas(texto) {
    let q = sb().from('rv_pessoas').select('id,nome,documento,email,whats', { count: 'exact' });
    const t = (texto ?? '').replace(/[,()*%\\]/g, ' ').trim();
    if (t) {
      const dig = soDigitos(t);
      q = q.or([`nome.ilike.*${t}*`, `email.ilike.*${t}*`, ...(dig.length >= 3 ? [`documento.ilike.*${dig}*`, `whats.ilike.*${dig}*`] : [])].join(','));
    }
    const r = await q.order('nome').limit(LIMITE_PESSOAS);
    return Object.assign(lista(r, 'ler as pessoas') as Pessoa[], { total: r.count ?? undefined });
  },
  async salvarPessoa(p) {
    const dados = { nome: p.nome.trim(), documento: soDigitos(p.documento) || null, email: p.email?.trim().toLowerCase() || null, whats: soDigitos(p.whats) || null };
    if (p.id) return ok(await sb().from('rv_pessoas').update(dados).eq('id', p.id).select('*').single(), 'salvar a pessoa') as Pessoa;
    return ok(await sb().from('rv_pessoas').insert(dados).select('*').single(), 'cadastrar a pessoa') as Pessoa;
  },
  async excluirPessoa(id) {
    const r = await sb().from('rv_pessoas').delete().eq('id', id);
    if (r.error?.code === '23503') throw new ErroDados('Esta pessoa está ligada a uma locação ou assinatura e não pode ser excluída.');
    ok(r, 'excluir a pessoa');
  },

  // ---------- vistorias ----------
  async vistorias(escopo) {
    const r = apenasGestor(escopo)
      ? await sb().rpc('rv_vistorias', { busca: '', filtro_tipo: null, filtro_situacao: null, limite: 500 })
      : await sb().rpc('rv_imob_vistorias', { p_imob_id: escopo!.imobId, busca: '', limite: 500 });
    return lista(r as R<LinhaRvVistoria[]>, 'ler as vistorias').map(deRvVistoria);
  },
  async revisao(id, escopo) {
    const gestor = apenasGestor(escopo);
    // Tabelas só do gestor (rv_refazer, rv_links, rv_ia_*) não são lidas pela imobiliária.
    const [v, fotos, rev, cor, ref, links, assin, achados, execs, conts, pend, revChaves] = await Promise.all([
      sb().from('app_vistorias').select('id,tipo,status,endereco,vistoriador_email,agenda_id,entrada_id,total_fotos,fotos_confirmadas,atualizado_em,criado_em,snapshot').eq('id', id).maybeSingle(),
      fotosDaVistoria(id),
      sb().from('rv_revisoes').select('vistoria_id,situacao,revisor_email,liberada_em,obs,ia_em,codigo_rv,imob_id,data_laudo,medidores_posicao').eq('vistoria_id', id).maybeSingle(),
      sb().from('rv_correcoes').select('*').eq('vistoria_id', id).order('em'),
      gestor ? sb().from('rv_refazer').select('*').eq('vistoria_id', id).order('em') : vazio<Refazer>(),
      gestor
        ? sb().from('rv_links').select('*').eq('vistoria_id', id).is('link_mae', null).order('criado_em', { ascending: false })
        : sb().rpc('rv_imob_links', { vistoria_id: id }),
      sb().from('rv_assinaturas').select('id,nome,documento,papel,aceite_em,hash_snapshot').eq('vistoria_id', id).order('aceite_em'),
      gestor ? sb().from('rv_ia_achados').select('*').eq('vistoria_id', id).is('substituido_em', null).order('criado_em') : vazio<LinhaAchado>(),
      gestor ? sb().from('rv_ia_execucoes').select('item_id,situacao,em,iniciado_em,erro').eq('vistoria_id', id).is('substituido_em', null) : vazio<LinhaExec>(),
      sb().from('rv_contestacoes').select('*').eq('vistoria_id', id).order('criado_em', { ascending: false }),
      gestor ? sb().rpc('rv_ia_pendentes', { vistoria_id: id }) : Promise.resolve({ data: null, error: null }),
      // Chaves corrigidas no painel (chaves_do_laudo.sql). Lida à parte: se a coluna ainda não existir, a tela abre igual.
      gestor ? sb().from('rv_revisoes').select('chaves').eq('vistoria_id', id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    type LinhaV = { id: string; tipo: string; status: string; endereco: string; vistoriador_email: string; agenda_id: string | null; entrada_id: string | null; total_fotos: number; fotos_confirmadas: number; atualizado_em: string; criado_em: string; snapshot: { vistoria?: Record<string, unknown> } | null };
    const linha = ok(v, 'ler a vistoria') as LinhaV | null;
    if (!linha) throw new ErroDados('Vistoria não encontrada (ou sem acesso).');
    // Sem linha em rv_revisoes = ainda não concluída no app.
    const revisao: Revisao = (ok(rev, 'ler a revisão') as Revisao | null) ?? {
      vistoria_id: id, situacao: 'em_revisao', revisor_email: null, liberada_em: null, obs: null,
    };
    if (!revChaves.error) revisao.chaves = (revChaves.data as { chaves?: Revisao['chaves'] } | null)?.chaves ?? null;
    const correcoes = lista(cor, 'ler as correções') as Correcao[];

    // Saída: traz a entrada para comparar lado a lado.
    let entrada: { id: string; snapshot: unknown; fotosServidor: FotoServidor[] } | undefined;
    const entradaId = linha.entrada_id || (linha.snapshot?.vistoria?.entrada_id as string | undefined);
    if (entradaId && /^[0-9a-f-]{36}$/i.test(entradaId)) {
      const [ev, ef] = await Promise.all([
        sb().from('app_vistorias').select('id,snapshot').eq('id', entradaId).maybeSingle(),
        fotosDaVistoria(entradaId),
      ]);
      if (ev.data) entrada = { id: entradaId, snapshot: (ev.data as { snapshot: unknown }).snapshot, fotosServidor: (ef.data ?? []) as FotoServidor[] };
    }

    // Código RV: rv_revisoes.codigo_rv; imobiliária: rv_revisoes.imob_id → rv_imobiliarias.
    const [nomes, imobs] = await Promise.all([
      gestor ? real.membros().then((ms) => new Map(ms.map((m) => [m.email.toLowerCase(), m.nome])), () => new Map<string, string>()) : Promise.resolve(new Map<string, string>()),
      revisao.imob_id ? real.imobiliarias().catch(() => [] as Imobiliaria[]) : Promise.resolve([] as Imobiliaria[]),
    ]);
    const sv = linha.snapshot?.vistoria ?? {};
    const resumo: VistoriaResumo = {
      id, tipo: linha.tipo, status: linha.status, endereco: linha.endereco, vistoriador_email: linha.vistoriador_email,
      vistoriador_nome: nomes.get(linha.vistoriador_email?.toLowerCase()) || (sv.vistoriador as string) || linha.vistoriador_email,
      agenda_id: linha.agenda_id, data: (sv.inicio as string) || (sv.agendada_para as string) || linha.criado_em,
      total_fotos: linha.total_fotos, fotos_confirmadas: linha.fotos_confirmadas, atualizado_em: linha.atualizado_em,
      situacao: revisao.situacao, concluida: ['finalizadaAguardandoEnvio', 'enviada'].includes(linha.status), revisor_email: revisao.revisor_email, liberada_em: revisao.liberada_em, ia_em: revisao.ia_em ?? null,
      liberada_pela_ia: revisao.revisor_email === 'IA' && revisao.situacao !== 'em_revisao',
      codigo_rv: revisao.codigo_rv ?? null, imob_id: revisao.imob_id ?? null, imobiliaria: imobs.find((i) => i.id === revisao.imob_id)?.nome ?? null,
    };

    const cs = lista(conts, 'ler as contestações') as (Omit<ContestacaoResumo, 'endereco' | 'total' | 'respondidos'> & { criado_em: string })[];
    const contagem = await contarApontamentos(cs.map((c) => c.id));
    const contestacoes = cs.map((c) => ({ ...c, endereco: linha.endereco, total: contagem.get(c.id)?.t ?? 0, respondidos: contagem.get(c.id)?.r ?? 0 }));

    // Laudo já assinado: o código atual do laudo diz se alguém assinou uma versão anterior (rv_hash_laudo pode não estar
    // liberada para o painel — aí fica sem a comparação).
    const assinaturas = lista(assin, 'ler as assinaturas') as Assinatura[];
    const hashLaudo = assinaturas.some((a) => a.hash_snapshot)
      ? await sb().rpc('rv_hash_laudo', { p_vistoria_id: id }).then((h) => (h.error || typeof h.data !== 'string' ? null : h.data), () => null)
      : null;
    const linksLidos = gestor
      ? (lista(links as R<LinkExterno[]>, 'ler os links'))
      : (lista(links as R<Omit<LinkExterno, 'token' | 'vistoria_id' | 'criado_por'>[]>, 'ler os links')).map((l) => ({ ...l, token: '', vistoria_id: id, criado_por: null }));
    const laudo = montarLaudo(id, linha.snapshot, { fotosServidor: ok(fotos, 'ler as fotos') as FotoServidor[], correcoes, vistoriador: resumo.vistoriador_nome, entrada });
    // Saída montada pelo PDF (sem entrada no sistema): fotos da ENTRADA vindas do ZIP da Guess, pelo nome do ambiente e
    // do item (igual ao laudo e ao app), para comparar lado a lado na revisão (Tiago, 27/11/2026).
    if (!entrada && linha.tipo === 'saida' && linha.agenda_id && gestor) {
      try {
        const ag = await sb().from('portal_agenda').select('entrada_fotos').eq('id', linha.agenda_id).maybeSingle();
        const idx = (ag.data as { entrada_fotos?: IndiceZip | null } | null)?.entrada_fotos;
        if (idx?.ambientes?.length) {
          const mapa = fotosZipPorItem(idx, laudo.ambientes.map((a) => ({ nome: a.nome, itens: a.itens.map((i) => ({ id: i.id, nome: i.nome, numero: i.numero, subitem: i.subitem })) })));
          const caminhos = [...mapa.values()].flat().map((f) => f.caminho);
          const urls = new Map<string, string>();
          for (let k = 0; k < caminhos.length; k += 500) {
            const u = await sb().storage.from('rescisoes').createSignedUrls(caminhos.slice(k, k + 500), 3600);
            for (const x of u.data ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl);
          }
          for (const a of laudo.ambientes) for (const i of a.itens) {
            const fz = mapa.get(i.id);
            if (!fz?.length) continue;
            const fotosEnt: FotoLaudo[] = fz.map((f) => ({ id: f.caminho, caminho: f.caminho, midia: 'foto', confirmada: true, url: urls.get(f.caminho), mini: urls.get(f.caminho), legenda: 'Entrada (ZIP)' }));
            i.entrada = { texto: i.entrada?.texto ?? '', fotos: fotosEnt, numero: i.entrada?.numero };
          }
        }
      } catch { /* sem as fotos do ZIP: a revisão abre igual */ }
    }
    return {
      resumo,
      laudo,
      revisao,
      correcoes,
      refazer: lista(ref as R<Refazer[]>, 'ler os pedidos para refazer'),
      links: linksLidos,
      assinaturas,
      hashLaudo,
      achados: lista(achados as R<LinhaAchado[]>, 'ler os achados da IA').map(deAchado),
      execucoes: lista(execs as R<LinhaExec[]>, 'ler as execuções da IA').map(deExecucao),
      contestacoes,
      iaPendentes: gestor ? (ok(pend as R<IaPendentes>, 'ler o andamento da IA') ?? null) : null,
      classificacoes: gestor && linha.tipo === 'saida'
        ? await sb().rpc('rv_classificacoes_lista', { p_vistoria: id }).then((r) => {
          const m: Record<string, ClassificacaoConferida> = {};
          for (const c of ((r.data ?? []) as (ClassificacaoConferida & { item_id: string })[])) m[c.item_id] = c;
          return m;
        }, () => ({}))
        : undefined,
    };
  },
  async vistoriaBasica(id) {
    const [v, rev] = await Promise.all([
      sb().from('app_vistorias').select('tipo,endereco').eq('id', id).maybeSingle(),
      sb().from('rv_revisoes').select('situacao,codigo_rv').eq('vistoria_id', id).maybeSingle(),
    ]);
    const l = ok(v, 'ler a vistoria') as { tipo: string; endereco: string } | null;
    if (!l) throw new ErroDados('Vistoria não encontrada (ou sem acesso).');
    const r = ok(rev, 'ler a revisão') as { situacao: SituacaoRevisao; codigo_rv: string | null } | null;
    return { tipo: l.tipo, endereco: l.endereco, codigo_rv: r?.codigo_rv ?? null, situacao: r?.situacao ?? 'em_revisao' };
  },
  async ajustarMidia(vistoriaId, acao, fotoId, motivo) {
    ok(await sb().rpc('rv_midia_painel', { p_vistoria: vistoriaId, p_acao: acao, p_foto: fotoId, p_motivo: motivo || null }), 'ajustar a foto');
  },
  async criarVistoriaWeb(agendaId) {
    return ok(await sb().rpc('rv_vistoria_web_criar', { p_agenda: agendaId }) as R<{ id: string; nova: boolean }>, 'criar a vistoria');
  },
  async salvarAmbientePainel(vistoriaId, ambiente) {
    return ok(await sb().rpc('rv_ambiente_painel_salvar', { p_vistoria: vistoriaId, p_ambiente: ambiente }) as R<{ id: string }>, 'gravar o ambiente');
  },
  async renomearAmbiente(vistoriaId, ambienteId, nome) {
    ok(await sb().rpc('rv_renomear_ambiente', { p_vistoria: vistoriaId, p_ambiente: ambienteId, p_nome: nome }), 'mudar o nome do ambiente');
  },
  async excluirAmbientePainel(vistoriaId, ambienteId) {
    ok(await sb().rpc('rv_ambiente_painel_excluir', { p_vistoria: vistoriaId, p_id: ambienteId }), 'excluir o ambiente');
  },
  async incluirMidia(vistoriaId, itemId, arquivo, motivo, opcoes) {
    const { prepararMidia } = await import('./midiaPainel');
    const m = await prepararMidia(arquivo, opcoes);
    opcoes?.progresso?.('Enviando…');
    const id = crypto.randomUUID();
    const caminho = `${vistoriaId}/painel/${id}.${m.midia === 'video' ? 'mp4' : 'jpg'}`;
    const st = sb().storage.from('vistorias');
    const up = await st.upload(caminho, m.arquivo, { contentType: m.midia === 'video' ? 'video/mp4' : 'image/jpeg', upsert: false });
    if (up.error) throw new Error(`Não foi possível enviar o arquivo: ${up.error.message}`);
    // miniatura da foto, ou o poster do vídeo (`{id}.mini.jpg`, ao lado do .mp4): a grade e o laudo mostram ela
    if (m.mini) await st.upload(caminho.replace(/\.[^./]+$/, '.mini.jpg'), m.mini, { contentType: 'image/jpeg', upsert: false });
    // versão da IA (~1024 px): a NOVA lê ela; falhou, a NOVA usa a original
    if (m.ia) await st.upload(caminho.replace(/\.[^./]+$/, '.ia.jpg'), m.ia, { contentType: 'image/jpeg', upsert: false }).catch(() => undefined);
    ok(await sb().rpc('rv_midia_painel', {
      p_vistoria: vistoriaId, p_acao: 'adicionar', p_foto: id, p_item: itemId, p_midia: m.midia, p_caminho: caminho,
      p_sha256: m.sha256, p_duracao_ms: m.duracaoMs ?? null, p_motivo: motivo || null,
    }), 'incluir a foto');
  },
  async urlVideo(caminho) {
    const { data, error } = await sb().storage.from('vistorias').createSignedUrl(caminho, 3600);
    if (error || !data?.signedUrl) throw new ErroDados('Não foi possível abrir o vídeo agora. Tente de novo.');
    return data.signedUrl;
  },
  async urlsFotos(caminhos) {
    // Falha aqui não pode ficar só no console: a tela da revisão avisa e oferece carregar de novo.
    const { urls, falhou } = await urlsAssinadas('vistorias', caminhos);
    if (falhou) throw new ErroDados('Não foi possível carregar as fotos agora.');
    return urls;
  },
  async corrigirTexto(c) {
    ok(await sb().from('rv_correcoes').insert({ ...c, origem: 'manual', situacao: 'aplicada', tipo: 'escrita' }), 'gravar a correção');
  },
  async substituirTextos(vistoriaId, trocas) {
    const r = ok(await sb().rpc('rv_substituir_textos', { p_vistoria: vistoriaId, p_trocas: trocas }), 'trocar os textos') as ResultadoTroca | null;
    return { ids: r?.ids ?? [], substituidas: r?.substituidas ?? [], itens: r?.itens ?? 0 };
  },
  async desfazerSubstituicao(vistoriaId, r) {
    const n = ok(await sb().rpc('rv_desfazer_substituicao', { p_vistoria: vistoriaId, p_ids: r.ids, p_restaurar: r.substituidas }), 'desfazer a troca');
    return Number(n) || 0;
  },
  async dicionarioRenova() {
    const r = await sb().from('rv_dicionario').select('palavra').limit(5000);
    return lista(r as R<{ palavra: string }[]>, 'ler o dicionário').map((x) => x.palavra);
  },
  async incluirNoDicionario(palavra) {
    const p = palavra.normalize('NFC').trim().toLowerCase();
    if (!p) return;
    const r = await sb().from('rv_dicionario').upsert({ palavra: p }, { onConflict: 'palavra', ignoreDuplicates: true });
    ok(r, 'incluir no dicionário');
  },
  async pedirRefazer(r) {
    ok(await sb().from('rv_refazer').insert({ ...r, situacao: 'pendente' }), 'pedir para refazer');
  },
  async cancelarRefazer(id) {
    ok(await sb().from('rv_refazer').update({ situacao: 'cancelado' }).eq('id', id), 'cancelar o pedido');
  },
  async bloqueiosLiberacao(vistoriaId) {
    return ok(await sb().rpc('rv_bloqueios_liberacao', { vistoria_id: vistoriaId }), 'conferir a liberação') as BloqueiosLiberacao;
  },
  async liberar(vistoriaId) {
    const r = await sb().rpc('rv_liberar', { vistoria_id: vistoriaId });
    if (r.error?.code === 'P0001' && r.error.details) {
      // Os bloqueios vêm em error.details (JSON) — mostra a lista em vez do texto corrido.
      try {
        const bs = JSON.parse(r.error.details) as Bloqueio[];
        if (Array.isArray(bs) && bs.length) throw new ErroDados(`Não é possível liberar: ${bs.map((b) => b.mensagem).join(' ')}`);
      } catch (e) {
        if (e instanceof ErroDados) throw e;
      }
    }
    ok(r, 'liberar a vistoria');
    // O PDF oficial é gerado pelo próprio servidor ao liberar (laudo_pregerado.sql): "Baixar PDF" sai na hora.
  },
  async definirSituacao(vistoriaId, situacao) {
    ok(await sb().rpc('rv_definir_situacao', { vistoria_id: vistoriaId, situacao }), 'mudar a situação da vistoria');
  },
  async criarLink(n: NovoLink) {
    return ok(await sb().rpc('rv_criar_link', { tipo: n.tipo, papel: n.papel, vistoria_id: n.vistoria_id, pessoa_id: n.pessoa_id ?? null, dias: n.dias }), 'criar o link') as LinkExterno;
  },
  async cancelarLink(id) {
    ok(await sb().rpc('rv_cancelar_link', { link_id: id }), 'cancelar o link');
  },
  async refazerLink(id, dias) {
    return ok(await sb().rpc('rv_refazer_link', { link_id: id, dias }), 'refazer o link') as LinkExterno;
  },
  async reiniciarContestacao(linkId, dias, motivo) {
    return ok(await sb().rpc('rv_reiniciar_contestacao', { p_link: linkId, p_dias: dias, p_motivo: motivo || null }), 'reiniciar a contestação') as { expira_em: string; apontamentos_limpos: number; reinicios: number };
  },
  async partesVistoria(vistoriaId) {
    const r = await sb().rpc('rv_vistoria_partes', { p_vistoria_id: vistoriaId });
    if (r.error && semFuncao(r.error)) return null;
    const d = ok(r, 'ler as partes do contrato') as PartesVistoria | null;
    return { partes: Array.isArray(d?.partes) ? d!.partes : [], origem: d?.origem ?? 'nenhuma' };
  },
  async razoesImobiliaria(alvo) {
    if (!alvo.vistoriaId && !alvo.imobId) return [];
    const x = await sb().rpc('rv_razoes_imobiliaria', { p_vistoria: alvo.vistoriaId ?? null, p_imob: alvo.imobId ?? null });
    return x.error || !Array.isArray(x.data) ? [] : (x.data as { nome: string; cnpj: string; papel?: string }[]);
  },
  async salvarPartesVistoria(vistoriaId, partes) {
    const r = await sb().rpc('rv_vistoria_partes_salvar', { p_vistoria_id: vistoriaId, p_partes: partes });
    if (r.error && semFuncao(r.error)) throw new ErroDados('O servidor ainda não guarda as partes do laudo. Gere o laudo sem elas ou tente mais tarde.');
    return (ok(r, 'salvar as partes do contrato') as Parte[] | null) ?? [];
  },
  async assinaturas(vistoriaId) {
    return lista(await sb().from('rv_assinaturas').select('id,nome,documento,papel,aceite_em,hash_snapshot').eq('vistoria_id', vistoriaId), 'ler as assinaturas') as Assinatura[];
  },

  // ---------- IA ----------
  async iaRevisarGeral(vistoriaId) {
    await painelIa({ acao: 'revisar_geral', vistoria_id: vistoriaId });
  },
  async iaDescreverItem(vistoriaId, itemId) {
    const j = (await painelIa({ acao: 'descrever_item', vistoria_id: vistoriaId, item_id: itemId })) as { texto?: string; avisos?: string[]; cor_locador?: string | null } | null;
    if (!j?.texto) throw new ErroDados('A IA não conseguiu descrever este item agora.');
    return { texto: j.texto, avisos: j.avisos ?? [], cor_locador: j.cor_locador ?? null };
  },
  async iaRevisarItem(vistoriaId, itemId, forcar) {
    await painelIa({ acao: 'revisar_item', vistoria_id: vistoriaId, item_id: itemId, ...(forcar ? { forcar: true } : {}) });
  },
  async classificarItem(vistoriaId, itemId, classificacao, obs) {
    ok(await sb().rpc('rv_classificar_item', { p_vistoria: vistoriaId, p_item: itemId, p_classificacao: classificacao, p_obs: obs ?? null }), 'gravar a classificação');
  },
  async decidirCorrecao(id, situacao) {
    ok(await sb().from('rv_correcoes').update({ situacao }).eq('id', id), 'gravar a decisão');
  },
  async aceitarCorrecoesIa(vistoriaId) {
    const r = await sb().from('rv_correcoes').update({ situacao: 'aceita' })
      .eq('vistoria_id', vistoriaId).eq('origem', 'ia').eq('situacao', 'aplicada').select('id');
    return (ok(r, 'aceitar as correções da IA') as { id: string }[] | null)?.length ?? 0;
  },
  async decidirAchado(id, situacao, justificativa) {
    ok(await sb().from('rv_ia_achados').update({ situacao, justificativa: justificativa?.trim() || null }).eq('id', id), 'gravar o achado');
  },

  // ---------- contestações ----------
  async contestacoes() {
    const cs = lista(await sb().from('rv_contestacoes').select('*').not('enviada_em', 'is', null).order('enviada_em', { ascending: false }).limit(300), 'ler as contestações') as ContestacaoResumo[];
    if (!cs.length) return [];
    const [contagem, vs] = await Promise.all([
      contarApontamentos(cs.map((c) => c.id)),
      sb().from('app_vistorias').select('id,endereco').in('id', [...new Set(cs.map((c) => c.vistoria_id))]),
    ]);
    const end = new Map(((vs.data ?? []) as { id: string; endereco: string }[]).map((v) => [v.id, v.endereco]));
    return cs.map((c) => ({ ...c, endereco: end.get(c.vistoria_id) ?? '', total: contagem.get(c.id)?.t ?? 0, respondidos: contagem.get(c.id)?.r ?? 0 }));
  },
  async editarApontamento(id, texto, motivo) {
    const r = await sb().rpc('rv_editar_apontamento', { p_id: id, p_texto: texto, p_motivo: motivo });
    if (r.error && semFuncao(r.error)) throw new ErroDados('O servidor ainda não permite editar o texto da contestação (falta rodar o SQL contestacao_editar_texto.sql).');
    return (ok(r, 'editar o texto da contestação') as { mudou: boolean } | null) ?? { mudou: false };
  },
  async contestacoesQuadro(escopo) {
    const cs = lista(await sb().from('rv_contestacoes').select('*').not('enviada_em', 'is', null).order('enviada_em', { ascending: false }).limit(500), 'ler as contestações') as (ContestacaoResumo & { link_id: string | null })[];
    if (!cs.length) return [];
    const vids = [...new Set(cs.map((c) => c.vistoria_id))];
    const links = [...new Set(cs.map((c) => c.link_id).filter((x): x is string => !!x))];
    const [aps, vs, revs, lks, imobs] = await Promise.all([
      sb().from('rv_apontamentos').select('*').in('contestacao_id', cs.map((c) => c.id)).is('substituido_em', null).order('criado_em'),
      sb().from('app_vistorias').select('id,endereco').in('id', vids),
      sb().from('rv_revisoes').select('vistoria_id,codigo_rv,imob_id').in('vistoria_id', vids),
      links.length ? sb().from('rv_links').select('id,expira_em').in('id', links) : Promise.resolve({ data: [] }),
      real.imobiliarias().catch(() => [] as Imobiliaria[]),
    ]);
    const end = new Map(((vs.data ?? []) as { id: string; endereco: string }[]).map((v) => [v.id, v.endereco]));
    const rev = new Map(((revs.data ?? []) as { vistoria_id: string; codigo_rv: string | null; imob_id: string | null }[]).map((r) => [r.vistoria_id, r]));
    const prazo = new Map(((lks.data ?? []) as { id: string; expira_em: string | null }[]).map((l) => [l.id, l.expira_em]));
    const nomeImob = new Map(imobs.map((i) => [i.id, i.nome]));
    const porC = new Map<string, ContestacaoQuadro['itens']>();
    for (const a of (aps.data ?? []) as { id: string; contestacao_id: string; ambiente: string | null; item: string | null; texto: string; resposta_situacao: string | null; texto_editado_em?: string | null }[]) {
      const l = porC.get(a.contestacao_id) ?? [];
      l.push({ id: a.id, ambiente: a.ambiente, item: a.item, texto: a.texto ?? '', respondido: !!a.resposta_situacao, editado: !!a.texto_editado_em });
      porC.set(a.contestacao_id, l);
    }
    return cs
      .map((c) => {
        const r = rev.get(c.vistoria_id);
        const itens = porC.get(c.id) ?? [];
        return {
          ...c, endereco: end.get(c.vistoria_id) ?? '', total: itens.length, respondidos: itens.filter((i) => i.respondido).length,
          codigo_rv: r?.codigo_rv ?? null, imob_id: r?.imob_id ?? null, imobiliaria: (r?.imob_id && nomeImob.get(r.imob_id)) || null,
          prazo: (c.link_id && prazo.get(c.link_id)) || null, itens,
        };
      })
      .filter((c) => !escopo?.imobId || c.imob_id === escopo.imobId);
  },
  async sugerirRespostaContestacao(vistoriaId, apontamentoId) {
    const j = await painelIa({ acao: 'sugerir_contestacao', vistoria_id: vistoriaId, apontamento_id: apontamentoId }) as { sugestao?: SugestaoContestacao } | null;
    if (!j?.sugestao) throw new ErroDados('A IA não devolveu uma sugestão. Tente de novo.');
    return j.sugestao;
  },
  async contestacao(id) {
    const c = ok(await sb().from('rv_contestacoes').select('*').eq('id', id).maybeSingle(), 'ler a contestação') as ContestacaoResumo | null;
    if (!c) throw new ErroDados('Contestação não encontrada.');
    const [aps, v, cor, fotos, rev, ident] = await Promise.all([
      sb().from('rv_apontamentos').select('*').eq('contestacao_id', id).is('substituido_em', null).order('criado_em'),
      sb().from('app_vistorias').select('id,endereco,snapshot').eq('id', c.vistoria_id).maybeSingle(),
      sb().from('rv_correcoes').select('*').eq('vistoria_id', c.vistoria_id).order('em'),
      fotosDaVistoria(c.vistoria_id),
      sb().from('rv_revisoes').select('imovel_id').eq('vistoria_id', c.vistoria_id).maybeSingle(),
      sb().from('rv_contestacao_identidade').select('cpf,email').eq('contestacao_id', id).maybeSingle(),
    ]);
    const apontamentos = ok(aps, 'ler os apontamentos') as Apontamento[];
    // histórico das edições do texto (só a equipe Renova lê; sem a tabela ainda, segue sem)
    if (apontamentos.length) {
      const ed = await sb().from('rv_apontamentos_edicoes').select('apontamento_id,texto_antes,texto_depois,motivo,por,em')
        .in('apontamento_id', apontamentos.map((a) => a.id)).order('em');
      for (const e of (ed.error ? [] : ed.data ?? []) as (NonNullable<Apontamento['edicoes']>[number] & { apontamento_id: string })[]) {
        const a = apontamentos.find((x) => x.id === e.apontamento_id);
        if (a) (a.edicoes ??= []).push(e);
      }
    }
    const { urls } = await urlsAssinadas('contestacoes', apontamentos.flatMap((a) => a.fotos ?? []));
    for (const a of apontamentos) a.fotosUrl = (a.fotos ?? []).map((f) => urls[f]).filter(Boolean);
    const vist = v.data as { endereco: string; snapshot: unknown } | null;
    return {
      ...c, endereco: vist?.endereco ?? '', total: apontamentos.length, respondidos: apontamentos.filter((a) => a.resposta_situacao).length, apontamentos,
      laudo: vist ? montarLaudo(c.vistoria_id, vist.snapshot, { correcoes: lista(cor, 'ler correções') as Correcao[], fotosServidor: (fotos.data ?? []) as FotoServidor[] }) : null,
      imovel_id: (rev.data as { imovel_id: string | null } | null)?.imovel_id ?? null,
      identidade: (ident.data as { cpf: string; email: string } | null) ?? null,
    };
  },
  async responderApontamento(id, situacao, resposta, extra) {
    // "Procede" sem texto corrigido (13/11/2026): só grava a resposta, o laudo fica como está. A v2 exige o texto
    // quando a resposta é 'corrigido', então esse caso vai pela função base, que só grava a resposta.
    if (situacao === 'corrigido' && !extra?.textoCorrigido?.trim()) {
      ok(await sb().rpc('rv_responder_apontamento', { apontamento_id: id, resposta_situacao: situacao, resposta }), 'gravar a resposta');
      return;
    }
    // v2 (backend/supabase/sql/contestacao_resposta_v2.sql): corrige o laudo / abre o refazer e grava a resposta.
    const v2 = await sb().rpc('rv_responder_apontamento_v2', {
      p_apontamento_id: id, p_resposta_situacao: situacao, p_resposta: resposta || null, p_texto_corrigido: extra?.textoCorrigido?.trim() || null,
    });
    if (!v2.error || (v2.error.code !== 'PGRST202' && v2.error.code !== '42883')) {
      ok(v2, 'gravar a resposta');
      return;
    }
    // Servidor ainda sem a v2: faz aqui o que a resposta promete e depois grava a resposta pela função antiga.
    if (extra && situacao === 'corrigido' && extra.item_id) {
      const novo = extra.textoCorrigido!.trim();
      if (novo !== (extra.texto_atual ?? '').trim()) {
        await real.corrigirTexto({ vistoria_id: extra.vistoria_id, item_id: extra.item_id, ambiente: extra.ambiente, item: extra.item, texto_original: extra.texto_atual ?? '', texto_corrigido: novo });
      }
    }
    if (extra && situacao === 'revistoria' && extra.ambiente_id) {
      await real.pedirRefazer({ vistoria_id: extra.vistoria_id, ambiente_id: extra.ambiente_id, item_id: extra.item_id, motivo: `Contestação: ${resposta || 'conferir no local'}`.slice(0, 2000) });
    }
    ok(await sb().rpc('rv_responder_apontamento', { apontamento_id: id, resposta_situacao: situacao, resposta }), 'gravar a resposta');
  },

  // ---------- ajustes ----------
  async ajustes() {
    // Liberação pela IA por imobiliária (rv_liberacao_auto_imobs → {todas, imobs:[{id,nome}]}, padrão desligada).
    // Servidor sem a função (PGRST202/42883): volta ao interruptor geral de rv_ajustes (padrão antigo: ligada).
    const [n, r] = await Promise.all([sb().rpc('rv_liberacao_auto_imobs'), sb().from('rv_ajustes').select('chave,valor')]);
    const linhas = lista(r as R<{ chave: string; valor: unknown }[]>, 'ler os ajustes');
    const medidores_no_inicio = linhas.find((l) => l.chave === 'medidores_no_inicio')?.valor !== false;
    if (!n.error) {
      const d = (n.data ?? {}) as { todas?: boolean; imobs?: { id: string; nome: string }[] };
      return { liberacao_automatica: d.todas === true, liberacao_imobs: Array.isArray(d.imobs) ? d.imobs : [], medidores_no_inicio };
    }
    if (n.error.code !== 'PGRST202' && n.error.code !== '42883') ok(n, 'ler a liberação automática');
    const v = linhas.find((l) => l.chave === 'liberacao_automatica')?.valor;
    return { liberacao_automatica: v !== false, liberacao_imobs: null, medidores_no_inicio };
  },
  async definirLiberacaoImobs(ids) {
    ok(await sb().rpc('rv_liberacao_auto_imobs_definir', { p_imobs: ids }), 'salvar as imobiliárias da liberação automática');
  },
  async salvarAjustes(a) {
    for (const [chave, valor] of Object.entries(a)) {
      ok(await sb().from('rv_ajustes').update({ valor }).eq('chave', chave), 'salvar o ajuste');
    }
  },

  // ---------- acessos das imobiliárias ----------
  async acessosImob(imobId) {
    return lista(await sb().rpc('rv_listar_acessos_imob', { p_imob_id: imobId }) as R<AcessoImob[]>, 'ler os acessos');
  },
  async criarAcessoImob(imobId, email, nome, senha) {
    const r = ok(await sb().rpc('rv_criar_acesso_imob', { p_imob_id: imobId, p_email: email.trim().toLowerCase(), p_nome: nome.trim(), p_senha: senha }), 'criar o acesso') as { resultado?: string } | null;
    return r?.resultado ?? 'criado';
  },
  async novaSenhaImob(imobId, acesso, senha) {
    // rv_criar_acesso_imob com e-mail já existente troca a senha (ver BACKEND.md).
    ok(await sb().rpc('rv_criar_acesso_imob', { p_imob_id: imobId, p_email: acesso.email, p_nome: acesso.nome, p_senha: senha }), 'trocar a senha');
  },
  async removerAcessoImob(imobId, userId) {
    // rv_remover_acesso_imob(p_user_id, p_imob_id): pode ainda não estar publicada no banco (PGRST202 / 42883 / 404).
    const r = await sb().rpc('rv_remover_acesso_imob', { p_user_id: userId, p_imob_id: imobId });
    if (r.error && (r.error.code === 'PGRST202' || r.error.code === '42883' || (r as { status?: number }).status === 404)) {
      throw new ErroDados('Remover acesso ainda não está disponível no servidor: o acesso continua ativo. Peça à equipe técnica para publicar a função de remover acesso. Gerar uma senha nova só troca a senha; não remove o acesso.');
    }
    ok(r, 'remover o acesso');
  },
};

/** Total e respondidos por contestação (só apontamentos vigentes: substituido_em is null). */
async function contarApontamentos(ids: string[]) {
  const contagem = new Map<string, { t: number; r: number }>();
  if (!ids.length) return contagem;
  const aps = lista(await sb().from('rv_apontamentos').select('contestacao_id,resposta_situacao').in('contestacao_id', ids).is('substituido_em', null), 'ler os apontamentos') as { contestacao_id: string; resposta_situacao: string | null }[];
  for (const a of aps) {
    const c = contagem.get(a.contestacao_id) ?? { t: 0, r: 0 };
    c.t++;
    if (a.resposta_situacao) c.r++;
    contagem.set(a.contestacao_id, c);
  }
  return contagem;
}

async function comPessoas(ls: Locacao[]): Promise<Locacao[]> {
  const ids = [...new Set(ls.flatMap((l) => [l.inquilino_id, l.locador_id]).filter(Boolean) as string[])];
  if (!ids.length) return ls;
  const ps = lista(await sb().from('rv_pessoas').select('id,nome,documento,email,whats').in('id', ids), 'ler as pessoas') as Pessoa[];
  const m = new Map(ps.map((p) => [p.id, p]));
  return ls.map((l) => ({ ...l, inquilino: l.inquilino_id ? m.get(l.inquilino_id) ?? null : null, locador: l.locador_id ? m.get(l.locador_id) ?? null : null }));
}
