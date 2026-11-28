// "Baixar fotos (ZIP)" (Tiago 13/11/2026): todas as fotos e vídeos da vistoria num ZIP, em pastas por ambiente,
// item e subitem (dados/zipFotos.ts). O ZIP é montado no navegador: nada novo no servidor.
import { useEffect, useRef, useState } from 'react';
import { dados } from '../dados';
import type { Laudo } from '../dados/tipos';
import { ZipSimples } from '../dados/zip';
import { planoZipFotos, type ArquivoZip } from '../dados/zipFotos';
import { escolherOnde, gravarEm, TIPO_ZIP } from '../dados/salvarComo';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { useAviso } from './comum';

const PARALELOS = 5;

async function baixarBytes(url: string): Promise<Uint8Array> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (tentativa >= 1) throw e;   // uma segunda tentativa cobre a falha passageira de rede
    }
  }
}

/** Monta e baixa o ZIP das fotos. Usado pelo botão da vistoria e pelo acesso rápido da lista (sem sair da página). */
export async function baixarZipFotos(laudo: Laudo, codigo: string | null, aviso: (t: string, erro?: boolean) => void, setAndamento: (t: string | null) => void) {
  const plano = planoZipFotos(laudo, codigo);
  if (!plano.arquivos.length) {
    aviso(plano.naoChegaram ? 'As fotos desta vistoria ainda não chegaram do celular.' : 'Esta vistoria não tem fotos.', true);
    return;
  }
  // "Salvar como" do Windows (Chrome/Edge) logo no clique; nos outros navegadores vai para Downloads como sempre.
  const nomeZip = `${plano.raiz.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.zip`;
  const destino = await escolherOnde(nomeZip, TIPO_ZIP);
  if (destino === 'cancelou') return;
  setAndamento(`Preparando ${plano.arquivos.length} arquivos…`);
  try {
    const urls = await dados.urlsFotos(plano.arquivos.map((a) => a.foto.caminho));
    const zip = new ZipSimples();
    const falhas: ArquivoZip[] = [];
    const feitos: { a: ArquivoZip; bytes: Uint8Array }[] = [];
    let proximo = 0;
    let prontos = 0;
    const trabalhar = async () => {
      while (proximo < plano.arquivos.length) {
        const a = plano.arquivos[proximo++];
        const url = urls[a.foto.caminho];
        try {
          if (!url) throw new Error('sem endereço');
          feitos.push({ a, bytes: await baixarBytes(url) });
        } catch {
          falhas.push(a);
        }
        prontos++;
        setAndamento(`Baixando ${prontos} de ${plano.arquivos.length}…`);
      }
    };
    await Promise.all(Array.from({ length: PARALELOS }, trabalhar));
    if (!feitos.length) throw new Error('Não foi possível baixar as fotos agora. Tente de novo.');
    // na ordem do laudo (os downloads terminam fora de ordem)
    const ordem = new Map(plano.arquivos.map((a, i) => [a.caminho, i]));
    feitos.sort((x, y) => (ordem.get(x.a.caminho) ?? 0) - (ordem.get(y.a.caminho) ?? 0));
    setAndamento('Montando o ZIP…');
    for (const f of feitos) zip.adicionar(f.a.caminho, f.bytes);
    if (falhas.length || plano.naoChegaram) {
      const linhas = [
        'Arquivos que ficaram fora deste ZIP',
        '',
        ...(plano.naoChegaram ? [`${plano.naoChegaram} foto(s) ou vídeo(s) ainda não chegaram do celular do vistoriador.`, ''] : []),
        ...(falhas.length ? ['Não foi possível baixar (tente gerar o ZIP de novo):', ...falhas.map((a) => `  ${a.caminho.slice(plano.raiz.length + 1)}`)] : []),
      ];
      zip.adicionar(`${plano.raiz}/LEIA - arquivos que faltaram.txt`, new TextEncoder().encode(linhas.join('\r\n')));
    }
    if (destino) {
      setAndamento('Salvando…');
      await gravarEm(destino, zip.blob());
    } else {
      const u = URL.createObjectURL(zip.blob());
      const link = document.createElement('a');
      link.href = u;
      // nome do arquivo sem acento: alguns navegadores trocam por "download" quando há acento (as pastas de dentro mantêm)
      link.download = nomeZip;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    }
    const fora = falhas.length + plano.naoChegaram;
    aviso(fora ? `ZIP ${destino ? 'salvo' : 'baixado'} com ${feitos.length} arquivos. ${fora} ficaram fora: veja o "LEIA" dentro do ZIP.` : `ZIP ${destino ? 'salvo na pasta escolhida' : 'baixado'} com ${feitos.length} arquivos, em pastas por ambiente e item.`, !!fora);
  } catch (e) {
    aviso(mensagemErro(e), true);
  } finally {
    setAndamento(null);
  }
}

export function BotaoZipFotos({ laudo, codigo }: { laudo: Laudo; codigo: string | null }) {
  const aviso = useAviso();
  const [andamento, setAndamento] = useState<string | null>(null);
  const baixar = () => baixarZipFotos(laudo, codigo, aviso, setAndamento);

  // Acesso rápido da lista (Tiago, 28/11/2026): /vistorias/:id?acao=zip abre a vistoria e já começa a baixar o ZIP.
  const jaAuto = useRef(false);
  useEffect(() => {
    if (jaAuto.current || new URLSearchParams(window.location.search).get('acao') !== 'zip') return;
    jaAuto.current = true;
    void baixar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <button className="btn" onClick={baixar} disabled={andamento !== null} aria-busy={andamento !== null}
      title="Baixa todas as fotos e vídeos desta vistoria num ZIP, em pastas por ambiente, item e subitem">
      <Icone nome="baixo" />{andamento ?? 'Fotos (ZIP)'}
    </button>
  );
}
