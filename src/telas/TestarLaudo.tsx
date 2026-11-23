// Vistorias › Testar leitura de laudo (Tiago, 23/11/2026). Solte um ou vários PDFs de vistoria de qualquer empresa:
// a NOVA lê cada um (um por vez, a mesma leitura que a saída usa) e a tela mostra ambientes, itens, medidores, chaves,
// avisos e confiança, com o PDF para comparar. Serve para conferir laudos de outras empresas antes de usar numa saída.
import { useEffect, useRef, useState } from 'react';
import { useConta } from '../conta';
import { leituraCompleta, leiturasAntigas, lerLaudo, type LaudoLido, type LeituraAntiga } from '../dados/testarLaudo';
import { Icone } from '../ui/Icone';
import { Topo } from '../ui/Layout';
import { Vazio } from '../ui/comum';
import { mensagemErro } from '../util';
import './importar-guess.css';

interface Linha {
  chave: string;
  arquivo: File;
  url: string;
  situacao: 'fila' | 'lendo' | 'ok' | 'erro';
  inicio?: number;
  segundos?: number;
  laudo?: LaudoLido;
  erro?: string;
}

const ROT_CONF: Record<string, string> = { alta: 'Confiança alta', media: 'Confiança média', baixa: 'Confiança baixa' };
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const contarItens = (l: LaudoLido) => l.ambientes.reduce((n, a) => n + a.itens.length, 0);

export default function TestarLaudo() {
  const conta = useConta();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [antigas, setAntigas] = useState<LeituraAntiga[] | null>(null);
  const [antigaAberta, setAntigaAberta] = useState<{ id: string; laudo: LaudoLido | null } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [agora, setAgora] = useState(Date.now());
  const entrada = useRef<HTMLInputElement>(null);
  const rodando = useRef(false);
  const muda = (chave: string, p: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...p } : l)));

  const recarregar = () => leiturasAntigas().then(setAntigas).catch(() => setAntigas([]));
  useEffect(() => { recarregar(); }, []);
  useEffect(() => {
    if (!linhas.some((l) => l.situacao === 'lendo')) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [linhas]);

  // Um por vez: a leitura de um laudo grande leva de 20 s a 2 min.
  useEffect(() => {
    if (rodando.current) return;
    const prox = linhas.find((l) => l.situacao === 'fila');
    if (!prox) return;
    rodando.current = true;
    const ini = Date.now();
    muda(prox.chave, { situacao: 'lendo', inicio: ini });
    lerLaudo(prox.arquivo)
      .then((r) => { muda(prox.chave, { situacao: 'ok', laudo: r.laudo, segundos: Math.round((Date.now() - ini) / 1000) }); recarregar(); })
      .catch((e) => muda(prox.chave, { situacao: 'erro', erro: mensagemErro(e), segundos: Math.round((Date.now() - ini) / 1000) }))
      .finally(() => { rodando.current = false; setLinhas((ls) => [...ls]); });
  }, [linhas]);

  function adicionar(fs: FileList | File[]) {
    const pdfs = [...fs].filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    setLinhas((ls) => [...ls, ...pdfs.filter((f) => !ls.some((l) => l.chave === `${f.name}-${f.size}`)).map((f) => ({
      chave: `${f.name}-${f.size}`, arquivo: f, url: URL.createObjectURL(f), situacao: 'fila' as const,
    }))]);
  }

  async function abrirAntiga(id: string) {
    if (antigaAberta?.id === id) { setAntigaAberta(null); return; }
    setAntigaAberta({ id, laudo: null });
    const l = await leituraCompleta(id).catch(() => null);
    setAntigaAberta({ id, laudo: l });
  }

  if (!conta.gestor) return <Vazio texto="Só a equipe da Renova pode testar a leitura de laudos." icone="cadeado" />;

  return (
    <div className="ig">
      <Topo titulo="Testar leitura de laudo" voltar={{ para: '/vistorias', texto: 'Vistorias' }}
        sub="Confira como a NOVA lê o laudo de qualquer empresa antes de usá-lo como entrada numa saída. Cada leitura custa centavos." />

      <div className={`ig-soltar${arrastando ? ' on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); adicionar(e.dataTransfer.files); }}>
        <Icone nome="vistoria" tam={28} />
        <div>
          <b>Solte aqui os PDFs de vistoria</b>
          <span>Pode soltar vários: a NOVA lê um de cada vez (de 20 segundos a 2 minutos cada). Até ~15 MB por PDF.</span>
        </div>
        <button className="btn" onClick={() => entrada.current?.click()}>Escolher PDFs</button>
        <input ref={entrada} type="file" accept=".pdf,application/pdf" multiple hidden onChange={(e) => { if (e.target.files) adicionar(e.target.files); e.target.value = ''; }} />
      </div>

      {linhas.map((l) => (
        <article key={l.chave} className={`ig-cartao s-${l.situacao === 'ok' ? 'feito' : l.situacao === 'erro' ? 'erro' : 'pronto'}`}>
          <header>
            <div className="cresce">
              <div className="ig-arq">{l.arquivo.name}</div>
              {l.laudo ? (
                <h3>{l.laudo.empresa || 'Empresa não informada'} · {l.laudo.tipo || 'tipo?'} · {l.laudo.data || 'sem data'}</h3>
              ) : <h3>{l.situacao === 'fila' ? 'Na fila' : l.situacao === 'lendo' ? `Lendo… ${Math.round((agora - (l.inicio ?? agora)) / 1000)} s` : 'Não deu para ler'}</h3>}
            </div>
            {l.laudo && <span className={`ig-selo ${l.laudo.confianca === 'alta' ? 'ok' : l.laudo.confianca === 'baixa' ? 'bad' : ''}`}>{ROT_CONF[l.laudo.confianca] ?? l.laudo.confianca}</span>}
            <a className="btn btn-p" href={l.url} target="_blank" rel="noreferrer">Abrir o PDF</a>
          </header>
          {l.erro && <p className="ig-erro">{l.erro}</p>}
          {l.laudo && (
            <>
              <div className="ig-numeros">
                <div><b>{l.laudo.ambientes.length}</b><span>ambientes</span></div>
                <div><b>{contarItens(l.laudo)}</b><span>itens</span></div>
                <div><b>{l.laudo.medidores.length}</b><span>medidores</span></div>
                <div><b>{l.segundos ?? '—'} s</b><span>tempo da leitura</span></div>
              </div>
              <p className="suave" style={{ margin: '0 0 8px', fontSize: 13 }}>
                {l.laudo.endereco || 'Endereço não lido'}{l.laudo.codigoImovel ? ` · código ${l.laudo.codigoImovel}` : ''}{l.laudo.tipoImovel ? ` · ${l.laudo.tipoImovel}` : ''}
                {l.laudo.chaves?.descricao ? ` · chaves: ${l.laudo.chaves.descricao}` : ''}
              </p>
              {l.laudo.avisos.length > 0 && <ul className="tl-avisos">{l.laudo.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
              <button className="btn btn-p" onClick={() => setAberta(aberta === l.chave ? null : l.chave)}>
                {aberta === l.chave ? 'Esconder' : 'Ver'} ambientes e itens
              </button>
              {aberta === l.chave && <Detalhe laudo={l.laudo} />}
            </>
          )}
        </article>
      ))}

      <section className="ig-lista">
        <h2>Leituras gravadas</h2>
        {antigas === null ? <p className="suave">Carregando…</p> : antigas.length === 0 ? <p className="suave">Nenhuma leitura gravada ainda.</p> : (
          <div className="ig-tabela" role="table">
            <div className="ig-lin cab tl-lin" role="row"><span>Arquivo</span><span>Endereço lido</span><span>Ambientes / itens</span><span>Confiança</span><span>Quando</span></div>
            {antigas.map((a) => (
              <div key={a.id}>
                <button className="ig-lin tl-lin tl-botao" role="row" onClick={() => abrirAntiga(a.id)}>
                  <span title={a.nome_arquivo ?? ''}>{a.nome_arquivo ?? '—'}</span>
                  <span title={a.endereco ?? ''}>{a.endereco ?? '—'}</span>
                  <span>{a.ambientes} / {a.itens}</span>
                  <span>{a.confianca ?? '—'}</span>
                  <span>{dataHora(a.criado_em)}</span>
                </button>
                {antigaAberta?.id === a.id && (antigaAberta.laudo ? <div className="tl-dentro"><Detalhe laudo={antigaAberta.laudo} /></div> : <p className="suave tl-dentro">Abrindo…</p>)}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Detalhe({ laudo }: { laudo: LaudoLido }) {
  return (
    <div className="tl-detalhe">
      {laudo.medidores.length > 0 && (
        <div className="tl-amb">
          <h4>Medidores</h4>
          {laudo.medidores.map((m, i) => (
            <p key={i}><b>{m.tipo}</b> {m.naoPossui ? 'não possui' : m.ligado === true ? 'ligado' : m.ligado === false ? 'desligado' : ''}{m.numero ? ` · nº ${m.numero}` : ''}{m.leitura ? ` · leitura ${m.leitura}` : ''}</p>
          ))}
        </div>
      )}
      {laudo.ambientes.map((a, i) => (
        <div className="tl-amb" key={i}>
          <h4>{a.numero ? `${a.numero}. ` : ''}{a.nome} <small>({a.itens.length} {a.itens.length === 1 ? 'item' : 'itens'})</small></h4>
          {a.itens.map((it, j) => (
            <p key={j} className={it.subitem ? 'sub' : ''}><b>{it.numero ? `${it.numero} ` : ''}{it.nome}</b>{it.texto ? `: ${it.texto}` : ' (sem texto)'}</p>
          ))}
        </div>
      ))}
      {laudo.consideracoes && <div className="tl-amb"><h4>Considerações</h4><p>{laudo.consideracoes}</p></div>}
    </div>
  );
}
