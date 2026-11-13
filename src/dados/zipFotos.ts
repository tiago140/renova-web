// Fotos da vistoria em ZIP (Tiago 13/11/2026): uma pasta por ambiente, dentro dela uma pasta por item e, dentro do
// item, uma pasta por subitem. Tudo numerado na ordem do laudo, para o Windows mostrar na mesma sequência, e cada
// arquivo leva o nome do ambiente e do item, para a foto continuar identificada fora da pasta.
//
//   Fotos REVIST-2026-00019 - Rua Tal, 10/
//     00 - Medidores/01 - Energia/Medidor de energia - 01.jpg
//     00 - Chaves/Chaves - 01.jpg
//     01 - Sala/01 - Piso/Sala - Piso - 01.jpg
//     01 - Sala/02 - Porta/01 - Fechadura/Sala - Porta - Fechadura - 01.jpg
//     01 - Sala/02 - Porta/Fotos da entrada/Sala - Porta - entrada - 01.jpg     (só na saída)
import type { FotoLaudo, Laudo } from './tipos';

export interface ArquivoZip {
  /** Caminho dentro do ZIP, com "/" entre as pastas (já começa na pasta raiz). */
  caminho: string;
  foto: FotoLaudo;
}

export interface PlanoZip {
  raiz: string;
  arquivos: ArquivoZip[];
  /** Fotos que o celular ainda não enviou ao servidor: ficam fora do ZIP. */
  naoChegaram: number;
}

/** Nome seguro para pasta/arquivo no Windows, macOS e Android: sem \ / : * ? " < > |, sem ponto ou espaço no fim. */
export function nomeSeguro(texto: string, max = 48): string {
  const limpo = String(texto ?? '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, '');
  return limpo || 'sem nome';
}

const n2 = (n: number) => String(n).padStart(2, '0');
const extensao = (f: FotoLaudo) => {
  const m = /\.([a-z0-9]{2,4})$/i.exec(f.caminho || '');
  return m ? m[1].toLowerCase() : f.midia === 'video' ? 'mp4' : 'jpg';
};

export function planoZipFotos(laudo: Laudo, codigo: string | null): PlanoZip {
  const raiz = nomeSeguro(`Fotos ${[codigo, laudo.cabecalho.endereco].filter(Boolean).join(' - ')}`, 90);
  const arquivos: ArquivoZip[] = [];
  const usados = new Set<string>();
  let naoChegaram = 0;

  const incluir = (pastas: string[], base: string, fotos: FotoLaudo[] | undefined) => {
    let n = 0;
    for (const f of fotos ?? []) {
      if (!f.confirmada || !f.caminho) { naoChegaram++; continue; }
      n++;
      let caminho = [raiz, ...pastas, `${nomeSeguro(base, 80)} - ${n2(n)}.${extensao(f)}`].join('/');
      for (let k = 2; usados.has(caminho.toLowerCase()); k++) {
        caminho = [raiz, ...pastas, `${nomeSeguro(base, 80)} - ${n2(n)} (${k}).${extensao(f)}`].join('/');
      }
      usados.add(caminho.toLowerCase());
      arquivos.push({ caminho, foto: f });
    }
  };

  (laudo.medidores ?? []).filter((m) => m.fotos.length).forEach((m, i) => {
    incluir(['00 - Medidores', `${n2(i + 1)} - ${nomeSeguro(m.rotulo)}`], `Medidor de ${m.rotulo.toLowerCase()}`, m.fotos);
  });
  incluir(['00 - Chaves'], 'Chaves', laudo.fotosChaves);

  for (const a of laudo.ambientes) {
    const pastaAmb = `${n2(a.numero)} - ${nomeSeguro(a.nome)}`;
    const amb = nomeSeguro(a.nome, 30);
    let pi = 0;      // posição do item no ambiente
    let si = 0;      // posição do subitem dentro do item
    let pastaItem = '';
    let nomeItem = '';
    for (const it of a.itens) {
      let pastas: string[];
      let base: string;
      if (it.subitem && pastaItem) {
        si++;
        pastas = [pastaAmb, pastaItem, `${n2(si)} - ${nomeSeguro(it.nome)}`];
        base = `${amb} - ${nomeItem} - ${nomeSeguro(it.nome, 30)}`;
      } else {
        pi++;
        si = 0;
        pastaItem = `${n2(pi)} - ${nomeSeguro(it.nome)}`;
        nomeItem = nomeSeguro(it.nome, 30);
        pastas = [pastaAmb, pastaItem];
        base = `${amb} - ${nomeItem}`;
      }
      incluir(pastas, base, it.fotos);
      incluir([...pastas, 'Fotos da entrada'], `${base} - entrada`, it.entrada?.fotos);
    }
  }
  return { raiz, arquivos, naoChegaram };
}
