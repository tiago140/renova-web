// "Salvar como" do Windows ao baixar (Tiago, 23/11/2026): no Chrome e no Edge o painel abre a janela do sistema para
// escolher a pasta e o nome antes de gravar (File System Access API). Onde não existe (Firefox, Safari, celular) ou o
// navegador recusa, o download segue como antes (pasta Downloads).
// A janela precisa abrir logo no clique (o navegador só deixa durante a ação da pessoa): por isso primeiro pergunta
// onde salvar e só depois gera o arquivo.

type Tipo = { descricao: string; mime: string; ext: string };
export const TIPO_PDF: Tipo = { descricao: 'Laudo em PDF', mime: 'application/pdf', ext: '.pdf' };
export const TIPO_ZIP: Tipo = { descricao: 'Fotos da vistoria (ZIP)', mime: 'application/zip', ext: '.zip' };

/** Destino escolhido: `handle` (gravar lá), `null` (sem janela: baixar como sempre) ou 'cancelou'. */
export type Destino = FileSystemFileHandleLike | null | 'cancelou';
interface FileSystemFileHandleLike { createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }>; name?: string }

const limpar = (n: string) => n.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);

export async function escolherOnde(nome: string, tipo: Tipo): Promise<Destino> {
  const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandleLike> };
  if (typeof w.showSaveFilePicker !== 'function') return null;
  let sugerido = limpar(nome) || 'arquivo';
  if (!sugerido.toLowerCase().endsWith(tipo.ext)) sugerido += tipo.ext;
  try {
    return await w.showSaveFilePicker({ suggestedName: sugerido, types: [{ description: tipo.descricao, accept: { [tipo.mime]: [tipo.ext] } }] });
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return 'cancelou';
    return null; // navegador recusou (ex.: sem permissão neste quadro): baixa como sempre
  }
}

/** Grava o conteúdo no lugar escolhido. `conteudo`: o arquivo ou o link dele. */
export async function gravarEm(destino: FileSystemFileHandleLike, conteudo: Blob | string): Promise<void> {
  let b: Blob;
  if (typeof conteudo === 'string') {
    const r = await fetch(conteudo);
    if (!r.ok) throw new Error('Não foi possível baixar o arquivo para salvar. Tente de novo.');
    b = await r.blob();
  } else b = conteudo;
  const w = await destino.createWritable();
  await w.write(b);
  await w.close();
}

/** Nome sugerido a partir do link assinado (?download=Nome.pdf), se houver. */
export function nomeDoLink(url: string | undefined | null): string | null {
  if (!url) return null;
  try { return new URL(url, location.href).searchParams.get('download'); } catch { return null; }
}
