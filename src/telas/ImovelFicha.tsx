import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { Garantia, Locacao, Pessoa } from '../dados/tipos';
import { EscolhaGarantia, rotuloGarantia } from '../ui/Garantia';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { FormImovel, ResumoImovel } from '../ui/Imovel';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, enderecoLinha, formatarDocumento, mensagemErro } from '../util';

export default function ImovelFicha() {
  const { id = '' } = useParams();
  const conta = useConta();
  const [editar, setEditar] = useState(false);
  const [novaLoc, setNovaLoc] = useState(false);
  const im = useCarregar(() => dados.imovel(id), [id]);
  const locs = useCarregar(() => (conta.gestor ? dados.locacoes(id) : Promise.resolve([] as Locacao[])), [id, conta.gestor]);
  const tempo = useCarregar(() => (im.dados ? dados.linhaDoTempo(im.dados, conta.escopo) : Promise.resolve([])), [im.dados, conta.escopo.imobId]);
  const imobs = useCarregar(() => (conta.gestor ? dados.imobiliarias() : Promise.resolve([])), [conta.gestor]);

  if (im.erro && !im.dados) return <Erro erro={im.erro} tentar={im.recarregar} />;
  if (im.carregando && !im.dados) return <Carregando />;
  const i = im.dados;
  if (!i) return <Vazio texto="Imóvel não encontrado." icone="imovel" />;
  const imob = imobs.dados?.find((x) => x.id === i.imob_id);

  return (
    <>
      <Topo titulo={enderecoLinha(i)} sub={[i.bairro, i.cidade].filter(Boolean).join(' · ')} voltar={{ para: '/imoveis', texto: 'Imóveis' }}>
        <Link className="btn btn-primario" to={`/agenda/novo?imovel=${encodeURIComponent(i.id)}`}><Icone nome="agenda" />Agendar vistoria</Link>
      </Topo>
      <FalhaAtualizar erro={im.erro} dados={im.dados} tentar={im.recarregar} />
      <div className="revisao" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr)' }}>
        <div className="pilha">
          <section className="card pilha">
            <div className="linha-entre">
              <h2>Dados do imóvel</h2>
              {(conta.gestor || (conta.escopo.imobId && i.imob_id === conta.escopo.imobId)) && !editar && <button className="btn btn-p" onClick={() => setEditar(true)}><Icone nome="lapis" tam={16} />Editar</button>}
            </div>
            {editar ? (
              <FormImovel inicial={i} aoCancelar={() => setEditar(false)} aoSalvar={() => { setEditar(false); im.recarregar(); }} />
            ) : (
              <>
                <ResumoImovel i={i} />
                {imob && <div><span className="suave pequeno">Imobiliária</span><div>{imob.nome}</div></div>}
                {i.obs && <div><span className="suave pequeno">Observações</span><div>{i.obs}</div></div>}
              </>
            )}
          </section>
          {conta.gestor && (
            <section className="card pilha">
              <div className="linha-entre">
                <h2>Locações</h2>
                <button className="btn btn-p" onClick={() => setNovaLoc(true)}><Icone nome="mais_" tam={16} />Nova locação</button>
              </div>
              {locs.carregando && !locs.dados ? <Carregando /> : !locs.dados?.length ? <div className="suave">Nenhuma locação registrada.</div> : locs.dados.map((l) => (
                <div key={l.id} className="link-linha">
                  <div className="linha-entre">
                    <span className={`selo ${l.ativo ? 'selo-verde' : ''}`}>{l.ativo ? 'Ativa' : 'Encerrada'}</span>
                    <span className="suave pequeno">{l.inicio ? `desde ${dataBr(l.inicio)}` : ''}{l.fim ? ` até ${dataBr(l.fim)}` : ''}{l.contrato ? ` · contrato ${l.contrato}` : ''}{l.garantia ? ` · garantia: ${rotuloGarantia(l.garantia)}` : ''}</span>
                  </div>
                  <div className="grade-2" style={{ marginTop: 8 }}>
                    <PessoaResumo rotulo="Inquilino" p={l.inquilino} />
                    <PessoaResumo rotulo="Locador" p={l.locador} />
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
        <section className="card">
          <h2 style={{ marginBottom: 14 }}>Linha do tempo</h2>
          {tempo.carregando && !tempo.dados ? <Carregando /> : tempo.erro && !tempo.dados ? <Erro erro={tempo.erro} tentar={tempo.recarregar} /> : !tempo.dados?.length ? <div className="suave">Nada registrado ainda para este imóvel.</div> : (
            <ul className="tempo">
              {tempo.dados.map((e, k) => (
                <li key={k} className={e.tipo}>
                  <div className="suave mini">{dataHoraBr(e.quando)}</div>
                  <div className="forte">{e.link ? <Link to={e.link}>{e.titulo}</Link> : e.titulo}</div>
                  <div className="suave pequeno">{e.detalhe}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {novaLoc && <NovaLocacao imovelId={i.id} imobId={i.imob_id} ativas={(locs.dados ?? []).filter((l) => l.ativo).map((l) => l.id)} aoFechar={() => setNovaLoc(false)} aoSalvar={() => { setNovaLoc(false); locs.recarregar(); tempo.recarregar(); }} />}
    </>
  );
}

function PessoaResumo({ rotulo, p }: { rotulo: string; p?: Pessoa | null }) {
  return (
    <div>
      <div className="suave mini">{rotulo}</div>
      {p ? <><div className="forte">{p.nome}</div><div className="suave mini">{[p.documento && formatarDocumento(p.documento), p.whats, p.email].filter(Boolean).join(' · ')}</div></> : <div className="suave">—</div>}
    </div>
  );
}

/** Nova locação: a que estava ativa passa a encerrada (um imóvel tem uma locação ativa por vez). */
function NovaLocacao({ imovelId, imobId, ativas, aoFechar, aoSalvar }: { imovelId: string; imobId: string | null; ativas: string[]; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [contrato, setContrato] = useState('');
  const [garantia, setGarantia] = useState<Garantia | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  // guardada depois de criar: se encerrar a anterior falhar, "Salvar" de novo não cria outra locação
  const [criada, setCriada] = useState<string | null>(null);
  async function salvar() {
    if (salvando) return;
    setSalvando(true);
    setErro('');
    let nova = criada;
    try {
      nova ??= (await dados.salvarLocacao({ imovel_id: imovelId, imob_id: imobId, inquilino_id: null, locador_id: null, inicio: inicio || null, fim: fim || null, contrato, garantia, ativo: true })).id;
      setCriada(nova);
      for (const id of ativas.filter((x) => x !== nova)) await dados.salvarLocacao({ id, imovel_id: imovelId, ativo: false });
      aviso(ativas.length ? 'Locação registrada. A anterior foi encerrada.' : 'Locação registrada.');
      aoSalvar();
    } catch (e) {
      setErro(nova ? `A locação nova foi registrada, mas não foi possível encerrar a anterior: ${mensagemErro(e)} Salve de novo para tentar.` : mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Nova locação" aoFechar={aoFechar} sujo={!!(inicio || fim || contrato.trim())}
      rodape={<><button className="btn" onClick={aoFechar} disabled={salvando}>Cancelar</button><button className="btn btn-marinho" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}>
      {ativas.length > 0 && <div className="suave pequeno">A locação ativa de hoje passa a encerrada quando esta for salva.</div>}
      {/* sem cadastro de pessoas (decisão do dono, 28/10): as partes ficam no agendamento e na hora de imprimir */}
      <div className="suave pequeno">Locador, locatário e demais partes são informados no agendamento ou na hora de imprimir o laudo.</div>
      <div className="grade-2">
        <label className="campo"><span>Início</span><input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
        <label className="campo"><span>Fim</span><input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
      </div>
      <label className="campo"><span>Número do contrato</span><input value={contrato} onChange={(e) => setContrato(e.target.value)} /></label>
      <EscolhaGarantia valor={garantia} aoMudar={setGarantia} />
      {erro && <div className="aviso aviso-erro">{erro}</div>}
    </Modal>
  );
}
