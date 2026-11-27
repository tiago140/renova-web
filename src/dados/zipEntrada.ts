// ZIP de fotos da vistoria de entrada (padrão Guess/Facilita, Tiago 26/11/2026): o navegador abre o ZIP, sobe só as
// fotos (cada uma pequena; o ZIP inteiro pode passar do limite de upload) e grava um índice no agendamento:
// ambiente → item → fotos. O laudo da saída usa o índice para pôr as fotos da ENTRADA em cada item.
//
// Formato Guess: pastas "NN_AMBIENTE" (00_MEDIDORES, 01_FRENTE_DO_IMOVEL…), arquivos "AA-II[-SS]-ITEM_NN.JPEG"
// (AA-II = nº do item no laudo da Guess: 4-02-01 = 4.2.1) e um JSON com a data de cada foto (vistoriafotos[].arquivoZip).
// Outro formato: a pasta vira o ambiente e o começo do nome do arquivo vira o item.

export interface FotoZip { caminho: string; arquivo: string; data: string | null }
export interface ItemZip { numero: string; nome: string; fotos: FotoZip[] }
export interface AmbienteZip { numero: number; nome: string; itens: ItemZip[] }
export interface IndiceZip {
  origem: 'guess' | 'pastas';
  arquivo: string;
  pasta: string;
  total: number;
  ambientes: AmbienteZip[];
  medidores: Record<string, FotoZip[]>;
  leituras?: Record<string, string>;
  enviado_em: string;
}

const legivel = (s: string) => s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

/** "21/11/2026 09:55:35" → ISO (horário de Brasília). */
function dataGuess(s: unknown): string | null {
  const m = String(s ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? '00'}-03:00` : null;
}

export interface ArquivoZip { nome: string; dados: Uint8Array }

/** Monta o índice a partir dos nomes (sem subir nada). `caminhoDe` diz onde cada foto vai ficar no Storage. */
export function indiceDoZip(arquivos: ArquivoZip[], nomeZip: string, pasta: string, caminhoDe: (nome: string) => string): IndiceZip {
  const json = arquivos.find((a) => /\.json$/i.test(a.nome));
  let datas = new Map<string, string | null>();
  let leituras: Record<string, string> | undefined;
  let guess = false;
  if (json) {
    try {
      const j = JSON.parse(new TextDecoder().decode(json.dados));
      if (Array.isArray(j?.vistoriafotos)) {
        guess = true;
        datas = new Map(j.vistoriafotos.map((f: { arquivoZip?: string; dataCriacao?: string }) => [String(f.arquivoZip ?? ''), dataGuess(f.dataCriacao)]));
        leituras = {};
        for (const k of ['medidorenergia', 'leituraenergia', 'medidoragua', 'leituraagua', 'medidorgas', 'leituragas']) {
          if (j[k]) leituras[k] = String(j[k]);
        }
      }
    } catch { /* JSON ilegível: segue só pelos nomes */ }
  }
  const ambientes = new Map<string, AmbienteZip>();
  const medidores: Record<string, FotoZip[]> = {};
  let total = 0;
  for (const a of arquivos) {
    if (!/\.(jpe?g)$/i.test(a.nome)) continue;
    const partes = a.nome.split('/').filter(Boolean);
    if (partes.length < 2) continue;
    const dir = partes[partes.length - 2];
    const arq = partes[partes.length - 1];
    const base = arq.replace(/\.[^.]+$/, '');
    const foto: FotoZip = { caminho: caminhoDe(a.nome), arquivo: a.nome, data: datas.get(a.nome) ?? null };
    const md = dir.match(/^(\d+)_(.+)$/);
    const ambNum = md ? Number(md[1]) : 0;
    const ambNome = legivel(md ? md[2] : dir);
    if (/^0+$/.test(md?.[1] ?? '') || /MEDIDOR/i.test(ambNome)) {
      const tipo = (base.split('-').pop() ?? 'outro').toLowerCase().replace(/[^a-z]/g, '') || 'outro';
      (medidores[tipo] ??= []).push(foto);
      total++;
      continue;
    }
    // AA-II[-SS]-NOME[_NN]
    const mi = base.match(/^(\d+)-(\d+)(?:-(\d+))?-(.+?)(?:_(\d+))?$/);
    const numero = mi ? [Number(mi[1]), Number(mi[2]), ...(mi[3] ? [Number(mi[3])] : [])].join('.') : '';
    const itemNome = legivel(mi ? mi[4] : base.replace(/[_-]\d+$/, ''));
    const chaveAmb = `${ambNum}|${ambNome}`;
    let amb = ambientes.get(chaveAmb);
    if (!amb) { amb = { numero: ambNum, nome: ambNome, itens: [] }; ambientes.set(chaveAmb, amb); }
    let it = amb.itens.find((x) => x.numero === numero && x.nome === itemNome);
    if (!it) { it = { numero, nome: itemNome, fotos: [] }; amb.itens.push(it); }
    it.fotos.push(foto);
    total++;
  }
  const ordemNum = (n: string) => n.split('.').map((x) => x.padStart(4, '0')).join('.');
  const lista = [...ambientes.values()].sort((a, b) => a.numero - b.numero || a.nome.localeCompare(b.nome));
  for (const a of lista) {
    a.itens.sort((x, y) => ordemNum(x.numero).localeCompare(ordemNum(y.numero)) || x.nome.localeCompare(y.nome));
    for (const i of a.itens) i.fotos.sort((x, y) => x.arquivo.localeCompare(y.arquivo));
  }
  return { origem: guess ? 'guess' : 'pastas', arquivo: nomeZip, pasta, total, ambientes: lista, medidores, leituras,
    enviado_em: new Date().toISOString() };
}

/** Lê o ZIP no navegador (fflate, só quando precisa). */
export async function lerZip(arquivo: File): Promise<ArquivoZip[]> {
  const { unzipSync } = await import('fflate');
  const bruto = new Uint8Array(await arquivo.arrayBuffer());
  const r = unzipSync(bruto, { filter: (f) => !f.name.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(f.name) && /\.(jpe?g|json)$/i.test(f.name) });
  return Object.entries(r).map(([nome, dados]) => ({ nome, dados }));
}

/** Sobe as fotos (6 por vez) e devolve o índice. `aoAvancar(feitas, total)` para a barra de progresso. */
export async function subirFotosDoZip(
  arquivo: File, pasta: string,
  subir: (caminho: string, dados: Uint8Array) => Promise<void>,
  aoAvancar?: (feitas: number, total: number) => void,
): Promise<IndiceZip> {
  const arquivos = await lerZip(arquivo);
  const limpo = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w./-]+/g, '_');
  const caminhoDe = (nome: string) => `${pasta}/${limpo(nome)}`;
  const indice = indiceDoZip(arquivos, arquivo.name, pasta, caminhoDe);
  if (!indice.total) throw new Error('O ZIP não tem fotos (JPEG) nas pastas dos ambientes.');
  const fotos = arquivos.filter((a) => /\.(jpe?g)$/i.test(a.nome) && a.nome.includes('/'));
  let feitas = 0;
  const fila = [...fotos];
  const erros: string[] = [];
  async function trabalhador() {
    for (let a = fila.shift(); a; a = fila.shift()) {
      let ok = false;
      for (let tentativa = 0; tentativa < 3 && !ok; tentativa++) {
        try { await subir(caminhoDe(a.nome), a.dados); ok = true; } catch (e) { if (tentativa === 2) erros.push(`${a.nome}: ${e instanceof Error ? e.message : e}`); }
      }
      feitas++;
      aoAvancar?.(feitas, fotos.length);
    }
  }
  await Promise.all(Array.from({ length: 6 }, trabalhador));
  if (erros.length > fotos.length / 10) throw new Error(`${erros.length} fotos não subiram (ex.: ${erros[0]}). Tente de novo.`);
  return indice;
}

// ------------------------------------------------------------- casar pelo nome (igual ao laudo e ao app)

const PARADAS = new Set(['E', 'DE', 'DA', 'DO', 'DAS', 'DOS', 'COM', 'A', 'O', 'AS', 'OS', 'EM', 'NA', 'NO']);

/** Palavras do nome sem acento e sem as de ligação ("Piso / Rodapés" e "PISO_RODAPES" dão o mesmo). */
export function fichasDoNome(s: string): Set<string> {
  return new Set(s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ')
    .split(' ').filter((w) => w && !PARADAS.has(w)));
}

/** O candidato de mesmo nome; senão o que contém (ou está contido no) nome; desempate pelo número. */
export function casarPeloNome<T>(nome: string, cands: T[], nomeDe: (c: T) => string, numero?: string, numeroDe?: (c: T) => string): T | null {
  const alvo = fichasDoNome(nome);
  if (!alvo.size) return null;
  const contem = (a: Set<string>, b: Set<string>) => [...b].every((x) => a.has(x));
  const iguais = cands.filter((c) => { const f = fichasDoNome(nomeDe(c)); return f.size === alvo.size && contem(f, alvo); });
  const parecidos = cands.filter((c) => { if (iguais.includes(c)) return false; const f = fichasDoNome(nomeDe(c)); return f.size > 0 && (contem(alvo, f) || contem(f, alvo)); });
  for (const g of [iguais, parecidos]) {
    if (g.length === 1) return g[0];
    if (g.length > 1) return (numero !== undefined && numeroDe ? g.find((c) => numeroDe(c) === numero) : undefined) ?? g[0];
  }
  return null;
}

/** Fotos da entrada do ZIP para cada item da saída (pelo nome do ambiente e do item). {id do item: [caminho]} */
export function fotosZipPorItem(indice: IndiceZip | null | undefined,
  ambientes: { nome: string; itens: { id: string; nome: string; numero: string; subitem?: boolean }[] }[]): Map<string, FotoZip[]> {
  const r = new Map<string, FotoZip[]>();
  if (!indice?.ambientes?.length) return r;
  ambientes.forEach((a, pos) => {
    const za = casarPeloNome(a.nome.replace(/\s+–\s+.*$/, ''), indice.ambientes, (x) => x.nome, String(pos + 1), (x) => String(x.numero));
    if (!za) return;
    for (const it of a.itens) {
      const prof = it.numero.split('.').length;
      const mesmo = za.itens.filter((z) => z.numero.split('.').length === prof);
      const zi = casarPeloNome(it.nome, mesmo.length ? mesmo : za.itens, (x) => x.nome);
      if (zi?.fotos.length) r.set(it.id, zi.fotos);
    }
  });
  return r;
}
