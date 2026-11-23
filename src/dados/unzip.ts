// Leitor de ZIP no navegador, sem biblioteca (Tiago, 23/11/2026 — entrada da Guess pelo ZIP).
// Lê o diretório central e abre cada arquivo "guardado" (método 0) ou "comprimido" (método 8, deflate) com o
// DecompressionStream do próprio navegador. ZIP64 e arquivos cifrados não são aceitos (a Guess não usa).

export interface ArquivoDoZip {
  nome: string;
  tamanho: number;
  ler: () => Promise<Uint8Array>;
}

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);

async function inflar(dados: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const saida = new Blob([dados as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(saida).arrayBuffer());
}

export async function abrirZip(arquivo: Blob): Promise<ArquivoDoZip[]> {
  const buf = new Uint8Array(await arquivo.arrayBuffer());
  const d = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Fim do diretório central: assinatura 0x06054b50 nos últimos 64 KB.
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (u32(d, i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error('Este arquivo não é um ZIP válido.');
  const total = u16(d, fim + 10);
  let p = u32(d, fim + 16);
  if (p === 0xffffffff || total === 0xffff) throw new Error('ZIP muito grande (ZIP64): exporte a vistoria de novo.');
  const decoder = new TextDecoder('utf-8');
  const lista: ArquivoDoZip[] = [];
  for (let n = 0; n < total; n++) {
    if (u32(d, p) !== 0x02014b50) throw new Error('ZIP danificado (diretório central).');
    const flags = u16(d, p + 8);
    const metodo = u16(d, p + 10);
    const comprimido = u32(d, p + 20);
    const tamanho = u32(d, p + 24);
    const lenNome = u16(d, p + 28), lenExtra = u16(d, p + 30), lenCom = u16(d, p + 32);
    const local = u32(d, p + 42);
    const nome = decoder.decode(buf.subarray(p + 46, p + 46 + lenNome)).replace(/\\/g, '/');
    p += 46 + lenNome + lenExtra + lenCom;
    if (nome.endsWith('/')) continue;
    if (flags & 1) throw new Error(`"${nome}" está protegido por senha.`);
    if (metodo !== 0 && metodo !== 8) throw new Error(`"${nome}": formato de compressão não suportado.`);
    lista.push({
      nome, tamanho,
      ler: async () => {
        if (u32(d, local) !== 0x04034b50) throw new Error(`ZIP danificado em "${nome}".`);
        const ini = local + 30 + u16(d, local + 26) + u16(d, local + 28);
        const bruto = buf.subarray(ini, ini + comprimido);
        return metodo === 0 ? bruto : inflar(bruto);
      },
    });
  }
  return lista;
}
