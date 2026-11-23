// Vistorias › Importar entrada da Guess (Tiago, 23/11/2026). Uma vistoria por vez: solte o ZIP (JSON + fotos) e o PDF
// da mesma vistoria. O nome do PDF traz imobiliária, código e endereço; o painel confere o endereço e decide o destino:
//   - já tem SAÍDA agendada com o mesmo código e o endereço bate → liga a entrada a ela e atribui o vistoriador;
//   - não tem saída → a entrada fica guardada e ligada ao imóvel do cadastro (cadastra do zero se não existir);
//     "Agendar saída" abre o agendamento com o imóvel, e a vistoria inicial já vem com esta entrada;
//   - código igual com endereço diferente → não liga sozinho: mostra os dois endereços para decidir.
// Dados: dados/importarGuess.ts · dados/guess.ts · banco: backend/supabase/sql/guess_importar_zip.sql.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { enderecoBate, infoDoPdf, tipoCadastro, type InfoPdf, type TipoGuess } from '../dados/guess';
import {
  buscarImoveis, definirImovel, importadas, importarZip, ligarSaida, lerZipGuess, saidasAgendadas,
  type ImovelAchado, type Importada, type SaidaAgendada, type ZipLido,
} from '../dados/importarGuess';
import type { Imobiliaria, Imovel } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { FormImovel, ResumoImovel } from '../ui/Imovel';
import { Topo } from '../ui/Layout';
import { Vazio, useAviso, useCarregar } from '../ui/comum';
import { mensagemErro } from '../util';
import './importar-guess.css';

const ROTULO_TIPO: Record<TipoGuess, string> = { entrada: 'Entrada', constatacao: 'Constatação', saida: 'Saída' };
const dataHora = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const diaBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const horaDe = (inicio: string | null) => (inicio && /T\d{2}:\d{2}/.test(inicio) ? inicio.slice(11, 16) : inicio || '');
const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

interface Atual {
  zip: ZipLido | null;
  pdf: InfoPdf | null;
  pdfNome: string | null;
  lendo: boolean;
  erro: string | null;
}

export default function ImportarGuess() {
  const conta = useConta();
  const [atual, setAtual] = useState<Atual>({ zip: null, pdf: null, pdfNome: null, lendo: false, erro: null });
  const [rodada, setRodada] = useState(0); // "Próxima vistoria" zera tudo
  const [lista, setLista] = useState<Importada[] | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const recarregarLista = () => importadas().then(setLista).catch(() => setLista([]));
  useEffect(() => { recarregarLista(); }, []);

  async function receber(arquivos: FileList | File[]) {
    const fs = [...arquivos];
    const zip = fs.find((f) => /\.zip$/i.test(f.name) || f.type.includes('zip'));
    const pdf = fs.find((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!zip && !pdf) { setAtual((a) => ({ ...a, erro: 'Solte o ZIP e o PDF da vistoria exportados da Guess.' })); return; }
    if (fs.filter((f) => /\.zip$/i.test(f.name)).length > 1) { setAtual((a) => ({ ...a, erro: 'Uma vistoria por vez: solte um ZIP só (e o PDF dele).' })); return; }
    if (pdf) {
      const info = infoDoPdf(pdf.name);
      setAtual((a) => ({ ...a, pdf: info, pdfNome: pdf.name, erro: info ? null : 'Não reconheci o nome deste PDF. Use o PDF exportado da Guess (com o nome original).' }));
    }
    if (zip) {
      setAtual((a) => ({ ...a, lendo: true, zip: null, erro: null }));
      try {
        const z = await lerZipGuess(zip);
        setAtual((a) => ({ ...a, zip: z, lendo: false }));
      } catch (e) {
        setAtual((a) => ({ ...a, lendo: false, erro: mensagemErro(e) }));
      }
    }
  }

  function proxima() {
    setAtual({ zip: null, pdf: null, pdfNome: null, lendo: false, erro: null });
    setRodada((r) => r + 1);
  }

  if (!conta.gestor) return <Vazio texto="Só a equipe da Renova pode importar vistorias." icone="cadeado" />;

  const codPdf = atual.pdf?.codigo ?? null;
  const codZip = atual.zip?.codigo ?? null;
  const conflito = !!(codPdf && codZip && codPdf !== codZip);

  return (
    <div className="ig">
      <Topo titulo="Importar entrada da Guess" voltar={{ para: '/vistorias', texto: 'Vistorias' }}
        sub="Uma vistoria por vez: a entrada da Guess vira base de comparação na saída, com as fotos por ambiente e item no app" />

      <div className={`ig-soltar${arrastando ? ' on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); receber(e.dataTransfer.files); }}>
        <Icone nome="foto" tam={28} />
        <div>
          <b>Solte aqui o ZIP e o PDF de uma vistoria</b>
          <span>
            ZIP: {atual.zip ? <em>{atual.zip.nomeArquivo}</em> : atual.lendo ? 'lendo…' : 'falta'} · PDF: {atual.pdfNome ? <em>{atual.pdfNome.replace(/^[0-9a-f]{8}-/i, '')}</em> : 'falta (é ele que traz o endereço)'}
          </span>
        </div>
        <button className="btn" onClick={() => entrada.current?.click()}>Escolher arquivos</button>
        <input ref={entrada} type="file" accept=".zip,.pdf,application/zip,application/pdf" multiple hidden
          onChange={(e) => { if (e.target.files) receber(e.target.files); e.target.value = ''; }} />
      </div>
      {atual.erro && <p className="ig-erro">{atual.erro}</p>}
      {conflito && <p className="ig-erro">O ZIP é do imóvel {codZip} e o PDF é do {codPdf}. Solte o PDF da mesma vistoria.</p>}

      {atual.zip && !conflito
        ? <Vistoria key={`${rodada}-${atual.zip.json.idvistoria}-${atual.pdfNome ?? ''}`} zip={atual.zip} pdf={atual.pdf}
            aoTerminar={recarregarLista} proxima={proxima} />
        : !atual.lendo && (
          <ol className="ig-passos" aria-label="Como funciona">
            <li><b>1</b>Na Guess, exporte a vistoria: o ZIP (com o JSON e as fotos) e o PDF.</li>
            <li><b>2</b>Solte os dois aqui. O painel confere imobiliária, código e endereço.</li>
            <li><b>3</b>Se já tem saída agendada, liga a entrada a ela e você atribui o vistoriador. Se não tem, guarda e cadastra o imóvel.</li>
          </ol>
        )}

      <section className="ig-lista">
        <h2>Importadas recentemente</h2>
        {lista === null ? <p className="suave">Carregando…</p> : lista.length === 0 ? <p className="suave">Nenhuma entrada da Guess importada ainda.</p> : (
          <div className="ig-tabela" role="table">
            <div className="ig-lin cab" role="row"><span>Imóvel</span><span>Imobiliária</span><span>Feita na Guess</span><span>Fotos</span><span>Importada</span></div>
            {lista.map((l) => (
              <div className="ig-lin" role="row" key={l.id}>
                <span title={l.endereco}><b>{l.endereco.split(' - ')[0]}</b> {l.endereco.split(' - ').slice(1).join(' - ')}</span>
                <span>{l.imobiliaria}</span>
                <span>{ROTULO_TIPO[l.tipo as TipoGuess] ?? l.tipo} · {dataHora(l.feita_em)}</span>
                <span>{l.fotos}</span>
                <span>{dataHora(l.importada_em)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

type Destino = { tipo: 'saida'; saida: SaidaAgendada } | { tipo: 'guardar' };

function Vistoria({ zip, pdf, aoTerminar, proxima }: { zip: ZipLido; pdf: InfoPdf | null; aoTerminar: () => void; proxima: () => void }) {
  const aviso = useAviso();
  const r = zip.resumo;
  const codigo = pdf?.codigo ?? zip.codigo;
  const [tipo, setTipo] = useState<TipoGuess>(zip.tipo === 'saida' ? 'entrada' : zip.tipo);
  const busca = useCarregar(async () => {
    if (!codigo) return { saidas: [] as SaidaAgendada[], historico: [] as ImovelAchado[], imobs: [] as Imobiliaria[] };
    const [saidas, historico, imobs] = await Promise.all([saidasAgendadas(codigo), buscarImoveis(codigo), dados.imobiliarias().catch(() => [] as Imobiliaria[])]);
    return { saidas, historico, imobs };
  }, [codigo]);
  const saidas = busca.dados?.saidas ?? [];
  const historico = busca.dados?.historico ?? [];

  // Imobiliária: pelo nome do PDF ("AE_PATRIM_NIO" → AE PATRIMÔNIO); sem PDF, pelo histórico do código.
  const imob = useMemo(() => {
    const lista = busca.dados?.imobs ?? [];
    if (pdf) {
      const re = new RegExp(`^${pdf.empresaPadrao}$`, 'i');
      const achada = lista.find((i) => re.test(i.nome) || re.test(sem(i.nome)));
      if (achada) return achada;
    }
    const nomeHist = historico[0]?.empresa;
    return nomeHist ? lista.find((i) => sem(i.nome) === sem(nomeHist)) ?? null : null;
  }, [busca.dados, pdf, historico]);
  // Histórico do código só vale se for da mesma imobiliária e o endereço bater (o código se repete entre imobiliárias).
  const letras = (x: string) => sem(x).replace(/[^A-Z]/g, '').slice(0, 8);
  const histBom = historico.find((h) => (!imob || letras(h.empresa) === letras(imob.nome)) && enderecoBate(pdf, h.imovel) !== 'diferente') ?? null;

  const conferidas = saidas.map((s) => ({ s, end: enderecoBate(pdf, s.imovel) }));
  const [destino, setDestino] = useState<Destino | null>(null);
  const [confirmaDiferente, setConfirmaDiferente] = useState(false);
  useEffect(() => {
    if (destino || busca.carregando) return;
    const boa = conferidas.find((c) => c.end !== 'diferente');
    setDestino(boa ? { tipo: 'saida', saida: boa.s } : { tipo: 'guardar' });
  }, [busca.carregando, conferidas, destino]);

  // Imóvel do cadastro (para guardar a entrada e agendar a saída depois).
  const [imovel, setImovel] = useState<Imovel | null>(null);
  const [cadastrando, setCadastrando] = useState(false);
  const cad = useCarregar(async () => {
    if (!pdf?.logradouro) return [] as Imovel[];
    const l = await dados.buscarImoveis(`${pdf.logradouro} ${pdf.numero ?? ''}`.trim(), imob ? { imobId: imob.id } : undefined).catch(() => [] as Imovel[]);
    return l.filter((i) => enderecoBate(pdf, `${i.logradouro} ${i.numero ?? ''}`) === 'bate');
  }, [pdf?.logradouro, pdf?.numero, imob?.id]);
  useEffect(() => { if (!imovel && cad.dados?.length) setImovel(cad.dados[0]); }, [cad.dados, imovel]);

  // Vistoriador (só quando a saída escolhida ainda não tem).
  const equipe = useCarregar(() => dados.equipeRegioes().then((e) => e.vistoriadores).catch(() => []), []);
  const [vist, setVist] = useState<string>('auto');

  const [fase, setFase] = useState<'conferir' | 'enviando' | 'feito'>('conferir');
  const [prog, setProg] = useState({ feitas: 0, total: 0 });
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ fotos: number; falharam: number; regravada: boolean; vistoriaId: string; saida: SaidaAgendada | null; vistNome: string | null } | null>(null);

  const saidaEscolhida = destino?.tipo === 'saida' ? destino.saida : null;
  const endSaida = saidaEscolhida ? enderecoBate(pdf, saidaEscolhida.imovel) : null;
  const precisaConfirmar = endSaida === 'diferente' && !confirmaDiferente;

  // Como a entrada fica gravada: endereço e imobiliária iguais aos da agenda (é por eles que o app acha na saída).
  const enderecoGravar = saidaEscolhida?.imovel
    ?? histBom?.imovel
    ?? (codigo && pdf ? `${codigo} - ${pdf.idCliente ? `ID ${pdf.idCliente} ` : ''}${sem(pdf.logradouro)} ${pdf.numero ?? ''}`.trim() : null);
  const empresaGravar = saidaEscolhida?.empresa ?? histBom?.empresa ?? imob?.nome ?? null;
  const podeImportar = !!enderecoGravar && !!empresaGravar && !precisaConfirmar && fase === 'conferir' && !busca.carregando;

  async function importar() {
    if (!enderecoGravar || !empresaGravar) return;
    setErro(null);
    setFase('enviando');
    try {
      const res = await importarZip(zip, tipo, { endereco: enderecoGravar, empresa: empresaGravar, imovelId: imovel?.id ?? null },
        (feitas, total) => setProg({ feitas, total }));
      let vistNome: string | null = null;
      if (saidaEscolhida) {
        await ligarSaida(saidaEscolhida.id, res.id, endSaida === 'diferente');
        if (!saidaEscolhida.vist_email && saidaEscolhida.id !== 'demo-saida') {
          if (vist === 'auto') {
            const a = await dados.atribuirAuto(saidaEscolhida.id).catch(() => null);
            vistNome = a?.vist_nome ?? a?.vist_email ?? null;
          } else if (vist) {
            await dados.atribuirVistoriador(saidaEscolhida.id, vist);
            vistNome = equipe.dados?.find((v) => v.email === vist)?.nome ?? vist;
          }
        } else if (saidaEscolhida.id === 'demo-saida') {
          vistNome = vist === 'auto' ? 'Reginaldo (automático)' : equipe.dados?.find((v) => v.email === vist)?.nome ?? null;
        }
      }
      if (imovel?.id) await definirImovel(res.id, imovel.id).catch((e) => aviso(mensagemErro(e), true));
      setResultado({ ...res, vistoriaId: res.id, saida: saidaEscolhida, vistNome });
      setFase('feito');
      aoTerminar();
    } catch (e) {
      setErro(mensagemErro(e));
      setFase('conferir');
    }
  }

  const pct = prog.total ? Math.round((prog.feitas / prog.total) * 100) : 0;

  return (
    <article className={`ig-cartao s-${fase === 'feito' ? 'feito' : 'pronto'}`}>
      <header>
        <div className="cresce">
          <div className="ig-arq">{zip.nomeArquivo}</div>
          <h3>{ROTULO_TIPO[tipo]} · {codigo ?? 'sem código'} · feita na Guess em {dataHora(r.inicio)}</h3>
        </div>
        {fase === 'feito' && <span className="ig-selo ok"><Icone nome="ok" tam={14} />Importada</span>}
      </header>

      <div className="ig-numeros">
        <div><b>{r.ambientes.length}</b><span>ambientes</span></div>
        <div><b>{r.itens}</b><span>itens</span></div>
        <div><b>{r.fotos}</b><span>fotos ligadas</span></div>
        <div><b>{r.semArquivo.length}</b><span>faltando no ZIP</span></div>
      </div>
      <ul className="ig-ambs">
        {r.ambientes.map((a, i) => <li key={i}><span>{a.nome}</span><small>{a.itens} {a.itens === 1 ? 'item' : 'itens'} · {a.fotos} fotos</small></li>)}
      </ul>

      {/* 1. Imóvel */}
      <section className="ig-bloco">
        <h4><b>1</b>Imóvel</h4>
        {pdf ? (
          <div className="ig-imv">
            <div><span>Imobiliária</span><b>{imob?.nome ?? <em className="ig-aviso">não achei "{pdf.empresaTexto}" no cadastro</em>}</b></div>
            <div><span>Código</span><b>{codigo}{pdf.idCliente ? ` · Id na imobiliária ${pdf.idCliente}` : ''}</b></div>
            <div className="largo"><span>Endereço (PDF da Guess)</span><b>{pdf.enderecoTexto}</b></div>
          </div>
        ) : (
          <p className="ig-aviso">Sem o PDF não dá para conferir o endereço. Solte o PDF desta vistoria (mesmo código) junto ou depois do ZIP.</p>
        )}
        <div className="ig-campo" style={{ maxWidth: 220, marginTop: 8 }}>
          <label>Tipo da vistoria da Guess</label>
          <select value={tipo} disabled={fase !== 'conferir'} onChange={(e) => setTipo(e.target.value as TipoGuess)}>
            <option value="entrada">Entrada</option>
            <option value="constatacao">Constatação</option>
          </select>
        </div>
      </section>

      {/* 2. Destino */}
      <section className="ig-bloco">
        <h4><b>2</b>Para onde vai</h4>
        {busca.carregando ? <p className="suave">Procurando saída agendada para {codigo}…</p> : (
          <div className="ig-destinos">
            {conferidas.map(({ s, end }) => (
              <label key={s.id} className={`ig-dest${destino?.tipo === 'saida' && destino.saida.id === s.id ? ' on' : ''}`}>
                <input type="radio" name="dest" disabled={fase !== 'conferir'} checked={destino?.tipo === 'saida' && destino.saida.id === s.id}
                  onChange={() => { setDestino({ tipo: 'saida', saida: s }); setConfirmaDiferente(false); }} />
                <div className="cresce">
                  <b>Saída agendada · {diaBR(s.dia)} {horaDe(s.inicio)}</b>
                  <span>{s.empresa} — {s.imovel}</span>
                  <span>{s.vist_nome || s.vist_email ? `Vistoriador: ${s.vist_nome || s.vist_email}` : 'Sem vistoriador'}</span>
                </div>
                <span className={`ig-selo ${end === 'bate' ? 'ok' : end === 'diferente' ? 'bad' : ''}`}>
                  {end === 'bate' ? 'Endereço bate' : end === 'diferente' ? 'Endereço diferente' : 'Sem PDF para conferir'}
                </span>
              </label>
            ))}
            <label className={`ig-dest${destino?.tipo === 'guardar' ? ' on' : ''}`}>
              <input type="radio" name="dest" disabled={fase !== 'conferir'} checked={destino?.tipo === 'guardar'} onChange={() => setDestino({ tipo: 'guardar' })} />
              <div className="cresce">
                <b>{saidas.length ? 'Não ligar a nenhuma saída agora' : `Nenhuma saída agendada para ${codigo ?? 'este imóvel'}`}</b>
                <span>A entrada fica guardada. Quando a saída for agendada, ela já vem como vistoria inicial.</span>
              </div>
            </label>
          </div>
        )}

        {endSaida === 'diferente' && (
          <div className="ig-alerta">
            <p><b>O código é o mesmo, mas o endereço não bate.</b></p>
            <p>PDF da Guess: {pdf?.enderecoTexto}<br />Saída agendada: {saidaEscolhida?.imovel}</p>
            <label><input type="checkbox" checked={confirmaDiferente} onChange={(e) => setConfirmaDiferente(e.target.checked)} /> Conferi: é o mesmo imóvel, pode ligar.</label>
          </div>
        )}

        {saidaEscolhida && !saidaEscolhida.vist_email && fase === 'conferir' && (
          <div className="ig-campo" style={{ maxWidth: 420, marginTop: 10 }}>
            <label>Atribuir a saída para</label>
            <select value={vist} onChange={(e) => setVist(e.target.value)}>
              <option value="auto">Automático (o sistema escolhe pela região e agenda)</option>
              {(equipe.dados ?? []).map((v) => <option key={v.email} value={v.email}>{v.nome}</option>)}
              <option value="">Não atribuir agora</option>
            </select>
          </div>
        )}

        {destino?.tipo === 'guardar' && (
          <div className="ig-cad">
            <h5>Imóvel no cadastro</h5>
            {cad.carregando ? <p className="suave">Procurando no cadastro…</p>
              : imovel ? (
                <div className="ig-imovel-ok">
                  <ResumoImovel i={imovel} />
                  {fase === 'conferir' && (cad.dados?.length ?? 0) > 1 && (
                    <select value={imovel.id} onChange={(e) => setImovel(cad.dados!.find((i) => i.id === e.target.value) ?? null)}>
                      {cad.dados!.map((i) => <option key={i.id} value={i.id}>{i.logradouro}, {i.numero} {i.complemento ?? ''}</option>)}
                    </select>
                  )}
                </div>
              ) : cadastrando ? (
                <FormImovel textoSalvar="Cadastrar este imóvel" aoCancelar={() => setCadastrando(false)}
                  inicial={{
                    logradouro: pdf?.logradouro ?? '', numero: pdf?.numero ?? null, complemento: pdf?.complemento ?? null, bairro: pdf?.bairro ?? null,
                    cidade: pdf?.cidade ?? null, uf: pdf?.uf ?? null, tipo: tipoCadastro(pdf?.tipoImovel ?? null), imob_id: imob?.id ?? null,
                    codigo_imobiliaria: pdf?.idCliente ?? null,
                  }}
                  aoSalvar={(i) => { setImovel(i); setCadastrando(false); aviso('Imóvel cadastrado.'); }} />
              ) : (
                <div className="ig-linha">
                  <span className="suave">Este imóvel ainda não está no cadastro.</span>
                  <button className="btn" disabled={!pdf || fase !== 'conferir'} onClick={() => setCadastrando(true)}><Icone nome="mais_" tam={16} />Cadastrar do zero</button>
                  <span className="suave pequeno">(opcional: a entrada já fica guardada pelo código; o cadastro serve para agendar a saída pelo painel)</span>
                </div>
              )}
          </div>
        )}
      </section>

      {fase === 'enviando' && (
        <div className="ig-barra" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${pct}%` }} /><span>Enviando fotos {prog.feitas} de {prog.total}</span>
        </div>
      )}
      {erro && <p className="ig-erro">{erro}</p>}

      {fase === 'conferir' && (
        <div className="ig-acoes">
          {!enderecoGravar && <span className="ig-aviso">Falta o PDF (ou o código no nome do ZIP) para saber o imóvel.</span>}
          <button className="btn btn-primario" disabled={!podeImportar} onClick={importar}>
            <Icone nome="ok" tam={16} />
            {saidaEscolhida ? `Importar e ligar à saída de ${diaBR(saidaEscolhida.dia)}` : `Importar ${r.fotos} fotos`}
          </button>
        </div>
      )}

      {fase === 'feito' && resultado && (
        <div className="ig-fim">
          <p className="ig-ok">
            {resultado.regravada ? 'Regravada' : 'Importada'} com {resultado.fotos} fotos
            {resultado.falharam ? ` (${resultado.falharam} não subiram: solte o mesmo ZIP de novo para completar)` : ''}.
          </p>
          {resultado.saida ? (
            <p className="ig-ok">
              Ligada à saída de {diaBR(resultado.saida.dia)} {horaDe(resultado.saida.inicio)}
              {resultado.saida.vist_email ? ` (vistoriador ${resultado.saida.vist_nome || resultado.saida.vist_email})` : resultado.vistNome ? `, atribuída para ${resultado.vistNome}` : ', ainda sem vistoriador'}.
              No app, a saída já nasce desta entrada, com as fotos por ambiente.
            </p>
          ) : (
            <p className="ig-ok">Guardada. Quando a saída de {enderecoGravar?.split(' - ')[0]} ({empresaGravar}) for agendada, o app usa esta entrada.</p>
          )}
          <div className="ig-acoes">
            {!resultado.saida && imovel?.id && (
              <Link className="btn" to={`/agenda/novo?imovel=${imovel.id}&tipo=SAIDA`}><Icone nome="agenda" tam={16} />Agendar a saída agora</Link>
            )}
            <button className="btn btn-primario" onClick={proxima}><Icone nome="mais_" tam={16} />Próxima vistoria</button>
          </div>
        </div>
      )}
    </article>
  );
}
