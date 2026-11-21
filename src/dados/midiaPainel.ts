// Preparação de foto/vídeo incluídos pelo ADM master no painel (mesmos limites do app:
// vídeo MP4 de até 15 s, no máximo 3 por item; foto vira JPG de até 2560 px).
export const VIDEO_MAX_S = 15;
// 50 MB (30/10/2026, egress): vídeo maior que isso não entra pelo painel — o app já grava compactado (720p, ~3 MB)
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const FOTO_MAX_BYTES = 15 * 1024 * 1024;
const LADO_FOTO = 2560;
const LADO_MINI = 480;
// Versão da IA (`{foto}.ia.jpg`, igual ao app): a revisão da NOVA lê ela e não pede ao Supabase para reduzir a foto.
const LADO_IA = 1024;

export interface MidiaPronta {
  midia: 'foto' | 'video';
  arquivo: Blob;
  mini?: Blob;
  /** Foto: versão da IA (~1024 px). */
  ia?: Blob;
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

/** Vistoria de telhado (drone, Tiago 18/11/2026): vídeo de até 2 min, de qualquer tamanho. Ele é reduzido AQUI, no
 *  navegador, antes de subir: Full HD (1080p), H.264, com a taxa calculada para o arquivo final caber em ~45 MB. */
export const TELHADO_VIDEO_MAX_S = 120;
const TELHADO_ALVO_BYTES = 45 * 1024 * 1024;
const TELHADO_LADO_FOTO = 3840;

export interface OpcoesMidia { telhado?: boolean; progresso?: (texto: string) => void }

async function reduzirVideoDeDrone(f: File, progresso?: (texto: string) => void): Promise<{ arquivo: Blob; segundos: number }> {
  if (typeof (globalThis as { VideoEncoder?: unknown }).VideoEncoder === 'undefined') {
    throw new Error('Este navegador não consegue reduzir o vídeo. Use o Chrome ou o Edge no computador.');
  }
  const mb = await import('mediabunny');
  const entrada = new mb.Input({ source: new mb.BlobSource(f), formats: mb.ALL_FORMATS });
  let segundos: number;
  try {
    segundos = await entrada.computeDuration();
  } catch {
    throw new Error(`"${f.name}": não foi possível ler este vídeo. Use o arquivo MP4 ou MOV original do drone.`);
  }
  if (!Number.isFinite(segundos) || segundos <= 0) throw new Error(`"${f.name}": não deu para ler a duração do vídeo.`);
  if (segundos > TELHADO_VIDEO_MAX_S + 0.5) {
    throw new Error(`"${f.name}" tem ${Math.floor(segundos / 60)} min ${Math.round(segundos % 60)} s: o limite é 2 minutos por vídeo. Corte o trecho que interessa e envie de novo.`);
  }
  const faixa = await entrada.getPrimaryVideoTrack();
  if (!faixa) throw new Error(`"${f.name}": este arquivo não tem vídeo.`);
  const deitado = faixa.displayWidth >= faixa.displayHeight;
  // taxa: até 6 Mbps; em vídeo longo desce para o arquivo caber no alvo (2 min ≈ 2,9 Mbps)
  const taxa = Math.max(1_500_000, Math.min(6_000_000, Math.floor((TELHADO_ALVO_BYTES * 8) / segundos) - 96_000));
  const saida = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
  const conversao = await mb.Conversion.init({
    input: entrada,
    output: saida,
    video: {
      ...(Math.max(faixa.displayWidth, faixa.displayHeight) > 1920 ? (deitado ? { width: 1920 } : { height: 1920 }) : {}),
      codec: 'avc',
      bitrate: taxa,
      frameRate: 30,
    },
    audio: { codec: 'aac', bitrate: 96_000, numberOfChannels: 2 },
  });
  if (!conversao.isValid) throw new Error(`"${f.name}": este vídeo não pôde ser convertido neste navegador. Exporte em MP4 (H.264) e tente de novo.`);
  conversao.onProgress = (p) => progresso?.(`Reduzindo o vídeo… ${Math.round(p * 100)}%`);
  progresso?.('Reduzindo o vídeo… 0%');
  await conversao.execute();
  const dados = saida.target.buffer;
  if (!dados) throw new Error(`"${f.name}": a conversão do vídeo falhou. Tente de novo.`);
  return { arquivo: new Blob([dados], { type: 'video/mp4' }), segundos };
}

export async function prepararMidia(f: File, opcoes: OpcoesMidia = {}): Promise<MidiaPronta> {
  const video = f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
  if (video && opcoes.telhado) {
    const r = await reduzirVideoDeDrone(f, opcoes.progresso);
    if (r.arquivo.size > VIDEO_MAX_BYTES) throw new Error(`"${f.name}": mesmo reduzido o vídeo passou de 50 MB. Corte um trecho menor.`);
    const mini = (await posterDoVideo(r.arquivo)) ?? undefined;
    return { midia: 'video', arquivo: r.arquivo, mini, sha256: await sha256(r.arquivo), duracaoMs: Math.round(r.segundos * 1000) };
  }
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
  const arquivo = await jpg(img, opcoes.telhado ? TELHADO_LADO_FOTO : LADO_FOTO, 0.86);
  if (arquivo.size > FOTO_MAX_BYTES) throw new Error(`"${f.name}": foto maior que 15 MB mesmo depois de reduzida.`);
  const mini = await jpg(img, LADO_MINI, 0.75);
  const ia = await jpg(img, LADO_IA, 0.8).catch(() => undefined);
  return { midia: 'foto', arquivo, mini, ia, sha256: await sha256(arquivo) };
}
