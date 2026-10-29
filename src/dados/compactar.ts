// Compacta uma foto no navegador antes de subir: lado maior até 1600 px, JPEG qualidade 0,8.
const LADO_MAX = 1600;
const QUALIDADE = 0.8;

async function carregar(arquivo: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; liberar: () => void }> {
  // createImageBitmap respeita a orientação EXIF (fotos de celular "deitadas").
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { img: bmp, w: bmp.width, h: bmp.height, liberar: () => bmp.close() };
    } catch {
      /* cai para <img> */
    }
  }
  const url = URL.createObjectURL(arquivo);
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((ok, erro) => {
    img.onload = () => ok();
    img.onerror = () => erro(new Error('Não foi possível abrir esta imagem.'));
    img.src = url;
  });
  return { img, w: img.naturalWidth, h: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) };
}

export async function compactarFoto(arquivo: Blob): Promise<Blob> {
  if (!arquivo.type.startsWith('image/') && arquivo.type !== '') throw new Error('Escolha uma foto (imagem).');
  const { img, w, h, liberar } = await carregar(arquivo);
  try {
    const escala = Math.min(1, LADO_MAX / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * escala));
    const ch = Math.max(1, Math.round(h * escala));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Este navegador não consegue preparar a foto.');
    ctx.fillStyle = '#fff'; // PNG com transparência vira fundo branco
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', QUALIDADE));
    if (!blob) throw new Error('Não foi possível preparar a foto.');
    canvas.width = canvas.height = 0; // libera memória no iOS
    return blob;
  } finally {
    liberar();
  }
}
