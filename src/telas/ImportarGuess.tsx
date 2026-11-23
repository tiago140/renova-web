// Vistorias › Importar entrada da Guess (Tiago, 23/11/2026). Arraste um ou vários ZIPs exportados da Guess:
// o painel lê o JSON, acha o imóvel pelo código do nome do ZIP, mostra o resumo e, ao confirmar, sobe as fotos e
// grava a vistoria como "importada". No app, a saída do mesmo imóvel (mesmo código e imobiliária) já mostra essa
// entrada como base, por ambiente e item. Dados: dados/importarGuess.ts.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConta } from '../conta';
import { buscarImoveis, importadas, importarZip, lerZipGuess, type ImovelAchado, type Importada, type ZipLido } from '../dados/importarGuess';
import type { TipoGuess } from '../dados/guess';
import { Icone } from '../ui/Icone';
import { Topo } from '../ui/Layout';
import { Vazio, useAviso } from '../ui/comum';
import { mensagemErro } from '../util';
import './importar-guess.css';

type Situacao = 'lendo' | 'pronto' | 'enviando' | 'feito' | 'erro';
interface Cartao {
  chave: string;
  nome: string;
  situacao: Situacao;
  erro?: string;
  zip?: ZipLido;
  tipo: TipoGuess;
  opcoes: ImovelAchado[];
  escolha: number; // índice em opcoes; -1 = digitar
  manual: { codigo: string; endereco: string; empresa: string };
  feitas: number;
  total: number;
  resultado?: { fotos: number; falharam: number; regravada: boolean };
}

const ROTULO_TIPO: Record<TipoGuess, string> = { entrada: 'Entrada', constatacao: 'Constatação', saida: 'Saída' };
const dataBR = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const diaBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

function imovelDoCartao(c: Cartao): { endereco: string; empresa: string } | null {
  if (c.escolha >= 0 && c.opcoes[c.escolha]) return { endereco: c.opcoes[c.escolha].imovel, empresa: c.opcoes[c.escolha].empresa };
  const cod = c.manual.codigo.replace(/\D/g, '');
  const end = c.manual.endereco.trim().toUpperCase();
  const emp = c.manual.empresa.trim().toUpperCase();
  if (!cod || !end || !emp) return null;
  return { endereco: `${cod.padStart(5, '0')} - ${end.replace(/^\d+\s*-\s*/, '')}`, empresa: emp };
}

export default function ImportarGuess() {
  const conta = useConta();
  const aviso = useAviso();
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [lista, setLista] = useState<Importada[] | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const muda = (chave: string, f: (c: Cartao) => Partial<Cartao>) => setCartoes((cs) => cs.map((c) => (c.chave === chave ? { ...c, ...f(c) } : c)));

  const recarregarLista = () => importadas().then(setLista).catch(() => setLista([]));
  useEffect(() => { recarregarLista(); }, []);

  async function adicionar(arquivos: FileList | File[]) {
    const zips = [...arquivos].filter((f) => /\.zip$/i.test(f.name) || f.type.includes('zip'));
    if (!zips.length) { aviso('Escolha arquivos .zip exportados da Guess.', true); return; }
    for (const f of zips) {
      const chave = `${f.name}-${f.size}-${f.lastModified}`;
      if (cartoes.some((c) => c.chave === chave)) continue;
      setCartoes((cs) => [...cs, { chave, nome: f.name, situacao: 'lendo', tipo: 'entrada', opcoes: [], escolha: -1,
        manual: { codigo: '', endereco: '', empresa: '' }, feitas: 0, total: 0 }]);
      try {
        const zip = await lerZipGuess(f);
        const opcoes = zip.codigo ? await buscarImoveis(zip.codigo) : [];
        muda(chave, () => ({ situacao: 'pronto', zip, tipo: zip.tipo, opcoes, escolha: opcoes.length ? 0 : -1,
          manual: { codigo: zip.codigo ?? '', endereco: '', empresa: '' }, total: zip.plano.fotos.length }));
      } catch (e) {
        muda(chave, () => ({ situacao: 'erro', erro: mensagemErro(e) }));
      }
    }
  }

  async function importar(c: Cartao) {
    const im = imovelDoCartao(c);
    if (!c.zip || !im) { aviso('Escolha o imóvel antes de importar.', true); return; }
    muda(c.chave, () => ({ situacao: 'enviando', feitas: 0, erro: undefined }));
    try {
      const r = await importarZip(c.zip, c.tipo, im, (feitas, total) => muda(c.chave, () => ({ feitas, total })));
      muda(c.chave, () => ({ situacao: 'feito', resultado: r }));
      aviso(r.falharam ? `Importada com ${r.falharam} foto(s) que não subiram.` : 'Entrada importada.', r.falharam > 0);
      recarregarLista();
    } catch (e) {
      muda(c.chave, () => ({ situacao: 'pronto', erro: mensagemErro(e) }));
    }
  }

  const prontos = cartoes.filter((c) => c.situacao === 'pronto' && imovelDoCartao(c));
  async function importarTodos() {
    for (const c of prontos) await importar(c);
  }

  if (!conta.gestor) return <Vazio texto="Só a equipe da Renova pode importar vistorias." icone="cadeado" />;

  return (
    <div className="ig">
      <Topo titulo="Importar entrada da Guess" voltar={{ para: '/vistorias', texto: 'Vistorias' }}
        sub="Entradas feitas na Guess viram base de comparação na saída: o vistoriador vê as fotos e o texto por ambiente no app">
        {prontos.length > 1 && <button className="btn btn-primario" onClick={importarTodos}><Icone nome="ok" tam={16} />Importar as {prontos.length} prontas</button>}
      </Topo>

      <div className={`ig-soltar${arrastando ? ' on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); adicionar(e.dataTransfer.files); }}>
        <Icone nome="foto" tam={28} />
        <div>
          <b>Arraste aqui os ZIPs exportados da Guess</b>
          <span>Um ZIP por vistoria, com o JSON e as fotos. Pode soltar vários de uma vez.</span>
        </div>
        <button className="btn" onClick={() => entrada.current?.click()}>Escolher arquivos</button>
        <input ref={entrada} type="file" accept=".zip,application/zip" multiple hidden onChange={(e) => { if (e.target.files) adicionar(e.target.files); e.target.value = ''; }} />
      </div>

      <ol className="ig-passos" aria-label="Como funciona">
        <li><b>1</b>Solte o ZIP: o painel lê o JSON e acha o imóvel pelo código do nome do arquivo.</li>
        <li><b>2</b>Confira o imóvel e a imobiliária: é por eles que a saída encontra esta entrada.</li>
        <li><b>3</b>Importe: as fotos sobem já organizadas por ambiente e item. Não entra na revisão nem na cobrança.</li>
      </ol>

      {cartoes.map((c) => <CartaoZip key={c.chave} c={c} muda={(f) => muda(c.chave, f)} importar={() => importar(c)}
        remover={() => setCartoes((cs) => cs.filter((x) => x.chave !== c.chave))} />)}

      <section className="ig-lista">
        <h2>Importadas recentemente</h2>
        {lista === null ? <p className="suave">Carregando…</p> : lista.length === 0 ? <p className="suave">Nenhuma entrada da Guess importada ainda.</p> : (
          <div className="ig-tabela" role="table">
            <div className="ig-lin cab" role="row"><span>Imóvel</span><span>Imobiliária</span><span>Feita na Guess</span><span>Fotos</span><span>Importada</span></div>
            {lista.map((l) => (
              <div className="ig-lin" role="row" key={l.id}>
                <span title={l.endereco}><b>{l.endereco.split(' - ')[0]}</b> {l.endereco.split(' - ').slice(1).join(' - ')}</span>
                <span>{l.imobiliaria}</span>
                <span>{ROTULO_TIPO[l.tipo as TipoGuess] ?? l.tipo} · {dataBR(l.feita_em)}</span>
                <span>{l.fotos}</span>
                <span>{dataBR(l.importada_em)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="suave ig-rodape">A saída acha a entrada pelo código do imóvel e pela imobiliária. Se o código mudar na imobiliária, a saída também procura pelo endereço. <Link to="/vistorias">Voltar para Vistorias</Link></p>
    </div>
  );
}

function CartaoZip({ c, muda, importar, remover }: { c: Cartao; muda: (f: (c: Cartao) => Partial<Cartao>) => void; importar: () => void; remover: () => void }) {
  const r = c.zip?.resumo;
  const im = imovelDoCartao(c);
  const pct = c.total ? Math.round((c.feitas / c.total) * 100) : 0;
  return (
    <article className={`ig-cartao s-${c.situacao}`}>
      <header>
        <div className="cresce">
          <div className="ig-arq">{c.nome}</div>
          {c.zip && <h3>{ROTULO_TIPO[c.tipo]} · {c.zip.codigo ?? 'sem código'} · feita em {dataBR(r?.inicio)}</h3>}
        </div>
        {c.situacao === 'feito' ? <span className="ig-selo ok"><Icone nome="ok" tam={14} />Importada</span>
          : c.situacao === 'enviando' ? <span className="ig-selo">Enviando…</span>
          : c.situacao === 'erro' ? <span className="ig-selo bad">Não deu</span>
          : c.situacao === 'lendo' ? <span className="ig-selo">Lendo o ZIP…</span> : null}
        {c.situacao !== 'enviando' && <button className="btn-icone" title="Tirar da lista" onClick={remover}><Icone nome="fechar" tam={16} /></button>}
      </header>

      {c.situacao === 'erro' && <p className="ig-erro">{c.erro}</p>}

      {r && (
        <>
          <div className="ig-numeros">
            <div><b>{r.ambientes.length}</b><span>ambientes</span></div>
            <div><b>{r.itens}</b><span>itens</span></div>
            <div><b>{r.fotos}</b><span>fotos ligadas</span></div>
            <div><b>{r.semArquivo.length}</b><span>faltando no ZIP</span></div>
          </div>
          <ul className="ig-ambs">
            {r.ambientes.map((a, i) => <li key={i}><span>{a.nome}</span><small>{a.itens} {a.itens === 1 ? 'item' : 'itens'} · {a.fotos} fotos</small></li>)}
          </ul>

          {c.situacao !== 'feito' && (
            <div className="ig-imovel">
              <div className="ig-campo">
                <label>Tipo</label>
                <select value={c.tipo} disabled={c.situacao === 'enviando'} onChange={(e) => muda(() => ({ tipo: e.target.value as TipoGuess }))}>
                  <option value="entrada">Entrada</option>
                  <option value="constatacao">Constatação</option>
                </select>
              </div>
              <div className="ig-campo cresce">
                <label>Imóvel e imobiliária</label>
                <select value={c.escolha} disabled={c.situacao === 'enviando'} onChange={(e) => muda(() => ({ escolha: Number(e.target.value) }))}>
                  {c.opcoes.map((o, i) => <option key={i} value={i}>{o.empresa} — {o.imovel} (última {diaBR(o.ultima)}, {o.fonte})</option>)}
                  <option value={-1}>Digitar outro imóvel…</option>
                </select>
                {c.opcoes.length === 0 && <small className="ig-aviso">Não achei o código {c.zip?.codigo ?? ''} na agenda, na cobrança nem no app. Digite abaixo como está na agenda.</small>}
              </div>
              {c.escolha === -1 && (
                <div className="ig-manual">
                  <input placeholder="Código (ex.: 02599)" value={c.manual.codigo} onChange={(e) => muda((x) => ({ manual: { ...x.manual, codigo: e.target.value } }))} />
                  <input className="cresce" placeholder="Endereço como na agenda (ex.: RUA JOAO WAGNER WEY 1565)" value={c.manual.endereco} onChange={(e) => muda((x) => ({ manual: { ...x.manual, endereco: e.target.value } }))} />
                  <input placeholder="Imobiliária (como na agenda)" value={c.manual.empresa} onChange={(e) => muda((x) => ({ manual: { ...x.manual, empresa: e.target.value } }))} />
                </div>
              )}
            </div>
          )}

          {c.situacao === 'enviando' && (
            <div className="ig-barra" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${pct}%` }} /><span>Enviando fotos {c.feitas} de {c.total}</span>
            </div>
          )}
          {c.erro && c.situacao === 'pronto' && <p className="ig-erro">{c.erro}</p>}
          {c.situacao === 'feito' && c.resultado && (
            <p className="ig-ok">
              {c.resultado.regravada ? 'Regravada' : 'Importada'} com {c.resultado.fotos} fotos{c.resultado.falharam ? ` (${c.resultado.falharam} não subiram: importe o mesmo ZIP de novo para completar)` : ''}.
              Na saída de <b>{im?.endereco.split(' - ')[0]}</b> ({im?.empresa}), o app já mostra esta entrada.
            </p>
          )}
          {c.situacao === 'pronto' && (
            <div className="ig-acoes">
              <button className="btn btn-primario" disabled={!im} onClick={importar}><Icone nome="ok" tam={16} />Importar {r.fotos} fotos</button>
            </div>
          )}
        </>
      )}
    </article>
  );
}
