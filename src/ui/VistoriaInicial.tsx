// "Incluir vistoria inicial" no agendamento (Tiago 08/11/2026): saída ← entrada (ou constatação); revistoria ← saída.
//   - Vistoria do sistema: rv_origem_sugerida acha pelo imóvel do cadastro, pelo código do cliente ou pela rua e número;
//     vai em portal_agenda.origem_id e o app monta sozinho, com as fotos.
//   - PDF (outra empresa, ex.: Guess): sobe para rescisoes/agenda/<agenda_id>/ depois de salvar; a função
//     entrada-agenda lê com a IA e o app recebe pronto ("Montar pelo PDF" ou "Abrir o PDF").
//   - Nenhuma: o app procura pelo endereço, como antes, e o vistoriador escolhe.
import { useEffect } from 'react';
import { sb } from '../dados/supabase';
import type { TipoAgenda } from '../dados/tipos';
import { Icone } from './Icone';
import { useCarregar } from './comum';
import { mensagemErro } from '../util';

export interface OrigemSugerida {
  id: string;
  tipo: string;
  endereco: string;
  data: string | null;
  vistoriador: string | null;
  codigo_rv: string | null;
  por: 'imovel' | 'codigo' | 'endereco';
}

export type ValorInicial =
  | { modo: 'sistema'; id: string }
  | { modo: 'pdf'; arquivo: File | null } // null = mantém o PDF que já está no agendamento
  | { modo: 'nenhuma' };

/** Só saída e revistoria têm vistoria inicial. */
export const temVistoriaInicial = (t: TipoAgenda) => t === 'SAIDA' || t === 'REVISTORIA';

const ROTULO_TIPO: Record<string, string> = { entrada: 'Entrada', constatacao: 'Constatação', saida: 'Saída' };
const ROTULO_POR: Record<OrigemSugerida['por'], string> = {
  imovel: 'mesmo imóvel do cadastro',
  codigo: 'mesmo código do cliente',
  endereco: 'mesma rua e número',
};

const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');
const nomeDoPdf = (path: string) => path.split('/').pop()?.replace(/^\d+-/, '') ?? 'vistoria.pdf';

export function VistoriaInicial({ tipo, imovelId, origemAtual, pdfAtual, valor, aoMudar }: {
  tipo: TipoAgenda;
  imovelId: string | null;
  origemAtual: string | null;
  pdfAtual: string | null;
  valor: ValorInicial | null;
  aoMudar: (v: ValorInicial) => void;
}) {
  const rev = tipo === 'REVISTORIA';
  const nome = rev ? 'saída' : 'entrada';
  const sug = useCarregar(async () => {
    if (!imovelId) return null;
    const r = await sb().rpc('rv_origem_sugerida', { p_imovel_id: imovelId, p_tipo: tipo });
    return r.error ? null : ((r.data as OrigemSugerida | null) ?? null);
  }, [imovelId, tipo]);
  const achada = sug.dados ?? null;
  const indicada = origemAtual && (!achada || achada.id !== origemAtual) ? origemAtual : null;

  // Escolha inicial: a que já está no agendamento; senão a do sistema; senão nenhuma.
  useEffect(() => {
    if (valor || sug.carregando) return;
    if (origemAtual) aoMudar({ modo: 'sistema', id: origemAtual });
    else if (pdfAtual) aoMudar({ modo: 'pdf', arquivo: null });
    else if (achada) aoMudar({ modo: 'sistema', id: achada.id });
    else aoMudar({ modo: 'nenhuma' });
  }, [valor, sug.carregando, origemAtual, pdfAtual, achada, aoMudar]);

  const modo = valor?.modo ?? null;
  const idSistema = achada?.id ?? indicada;
  const arquivo = valor?.modo === 'pdf' ? valor.arquivo : null;

  return (
    <section className="card pilha">
      <div>
        <h2>Vistoria inicial <span className="suave" style={{ fontWeight: 500 }}>({rev ? 'a saída' : 'a entrada'})</span></h2>
        <p className="suave pequeno" style={{ margin: '4px 0 0' }}>
          {rev
            ? 'A revistoria nasce só com os itens apontados na saída, para aprovar ou reprovar cada reparo. No app o vistoriador ainda pode incluir outros itens.'
            : 'A saída nasce com todos os ambientes e itens da entrada, com o texto e as fotos para comparar.'}
        </p>
      </div>
      <div className="opcoes">
        <button type="button" className="opcao" aria-pressed={modo === 'sistema'} disabled={!idSistema} onClick={() => idSistema && aoMudar({ modo: 'sistema', id: idSistema })}>
          <Icone nome="vistoria" tam={16} />Do sistema
        </button>
        <button type="button" className="opcao" aria-pressed={modo === 'pdf'} onClick={() => aoMudar({ modo: 'pdf', arquivo })}>
          <Icone nome="baixo" tam={16} />Anexar PDF
        </button>
        <button type="button" className="opcao" aria-pressed={modo === 'nenhuma'} onClick={() => aoMudar({ modo: 'nenhuma' })}>
          Nenhuma
        </button>
      </div>

      {sug.carregando && <p className="suave pequeno" style={{ margin: 0 }}>Procurando a {nome} deste imóvel no sistema…</p>}
      {modo === 'sistema' && achada && (
        <div className="aviso aviso-ok" role="status">
          <Icone nome="ok" />
          <span>
            <b>{ROTULO_TIPO[achada.tipo] ?? achada.tipo}{achada.data ? ` de ${dataBr(achada.data)}` : ''}</b>
            {achada.codigo_rv ? ` · ${achada.codigo_rv}` : ''}{achada.vistoriador ? ` · ${achada.vistoriador}` : ''}
            <br /><span className="pequeno">{achada.endereco} · achada pelo {ROTULO_POR[achada.por] ?? 'endereço'}. O app monta sozinho, com as fotos.</span>
          </span>
        </div>
      )}
      {modo === 'sistema' && !achada && indicada && (
        <div className="aviso aviso-ok" role="status"><Icone nome="ok" />Vistoria do sistema já indicada neste agendamento. O app monta sozinho, com as fotos.</div>
      )}
      {!sug.carregando && !idSistema && modo !== 'pdf' && (
        <div className="aviso aviso-info" role="status"><Icone nome="info" />Não achei a {nome} deste imóvel no sistema. Se foi feita por outra empresa, anexe o PDF.</div>
      )}
      {modo === 'pdf' && (
        <div className="pilha" style={{ gap: 8 }}>
          <label className="campo">
            <span>Laudo da {nome} em PDF</span>
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => aoMudar({ modo: 'pdf', arquivo: e.target.files?.[0] ?? null })} />
          </label>
          {!arquivo && pdfAtual && <p className="suave pequeno" style={{ margin: 0 }}>Já anexado: <b>{nomeDoPdf(pdfAtual)}</b>. Escolha outro arquivo só para trocar.</p>}
          <p className="suave pequeno" style={{ margin: 0 }}>Ao salvar, a Nova lê o PDF (até 1 minuto) e o vistoriador recebe no app para <b>montar a {rev ? 'revistoria' : 'saída'} pelo PDF</b> ou <b>abrir o PDF</b>.</p>
        </div>
      )}
      {modo === 'nenhuma' && (
        <p className="suave pequeno" style={{ margin: 0 }}>O app procura a {nome} pelo endereço e o vistoriador escolhe na hora (do celular, do servidor ou lendo um PDF).</p>
      )}
    </section>
  );
}

/** origem_id para salvar no agendamento (undefined = não mexe). */
export function origemParaSalvar(v: ValorInicial | null, atual: string | null): string | null | undefined {
  if (!v) return undefined;
  const nova = v.modo === 'sistema' ? v.id : null;
  return (nova ?? null) === (atual ?? null) ? undefined : nova;
}

/** Depois de salvar: sobe o PDF escolhido e pede a leitura. Devolve a frase para a confirmação. */
export async function enviarPdfInicial(agendaId: string, tipo: TipoAgenda, arquivo: File): Promise<string> {
  const rev = tipo === 'REVISTORIA';
  const nome = rev ? 'saída' : 'entrada';
  if (!/pdf$/i.test(arquivo.type) && !/\.pdf$/i.test(arquivo.name)) return `O arquivo da ${nome} precisa ser PDF: não foi anexado.`;
  if (arquivo.size > 30 * 1024 * 1024) return `O PDF da ${nome} passa de 30 MB: não foi anexado.`;
  try {
    const limpo = arquivo.name.normalize('NFD').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `agenda/${agendaId}/${Date.now()}-${limpo}`;
    const up = await sb().storage.from('rescisoes').upload(path, arquivo, { contentType: 'application/pdf' });
    if (up.error) throw up.error;
    const l = await sb().functions.invoke('entrada-agenda', { body: { agenda_id: agendaId, path, forcar: true } });
    const d = l.data as { laudo_lido_id?: string; ambientes?: number; itens?: number; aviso_endereco?: string; aviso_tipo?: string; erro?: string } | null;
    if (!d?.laudo_lido_id) return `PDF da ${nome} anexado, mas a Nova não conseguiu ler agora: o vistoriador ainda pode abrir o PDF no app.`;
    return `${rev ? 'Saída' : 'Entrada'} lida: ${d.ambientes} ambientes e ${d.itens} itens. O vistoriador recebe no app para montar ou abrir o PDF.`
      + (d.aviso_endereco ? ` Atenção: ${d.aviso_endereco}` : '') + (d.aviso_tipo ? ` Atenção: ${d.aviso_tipo}` : '');
  } catch (e) {
    return `Não foi possível anexar o PDF da ${nome}: ${mensagemErro(e)}`;
  }
}
