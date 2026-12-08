// Vistoria base do agendamento (Tiago 08/11 e 26/11/2026). Travada: saída e revistoria não saem sem base.
//   Saída ← entrada: a nossa entrada (mesmo imóvel, ou código do contrato + endereço completo com complemento) entra
//     sozinha; senão o laudo de entrada em PDF é obrigatório. A Renova também anexa o ZIP com as fotos (pode ser depois).
//   Revistoria ← a NOSSA saída, pelo mesmo critério. A imobiliária não agenda sem ela; a Renova liga à mão pelo código
//     REVIST ou, em último caso, anexa o PDF.
//   Só rua e número (sem complemento) aparece como "possível, confira", e só para a Renova.
import { useEffect, useState } from 'react';
import { sb } from '../dados/supabase';
import type { TipoAgenda } from '../dados/tipos';
import { Icone } from './Icone';
import { useAviso, useCarregar } from './comum';
import { mensagemErro } from '../util';

export interface OrigemSugerida {
  id: string;
  tipo: string;
  endereco: string;
  data: string | null;
  vistoriador: string | null;
  codigo_rv: string | null;
  codigo_cliente?: string | null;
  liberada?: boolean;
  confianca: 'certa' | 'confira';
  por: 'imovel' | 'codigo_endereco' | 'endereco' | 'codigo_rv';
}

export type ValorInicial =
  | { modo: 'sistema'; id: string; info?: OrigemSugerida }
  | { modo: 'pdf'; arquivo: File | null; zip?: File | null }; // arquivo null = mantém o PDF que já está no agendamento

/** Só saída e revistoria têm vistoria base. */
export const temVistoriaInicial = (t: TipoAgenda) => t === 'SAIDA' || t === 'REVISTORIA';

const ROTULO_TIPO: Record<string, string> = { entrada: 'Entrada', constatacao: 'Constatação', saida: 'Saída' };
const ROTULO_POR: Record<OrigemSugerida['por'], string> = {
  imovel: 'mesmo imóvel do cadastro',
  codigo_endereco: 'código do contrato + endereço completo',
  endereco: 'só rua e número: confira o complemento',
  codigo_rv: 'código REVIST',
};

const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');
/** Abre o arquivo anexado numa aba nova (link assinado por 5 minutos). */
async function abrirAnexo(path: string): Promise<string | null> {
  const r = await sb().storage.from('rescisoes').createSignedUrl(path, 300);
  if (r.error || !r.data?.signedUrl) return r.error?.message ?? 'Não foi possível abrir o arquivo.';
  window.open(r.data.signedUrl, '_blank', 'noopener');
  return null;
}
function BotaoAbrir({ path }: { path: string }) {
  const aviso = useAviso();
  return <button type="button" className="btn btn-p" style={{ marginLeft: 8 }} onClick={async () => { const e = await abrirAnexo(path); if (e) aviso(e, true); }}>Abrir PDF</button>;
}
const nomeDoArq = (path: string) => path.split('/').pop()?.replace(/^\d+-/, '') ?? 'arquivo';

/** Mensagem do que falta para poder salvar (null = pode). */
export function erroInicial(tipo: TipoAgenda, v: ValorInicial | null, pdfAtual: string | null, origemAtual: string | null, gestor: boolean): string | null {
  if (!temVistoriaInicial(tipo)) return null;
  const rev = tipo === 'REVISTORIA';
  if (v?.modo === 'sistema') return null;
  if (!v && origemAtual) return null;
  if (rev && !gestor) return 'Não encontramos a nossa vistoria de saída deste imóvel (mesmo código do contrato e endereço completo).';
  if (v?.modo === 'pdf' && (v.arquivo || pdfAtual)) return null;
  if (!v && pdfAtual) return null;
  return rev ? 'Escolha a vistoria de saída que serve de base (ou anexe o PDF).' : 'Anexe o laudo da vistoria de entrada (PDF).';
}

export function VistoriaInicial({ tipo, imovelId, codigoContrato, origemAtual, pdfAtual, zipAtual, valor, aoMudar, gestor }: {
  tipo: TipoAgenda;
  imovelId: string | null;
  codigoContrato?: string | null;
  origemAtual: string | null;
  pdfAtual: string | null;
  zipAtual?: string | null;
  valor: ValorInicial | null;
  aoMudar: (v: ValorInicial) => void;
  gestor: boolean;
}) {
  const rev = tipo === 'REVISTORIA';
  const nome = rev ? 'saída' : 'entrada';
  const cands = useCarregar(async () => {
    if (!imovelId) return [] as OrigemSugerida[];
    const r = await sb().rpc('rv_origens_candidatas', { p_imovel_id: imovelId, p_tipo: tipo, p_codigo: codigoContrato || null });
    return r.error ? [] : ((r.data as OrigemSugerida[] | null) ?? []);
  }, [imovelId, tipo, codigoContrato]);
  const lista = cands.dados ?? [];
  const certas = lista.filter((c) => c.confianca === 'certa');
  const confira = lista.filter((c) => c.confianca === 'confira');
  const [codigo, setCodigo] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [erroCod, setErroCod] = useState('');

  // Escolha inicial: a que já está no agendamento; senão a nossa (certa); senão PDF (saída) — revistoria fica sem base.
  useEffect(() => {
    if (valor || cands.carregando) return;
    if (origemAtual) aoMudar({ modo: 'sistema', id: origemAtual, info: lista.find((c) => c.id === origemAtual) });
    else if (pdfAtual) aoMudar({ modo: 'pdf', arquivo: null });
    else if (certas[0]) aoMudar({ modo: 'sistema', id: certas[0].id, info: certas[0] });
    else if (!rev) aoMudar({ modo: 'pdf', arquivo: null });
  }, [valor, cands.carregando, origemAtual, pdfAtual, certas, lista, rev, aoMudar]);

  const modo = valor?.modo ?? null;
  const arquivo = valor?.modo === 'pdf' ? valor.arquivo : null;
  const zip = valor?.modo === 'pdf' ? valor.zip ?? null : null;
  const escolhida = valor?.modo === 'sistema' ? valor.id : null;
  const podePdf = !rev || gestor;

  async function buscarCodigo() {
    const c = codigo.trim();
    if (!c) return;
    setBuscando(true); setErroCod('');
    try {
      const r = await sb().rpc('rv_origem_por_codigo', { p_codigo: c, p_tipo: tipo });
      if (r.error) throw new Error(r.error.message);
      const o = r.data as OrigemSugerida | null;
      if (!o) setErroCod(`Não achei ${rev ? 'saída' : 'entrada'} com o código ${c}.`);
      else aoMudar({ modo: 'sistema', id: o.id, info: o });
    } catch (e) {
      setErroCod(mensagemErro(e));
    } finally {
      setBuscando(false);
    }
  }

  const Cartao = ({ c }: { c: OrigemSugerida }) => (
    <label className={`base-opcao${escolhida === c.id ? ' on' : ''}${c.confianca === 'confira' ? ' confira' : ''}`}>
      <input type="radio" name={`base-${tipo}`} checked={escolhida === c.id} onChange={() => aoMudar({ modo: 'sistema', id: c.id, info: c })} />
      <span style={{ minWidth: 0 }}>
        <b>{ROTULO_TIPO[c.tipo] ?? c.tipo}{c.data ? ` de ${dataBr(c.data)}` : ''}</b>{c.codigo_rv ? ` · ${c.codigo_rv}` : ''}{c.liberada ? ' · laudo liberado' : ''}
        <br /><span className="pequeno suave">{c.endereco}{c.codigo_cliente ? ` · contrato ${c.codigo_cliente}` : ''} · {ROTULO_POR[c.por] ?? 'endereço'}</span>
      </span>
    </label>
  );

  return (
    <section className="card pilha">
      <div>
        <h2>Vistoria {rev ? 'de saída' : 'de entrada'} <span className="suave" style={{ fontWeight: 500 }}>(base · recomendada)</span></h2>
        <p className="suave pequeno" style={{ margin: '4px 0 0' }}>
          {rev
            ? 'A revistoria nasce da nossa vistoria de saída, com as fotos e os itens apontados, para conferir cada reparo.'
            : 'O app do vistoriador abre a saída já montada com os ambientes, itens, textos e fotos da entrada.'}
        </p>
      </div>

      {cands.carregando && <p className="suave pequeno" style={{ margin: 0 }}>Procurando a {nome} deste imóvel no sistema (código do contrato + endereço completo)…</p>}

      {!cands.carregando && (certas.length > 0 || (gestor && confira.length > 0) || (escolhida && !lista.some((c) => c.id === escolhida))) && (
        <div className="pilha" style={{ gap: 6 }}>
          <div className="rot-campo">{certas.length > 1 ? `Encontramos ${certas.length} ${rev ? 'saídas' : 'entradas'} deste imóvel: escolha` : `${rev ? 'Nossa saída' : 'Nossa entrada'} deste imóvel`}</div>
          {certas.map((c) => <Cartao key={c.id} c={c} />)}
          {gestor && confira.length > 0 && <div className="rot-campo" style={{ marginTop: 4 }}>Possíveis (mesma rua e número): confira o complemento</div>}
          {gestor && confira.map((c) => <Cartao key={c.id} c={c} />)}
          {valor?.modo === 'sistema' && valor.info && !lista.some((c) => c.id === valor.id) && <Cartao c={valor.info} />}
          {valor?.modo === 'sistema' && !valor.info && !lista.some((c) => c.id === valor.id) && (
            <div className="aviso aviso-ok"><Icone nome="ok" />Vistoria base já ligada a este agendamento.</div>
          )}
        </div>
      )}

      {!cands.carregando && certas.length === 0 && (
        rev && !gestor
          ? <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" /><span>Não encontramos a nossa vistoria de saída deste imóvel (mesmo código do contrato e endereço completo, com bloco e apartamento). <b>Fale com a Renova</b> para agendar a revistoria.</span></div>
          : <div className="aviso aviso-info" role="status"><Icone nome="info" />Não encontramos {rev ? 'a nossa saída' : 'a nossa entrada'} deste imóvel pelo código do contrato e endereço completo.{rev ? ' Ligue pelo código REVIST ou, em último caso, anexe o PDF.' : ' Anexe o laudo de entrada em PDF.'}</div>
      )}

      {gestor && (
        <div className="linha" style={{ gap: 8 }}>
          <input className="entrada" style={{ flex: 1, minWidth: 0, maxWidth: 260 }} placeholder={`Ligar pelo código (REVIST-…)`} value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscarCodigo(); } }} />
          <button type="button" className="btn btn-p" disabled={!codigo.trim() || buscando} onClick={() => void buscarCodigo()}>{buscando ? 'Procurando…' : 'Ligar'}</button>
          {erroCod && <span className="pequeno" style={{ color: 'var(--bad)' }}>{erroCod}</span>}
        </div>
      )}

      {podePdf && (
        <div className="pilha" style={{ gap: 8 }}>
          {(certas.length > 0 || escolhida) && (
            <button type="button" className="opcao" style={{ alignSelf: 'flex-start' }} aria-pressed={modo === 'pdf'} onClick={() => aoMudar({ modo: 'pdf', arquivo, zip })}>
              <Icone nome="baixo" tam={16} />{rev ? 'Usar o PDF de uma saída de outra empresa' : 'Usar o PDF da entrada (outra empresa)'}
            </button>
          )}
          {modo === 'pdf' && (
            <div className={gestor && !rev ? 'base-arqs' : 'pilha'} style={{ gap: 12 }}>
              <div className="base-arq">
                <div className="rot-campo">1. Laudo da {nome} (PDF)</div>
                <input type="file" accept="application/pdf,.pdf" onChange={(e) => aoMudar({ modo: 'pdf', arquivo: e.target.files?.[0] ?? null, zip })} />
                {!arquivo && pdfAtual && <p className="suave pequeno" style={{ margin: 0 }}>Já anexado: <b>{nomeDoArq(pdfAtual)}</b>.<BotaoAbrir path={pdfAtual} /> Escolha outro só para trocar.</p>}
                <p className="suave pequeno" style={{ margin: 0 }}>Ao salvar, a Nova lê o PDF e o app recebe a {rev ? 'revistoria' : 'saída'} montada.</p>
              </div>
              {gestor && !rev && (
                <div className="base-arq zip">
                  <div className="rot-campo">2. Fotos da entrada (ZIP) · opcional, só a Renova</div>
                  <input type="file" accept=".zip,application/zip,application/x-zip-compressed" onChange={(e) => aoMudar({ modo: 'pdf', arquivo, zip: e.target.files?.[0] ?? null })} />
                  {!zip && zipAtual && <p className="suave pequeno" style={{ margin: 0 }}>Já anexado: <b>{nomeDoArq(zipAtual)}</b>.</p>}
                  {!zip && !zipAtual && <p className="suave pequeno" style={{ margin: 0 }}>Pode anexar depois. Até lá a vistoria fica com o selo "Sem fotos da entrada".</p>}
                </div>
              )}
            </div>
          )}
        </div>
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

/** Imobiliária: o pedido já foi criado; liga a base escolhida (o banco confere que é deste imóvel). */
export async function ligarOrigem(agendaId: string, v: ValorInicial | null): Promise<string> {
  if (v?.modo !== 'sistema') return '';
  const r = await sb().rpc('rv_agenda_definir_origem', { p_agenda: agendaId, p_origem: v.id });
  return r.error ? `A vistoria base não foi ligada: ${r.error.message}` : '';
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

/** ZIP com as fotos da entrada (só a Renova, Tiago 26/11/2026): o navegador abre o ZIP e sobe só as fotos (o ZIP
 *  inteiro pode passar do limite de upload), e o agendamento guarda o índice ambiente → item → fotos. O laudo da saída
 *  põe essas fotos como ENTRADA em cada item (pelo nome do ambiente e do item). */
export async function enviarZipInicial(agendaId: string, arquivo: File, aoAvancar?: (feitas: number, total: number) => void): Promise<string> {
  if (!/\.zip$/i.test(arquivo.name)) return 'As fotos da entrada precisam vir em .zip: não foram anexadas.';
  try {
    const { subirFotosDoZip } = await import('../dados/zipEntrada');
    const pasta = `agenda/${agendaId}/entrada-fotos/${Date.now()}`;
    const indice = await subirFotosDoZip(arquivo, pasta, async (caminho, dados) => {
      const up = await sb().storage.from('rescisoes').upload(caminho, new Blob([dados as BlobPart], { type: 'image/jpeg' }), { contentType: 'image/jpeg', upsert: true });
      if (up.error) throw up.error;
    }, aoAvancar);
    const r = await sb().rpc('rv_agenda_entrada_fotos', { p_agenda: agendaId, p_indice: indice });
    if (r.error) throw new Error(r.error.message);
    const nItens = indice.ambientes.reduce((n, a) => n + a.itens.length, 0);
    return `Fotos da entrada anexadas: ${indice.total} fotos em ${indice.ambientes.length} ambientes e ${nItens} itens. Elas entram como ENTRADA nos itens do laudo da saída.`;
  } catch (e) {
    return `Não foi possível anexar as fotos do ZIP: ${mensagemErro(e)}`;
  }
}
