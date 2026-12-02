// Monta o laudo (ambientes → itens → fotos) a partir de app_vistorias.snapshot.
// Formato: app/lib/dados/snapshot_vistoria.dart (exportarVistoria):
//   { versao, vistoria:{...}, ambientes:[{id,nome,complemento,observacao,ordem,...}],
//     itens:[{id,ambiente_id,nome,descricao,ordem,pai_id,subitem,classificacao,reparo,entrada_texto,...}],
//     medidores:[...], fotos:[{id,item_id,midia,oculta,storage_path,...}] }
import type { AmbienteLaudo, Correcao, FotoLaudo, ItemLaudo, Laudo, MedidorLaudo } from './tipos';

type Linha = Record<string, unknown>;

const txt = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

/** Mesmo caminho do app (caminhoNoServidor): `{vistoria}/{foto}.jpg|.mp4`. */
export const caminhoNoServidor = (vistoriaId: string, fotoId: string, video = false) =>
  `${vistoriaId}/${fotoId}.${video ? 'mp4' : 'jpg'}`;

/** Miniatura ao lado da foto (miniaturaNoServidor): `{vistoria}/{foto}.mini.jpg`. */
export const miniaturaNoServidor = (caminho: string) => caminho.replace(/\.[^./]+$/, '') + '.mini.jpg';

export interface FotoServidor {
  id: string;
  storage_path: string;
  confirmada: boolean;
  item_id?: string | null;
}

export function montarLaudo(
  vistoriaId: string,
  snapshot: unknown,
  opcoes: {
    fotosServidor?: FotoServidor[];
    correcoes?: Correcao[];
    vistoriador?: string;
    /** Saída: a vistoria de entrada, para mostrar entrada × saída lado a lado. */
    entrada?: { id: string; snapshot: unknown; fotosServidor?: FotoServidor[] };
  } = {},
): Laudo {
  const s = (snapshot ?? {}) as Linha;
  const v = (s.vistoria ?? {}) as Linha;
  const lista = (k: string) => (Array.isArray(s[k]) ? (s[k] as Linha[]) : []);

  const servidor = new Map((opcoes.fotosServidor ?? []).map((f) => [f.id, f]));
  const correcoesPorItem = new Map<string, Correcao[]>();
  for (const c of [...(opcoes.correcoes ?? [])].sort((a, b) => a.em.localeCompare(b.em))) {
    const l = correcoesPorItem.get(c.item_id) ?? [];
    l.push(c);
    correcoesPorItem.set(c.item_id, l);
  }
  const itensEntrada = new Map<string, ItemLaudo>();
  const leituraEntrada = new Map<string, string>();
  if (opcoes.entrada) {
    const le = montarLaudo(opcoes.entrada.id, opcoes.entrada.snapshot, { fotosServidor: opcoes.entrada.fotosServidor });
    for (const a of le.ambientes) for (const i of a.itens) itensEntrada.set(i.id, i);
    for (const m of le.medidores ?? []) if (!m.naoPossui && m.leitura) leituraEntrada.set(m.tipo, m.leitura);
  }

  // Fotos por item (sem as ocultas, na ordem de captura).
  const fotosPorItem = new Map<string, FotoLaudo[]>();
  const removidasPorItem = new Map<string, FotoLaudo[]>();
  let total = 0;
  let faltando = 0;
  for (const f of lista('fotos')) {
    const oculta = num(f.oculta) === 1 || f.oculta === true;
    const id = txt(f.id);
    const video = f.midia === 'video';
    const sv = servidor.get(id);
    const caminho = sv?.storage_path || txt(f.storage_path) || caminhoNoServidor(vistoriaId, id, video);
    const confirmada = sv ? sv.confirmada : servidor.size === 0 && !opcoes.fotosServidor;
    if (oculta) {
      // tirada do laudo pelo ADM master no painel: fica disponível para restaurar
      if (f.oculta_painel === true) {
        const l = removidasPorItem.get(txt(f.item_id)) ?? [];
        l.push({ id, caminho, midia: video ? 'video' : 'foto', confirmada });
        removidasPorItem.set(txt(f.item_id), l);
      }
      continue;
    }
    const foto: FotoLaudo = { id, caminho, midia: video ? 'video' : 'foto', confirmada, painel: f.origem === 'painel' || undefined, marcacao: txt(f.marcacao) || undefined };
    total++;
    if (!confirmada) faltando++;
    const itemId = txt(f.item_id);
    const l = fotosPorItem.get(itemId) ?? [];
    l.push(foto);
    fotosPorItem.set(itemId, l);
  }

  const ambientes = [...lista('ambientes')].sort((a, b) => num(a.ordem) - num(b.ordem) || txt(a.id).localeCompare(txt(b.id)));
  const itens = [...lista('itens')].sort((a, b) => num(a.ordem) - num(b.ordem) || txt(a.id).localeCompare(txt(b.id)));
  const ids = new Set(itens.map((i) => txt(i.id)));

  const paraItem = (i: Linha, numero: string): ItemLaudo => {
    const id = txt(i.id);
    const original = txt(i.descricao);
    const ef = textoEfetivo(original, correcoesPorItem.get(id) ?? []);
    const ent = itensEntrada.get(txt(i.entrada_item_id));
    return {
      id,
      numero,
      nome: txt(i.nome) || 'Item',
      texto: ef.texto,
      textoOriginal: ef.texto !== original ? original : undefined,
      correcaoIa: ef.ia,
      correcaoManual: ef.manual,
      sugestoes: ef.sugestoes,
      entrada: ent ? { texto: ent.texto, fotos: ent.fotos, numero: ent.numero } : txt(i.entrada_texto) ? { texto: txt(i.entrada_texto), fotos: [] } : undefined,
      entradaItemId: txt(i.entrada_item_id) || undefined,
      subitem: !!i.pai_id,
      painel: txt(i.origem) === 'painel' || undefined,
      porImob: i.por_imob === true || undefined,
      classificacao: txt(i.classificacao) || undefined,
      reparo: txt(i.reparo) || undefined,
      entradaTexto: txt(i.entrada_texto) || undefined,
      situacao: txt(i.situacao) || undefined,
      ficha: i.ficha ?? undefined,
      fotos: fotosPorItem.get(id) ?? [],
      fotosRemovidas: removidasPorItem.get(id),
    };
  };

  const resultado: AmbienteLaudo[] = ambientes.map((a, ai) => {
    const aid = txt(a.id);
    const doAmbiente = itens.filter((i) => txt(i.ambiente_id) === aid);
    const principais = doAmbiente.filter((i) => !i.pai_id || !ids.has(txt(i.pai_id)));
    const lista: ItemLaudo[] = [];
    principais.forEach((p, pi) => {
      const n = `${ai + 1}.${pi + 1}`;
      lista.push(paraItem(p, n));
      doAmbiente
        .filter((s2) => txt(s2.pai_id) === txt(p.id))
        .forEach((s2, si) => lista.push(paraItem(s2, `${n}.${si + 1}`)));
    });
    const nome = [txt(a.nome), txt(a.complemento)].filter(Boolean).join(' ');
    return { id: aid, numero: ai + 1, nome: nome || 'Ambiente', painel: txt(a.origem) === 'painel' || undefined, porImob: a.por_imob === true || undefined, tipo: txt(a.tipo) || undefined, observacao: txt(a.observacao) || undefined, itens: lista };
  });

  const medidores: MedidorLaudo[] = lista('medidores')
    .map((m) => {
      const tipo = txt(m.tipo);
      const itemId = `medidor:${vistoriaId}:${tipo}`;
      return {
        tipo,
        rotulo: ROTULO_MEDIDOR[tipo] ?? (tipo ? tipo[0].toUpperCase() + tipo.slice(1) : 'Medidor'),
        itemId,
        naoPossui: num(m.nao_possui) === 1 || m.nao_possui === true,
        ligado: m.ligado == null ? null : num(m.ligado) === 1 || m.ligado === true,
        numero: txt(m.numero),
        leitura: txt(m.leitura),
        semAcesso: num(m.sem_acesso) === 1 || m.sem_acesso === true || undefined,
        motivoSemAcesso: txt(m.motivo_sem_acesso) || undefined,
        painel: m.painel && typeof m.painel === 'object' ? { por: txt((m.painel as Record<string, unknown>).por), em: txt((m.painel as Record<string, unknown>).em), criado: (m.painel as Record<string, unknown>).criado === true } : undefined,
        leituraEntrada: leituraEntrada.get(tipo),
        fotos: fotosPorItem.get(itemId) ?? [],
        fotosRemovidas: removidasPorItem.get(itemId),
      };
    })
    .sort((a, b) => ORDEM_MEDIDOR.indexOf(a.tipo) - ORDEM_MEDIDOR.indexOf(b.tipo));

  return {
    medidores,
    fotosChaves: fotosPorItem.get(`chaves:${vistoriaId}`) ?? [],
    fotosChavesRemovidas: removidasPorItem.get(`chaves:${vistoriaId}`),
    cabecalho: {
      id: vistoriaId,
      tipo: txt(v.tipo) || 'entrada',
      endereco: txt(v.endereco),
      data: txt(v.inicio) || txt(v.agendada_para) || null,
      fim: txt(v.fim) || null,
      vistoriador: opcoes.vistoriador || txt(v.vistoriador),
      tipoImovel: txt(v.tipo_imovel) || undefined,
      metragem: v.metragem == null ? null : num(v.metragem),
      observacoes: txt(v.observacoes) || undefined,
      chaves: {
        com: v.com_chaves == null ? null : v.com_chaves === true || v.com_chaves === 1,
        quantidade: num(v.qtd_chaves) || 0,
        local: txt(v.local_chaves),
        motivo: txt(v.motivo_sem_chaves),
        fotos: ((snapshot as { fotos?: { item_id?: unknown }[] })?.fotos ?? []).filter((f) => txt(f?.item_id) === `chaves:${vistoriaId}`).length,
      },
    },
    ambientes: resultado,
    totalFotos: total,
    fotosFaltando: faltando,
  };
}

const ROTULO_MEDIDOR: Record<string, string> = { energia: 'Energia', agua: 'Água', gas: 'Gás' };
const ORDEM_MEDIDOR = ['energia', 'agua', 'gas'];

/**
 * Texto que vale para o item (BACKEND.md): a correção mais recente (por `em`) com situação
 * 'aplicada' ou 'aceita' — o texto_corrigido é o texto inteiro. Sem ela, o texto do app.
 * Desde 29/10/2026 a IA intervém: a correção dela (escrita e fato) já vem 'aplicada' e o revisor aceita ou desfaz
 * (fato não aceito bloqueia a liberação). 'sugerida' (modelo antigo) espera Aceitar/Rejeitar;
 * 'rejeitada', 'desfeita' e 'substituida' não contam.
 */
export function textoEfetivo(original: string, cs: Correcao[]) {
  const ordenadas = [...cs].sort((a, b) => a.em.localeCompare(b.em));
  const vigentes = ordenadas.filter((c) => ['aplicada', 'aceita'].includes(c.situacao ?? 'aplicada'));
  const v = vigentes[vigentes.length - 1];
  const sugestoes = ordenadas.filter((c) => c.situacao === 'sugerida');
  return {
    texto: v ? v.texto_corrigido : original,
    ia: v && v.origem === 'ia' ? v : undefined,
    manual: v && v.origem !== 'ia' ? v : undefined,
    sugestoes,
  };
}
