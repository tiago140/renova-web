// Preparação de foto/vídeo incluídos pelo ADM master no painel (mesmos limites do app:
// vídeo MP4 de até 15 s, no máximo 3 por item; foto vira JPG de até 2560 px).
export const VIDEO_MAX_S = 15;
// 50 MB (30/10/2026, egress): vídeo maior que isso não entra pelo painel — o app já grava compactado (720p, ~3 MB)
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const FOTO_MAX_BYTES = 15 * 1024 * 1024;
const LADO_FOTO = 2560;
const LADO_MINI = 480;

export interface MidiaPronta {
  midia: 'foto' | 'video';
  arquivo: Blob;
  mini?: Blob;
  sha256: string;
  duracaoMs?: number;
}

async function sha256(b: Blob) {
  const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function carregarImagem(f: Blob): Promise<HTMLImageElement> {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não foi possível abrir esta imagem (use JPG ou PNG; HEIC do iPhone: exporte como JPG).')); };
    img.src = url;
  });
}

function jpg(img: HTMLImageElement, lado: number, qualidade: number): Promise<Blob> {
  const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível converter a foto.'))), 'image/jpeg', qualidade));
}

/** Poster do vídeo (um quadro perto de 0,5 s, até 480 px, JPG) tirado do arquivo LOCAL antes de subir — a grade e o
 *  laudo mostram ele no lugar do vídeo, sem baixar nada. Falhou (codec, navegador): null, e a tela mostra só o ▶. */
function posterDoVideo(f: Blob): Promise<Blob | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(f);
    const v = document.createElement('video');
    let feito = false;
    const fim = (b: Blob | null) => { if (feito) return; feito = true; URL.revokeObjectURL(url); ok(b); };
    const prazo = setTimeout(() => fim(null), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
    v.onseeked = () => {
      const k = Math.min(1, LADO_MINI / Math.max(v.videoWidth || 1, v.videoHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(v.videoWidth * k));
      c.height = Math.max(1, Math.round(v.videoHeight * k));
      try {
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => { clearTimeout(prazo); fim(b); }, 'image/jpeg', 0.75);
      } catch {
        clearTimeout(prazo);
        fim(null);
      }
    };
    v.onerror = () => { clearTimeout(prazo); fim(null); };
    v.src = url;
  });
}

function duracaoVideo(f: Blob): Promise<number> {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(f);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); ok(v.duration); };
    v.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não foi possível ler este vídeo. Use MP4.')); };
    v.src = url;
  });
}

export async function prepararMidia(f: File): Promise<MidiaPronta> {
  const video = f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
  if (video) {
    if (f.type !== 'video/mp4' && !/\.mp4$/i.test(f.name)) throw new Error(`"${f.name}": envie o vídeo em MP4 (igual ao app).`);
    if (f.size > VIDEO_MAX_BYTES) throw new Error(`"${f.name}": vídeo maior que 50 MB. Grave pelo app — ele já grava o vídeo compactado.`);
    const s = await duracaoVideo(f);
    if (!Number.isFinite(s) || s <= 0) throw new Error(`"${f.name}": não deu para ler a duração do vídeo.`);
    if (s > VIDEO_MAX_S + 0.5) throw new Error(`"${f.name}" tem ${Math.round(s)} s: o limite é ${VIDEO_MAX_S} s por vídeo (igual ao app).`);
    const arquivo = f.type === 'video/mp4' ? f : new Blob([f], { type: 'video/mp4' });
    const mini = (await posterDoVideo(arquivo)) ?? undefined;
    return { midia: 'video', arquivo, mini, sha256: await sha256(arquivo), duracaoMs: Math.round(s * 1000) };
  }
  if (!f.type.startsWith('image/')) throw new Error(`"${f.name}": envie foto (JPG/PNG) ou vídeo MP4.`);
  const img = await carregarImagem(f);
  const arquivo = await jpg(img, LADO_FOTO, 0.86);
  if (arquivo.size > FOTO_MAX_BYTES) throw new Error(`"${f.name}": foto maior que 15 MB mesmo depois de reduzida.`);
  const mini = await jpg(img, LADO_MINI, 0.75);
  return { midia: 'foto', arquivo, mini, sha256: await sha256(arquivo) };
}
