// Liberação: o banco decide (rv_bloqueios_liberacao / rv_liberar). Aqui só se monta a lista
// mostrada na tela e o que falta a IA revisar.
import type { AchadoIa, Bloqueio, BloqueiosLiberacao, Correcao, ExecucaoIa, IaPendentes, Laudo, Refazer } from './tipos';

export interface ItemChecklist {
  chave: string;
  ok: boolean;
  titulo: string;
  detalhe: string;
  /** false = só informativo, não impede liberar. */
  bloqueia: boolean;
}

export function itensDoLaudo(l: Laudo) {
  return l.ambientes.flatMap((a) => a.itens.map((i) => ({ ...i, ambiente: a.nome, ambienteId: a.id })));
}

export function execucaoConcluida(execs: ExecucaoIa[], itemId: string | null) {
  return execs.some((e) => e.item_id === itemId && e.situacao === 'concluida');
}

/** Itens (e a passada geral, item_id null) que ainda não têm execução da IA concluída. */
export function pendentesIa(l: Laudo, execs: ExecucaoIa[]): (string | null)[] {
  const p: (string | null)[] = [];
  if (!execucaoConcluida(execs, null)) p.push(null);
  for (const i of itensDoLaudo(l)) if (!execucaoConcluida(execs, i.id)) p.push(i.id);
  return p;
}

/** Lista do que falta a IA rodar, a partir de rv_ia_pendentes (null = revisão geral). Itens já rodando ficam de fora. */
export function pendentesDoBanco(p: IaPendentes): (string | null)[] {
  const rodando = new Set(p.rodando);
  const l: (string | null)[] = [];
  if (!p.geral_concluida && !rodando.has('')) l.push(null);
  for (const i of p.itens_pendentes) if (!rodando.has(i)) l.push(i);
  return l;
}

/**
 * Mesma regra de rv_bloqueios_liberacao, calculada com os dados da tela. Usada só no modo
 * demonstração; no painel real os bloqueios vêm do banco.
 */
export function bloqueiosLocais(r: { resumo: { concluida?: boolean }; laudo: Laudo; achados: AchadoIa[]; execucoes: ExecucaoIa[]; correcoes: Correcao[]; refazer: Refazer[] }): BloqueiosLiberacao {
  const b: Bloqueio[] = [];
  if (r.resumo.concluida === false) b.push({ codigo: 'nao_concluida', quantidade: 1, mensagem: 'A vistoria ainda não foi concluída no app.' });
  const abertos = r.achados.filter((a) => a.situacao === 'aberto' && (a.gravidade === 'alta' || a.gravidade === 'media')).length;
  if (abertos) b.push({ codigo: 'achados', quantidade: abertos, mensagem: `${abertos} achado(s) alto(s) ou médio(s) em aberto.` });
  const itens = itensDoLaudo(r.laudo).filter((i) => !execucaoConcluida(r.execucoes, i.id)).map((i) => i.id);
  if (itens.length) b.push({ codigo: 'ia_pendente', quantidade: itens.length, mensagem: `${itens.length} item(ns) ainda sem revisão da IA concluída.`, itens });
  if (!execucaoConcluida(r.execucoes, null)) b.push({ codigo: 'ia_geral_pendente', quantidade: 1, mensagem: 'Falta a revisão geral da IA (regras da vistoria inteira).' });
  const conf = r.correcoes.filter((c) => c.origem === 'ia' && c.tipo === 'fato' && c.situacao === 'aplicada').length;
  if (conf) b.push({ codigo: 'correcoes_ia', quantidade: conf, mensagem: `${conf} texto(s) corrigido(s) pela IA com mudança de informação para conferir (Aceitar ou Desfazer).` });
  const sug = r.correcoes.filter((c) => c.situacao === 'sugerida').length;
  if (sug) b.push({ codigo: 'sugestoes', quantidade: sug, mensagem: `${sug} sugestão(ões) da IA esperando Aceitar ou Rejeitar.` });
  const ref = r.refazer.filter((x) => x.situacao === 'pendente').length;
  if (ref) b.push({ codigo: 'refazer', quantidade: ref, mensagem: `${ref} pedido(s) para refazer pendente(s).` });
  return { pode: !b.length, bloqueios: b };
}

/** Checklist do modal Liberar: os itens que bloqueiam vêm de rv_bloqueios_liberacao; fotos e achados leves só informam. */
export function checklistLiberacao(r: { laudo: Laudo; achados: AchadoIa[] }, b: BloqueiosLiberacao): ItemChecklist[] {
  const usados = new Set<string>();
  const linha = (chave: string, titulo: string, codigos: string[], okDetalhe: string): ItemChecklist => {
    codigos.forEach((c) => usados.add(c));
    const bs = b.bloqueios.filter((x) => codigos.includes(x.codigo));
    return { chave, titulo, bloqueia: true, ok: !bs.length, detalhe: bs.length ? bs.map((x) => x.mensagem).join(' ') : okDetalhe };
  };
  const leves = r.achados.filter((a) => a.situacao === 'aberto' && a.gravidade === 'baixa');
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  const lista: ItemChecklist[] = [
    linha('nao_concluida', 'Vistoria concluída no app', ['nao_concluida'], 'O vistoriador já enviou a vistoria'),
    linha('ia', 'A IA revisou todos os itens e a vistoria inteira', ['ia_pendente', 'ia_geral_pendente'], 'Revisão da IA concluída'),
    linha('achados', 'Achados importantes resolvidos ou ignorados', ['achados'], 'Nenhum achado alto ou médio aberto'),
    linha('correcoes_ia', 'Textos corrigidos pela IA conferidos', ['correcoes_ia'], 'Nenhuma correção da IA para conferir'),
    linha('sugestoes', 'Sugestões de fato da IA decididas', ['sugestoes'], 'Nenhuma sugestão pendente'),
    linha('refazer', 'Pedidos para refazer concluídos', ['refazer'], 'Nenhum pedido pendente'),
    ...(b.bloqueios.some((x) => x.codigo === 'classificacao') || (r as { resumo?: { tipo?: string } }).resumo?.tipo === 'saida'
      ? [linha('classificacao', 'Alterações da saída conferidas com a entrada', ['classificacao'], 'Toda alteração com a classificação conferida')]
      : []),
  ];
  // Código novo que o painel ainda não conhece: mostra assim mesmo.
  for (const x of b.bloqueios) if (!usados.has(x.codigo)) lista.push({ chave: x.codigo, titulo: x.mensagem, detalhe: '', bloqueia: true, ok: false });
  lista.push(
    {
      chave: 'fotos', bloqueia: false, ok: r.laudo.fotosFaltando === 0,
      titulo: 'Todas as fotos chegaram ao servidor',
      detalhe: r.laudo.fotosFaltando ? `${plural(r.laudo.fotosFaltando, 'foto ainda não chegou', 'fotos ainda não chegaram')} (não impede liberar)` : `${r.laudo.totalFotos} fotos no servidor`,
    },
    {
      chave: 'leves', bloqueia: false, ok: leves.length === 0,
      titulo: 'Achados leves conferidos',
      detalhe: leves.length ? `${plural(leves.length, 'achado leve aberto', 'achados leves abertos')} (não impede liberar)` : 'Nenhum achado leve aberto',
    },
  );
  return lista;
}

export const podeLiberar = (b: BloqueiosLiberacao) => b.pode;
