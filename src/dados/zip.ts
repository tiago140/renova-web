// ZIP sem compressão (método "store"), escrito à mão para o painel não ganhar dependência: foto JPEG e vídeo MP4 já
// são comprimidos, então comprimir de novo só gastaria tempo. Nomes em UTF-8 (bit 11), que o Windows, o macOS e o
// Android abrem com acento. Sem ZIP64: até 65.535 arquivos e 4 GB, muito acima de uma vistoria.

const TABELA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const MAX_ARQUIVOS = 65535;
const MAX_BYTES = 0xffffffff;

interface Entrada { nome: Uint8Array; crc: number; tamanho: number; deslocamento: number; hora: number; dia: number }

export class ZipSimples {
  private partes: Uint8Array[] = [];
  private entradas: Entrada[] = [];
  private pos = 0;
  private nomes = new Set<string>();

  get arquivos(): number { return this.entradas.length; }
  get bytes(): number { return this.pos; }

  /** Inclui um arquivo. `caminho` usa "/" entre as pastas; caminho repetido é recusado. */
  adicionar(caminho: string, dados: Uint8Array, quando = new Date()): void {
    if (this.nomes.has(caminho)) throw new Error(`ZIP: caminho repetido (${caminho}).`);
    if (this.entradas.length >= MAX_ARQUIVOS) throw new Error('ZIP: arquivos demais para um ZIP só.');
    const nome = new TextEncoder().encode(caminho);
    if (this.pos + dados.length + nome.length + 30 > MAX_BYTES) throw new Error('ZIP: passa de 4 GB.');
    const ano = Math.max(1980, quando.getFullYear());
    const hora = (quando.getHours() << 11) | (quando.getMinutes() << 5) | (quando.getSeconds() >> 1);
    const dia = ((ano - 1980) << 9) | ((quando.getMonth() + 1) << 5) | quando.getDate();
    const crc = crc32(dados);
    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true);
    cab.setUint16(4, 20, true);        // versão para extrair
    cab.setUint16(6, 0x0800, true);    // nomes em UTF-8
    cab.setUint16(8, 0, true);         // sem compressão
    cab.setUint16(10, hora, true);
    cab.setUint16(12, dia, true);
    cab.setUint32(14, crc, true);
    cab.setUint32(18, dados.length, true);
    cab.setUint32(22, dados.length, true);
    cab.setUint16(26, nome.length, true);
    cab.setUint16(28, 0, true);
    this.entradas.push({ nome, crc, tamanho: dados.length, deslocamento: this.pos, hora, dia });
    this.nomes.add(caminho);
    this.partes.push(new Uint8Array(cab.buffer), nome, dados);
    this.pos += 30 + nome.length + dados.length;
  }

  /** Fecha o ZIP (diretório central + fim) e devolve os pedaços, na ordem. */
  fechar(): Uint8Array[] {
    const inicio = this.pos;
    const central: Uint8Array[] = [];
    let tamanho = 0;
    for (const e of this.entradas) {
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true);
      c.setUint16(12, e.hora, true);
      c.setUint16(14, e.dia, true);
      c.setUint32(16, e.crc, true);
      c.setUint32(20, e.tamanho, true);
      c.setUint32(24, e.tamanho, true);
      c.setUint16(28, e.nome.length, true);
      c.setUint32(42, e.deslocamento, true);
      central.push(new Uint8Array(c.buffer), e.nome);
      tamanho += 46 + e.nome.length;
    }
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true);
    fim.setUint16(8, this.entradas.length, true);
    fim.setUint16(10, this.entradas.length, true);
    fim.setUint32(12, tamanho, true);
    fim.setUint32(16, inicio, true);
    return [...this.partes, ...central, new Uint8Array(fim.buffer)];
  }

  blob(): Blob {
    return new Blob(this.fechar() as BlobPart[], { type: 'application/zip' });
  }
}
