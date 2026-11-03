// Laudo FINAL no painel (/vistorias/:id/laudo): a tela é a versão web do laudo (o mesmo documento do PDF, montado
// pela função painel/api/laudo_pdf.py); "Baixar PDF" gera/reaproveita o PDF oficial; "Imprimir" fica de reserva.
// Só abre com a vistoria liberada (ou depois).
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { Parte, PartesVistoria } from '../dados/tipos';
import { BarraLaudo, LaudoWeb, nomeDoArquivoLaudo, type PrepararLaudo } from '../externo/LaudoWeb';
import { carregarLaudoWeb } from '../externo/laudoWebApi';
import type { RespostaLaudoWeb } from '../externo/laudoWebTipos';
import { Icone } from '../ui/Icone';
import { BotaoVoltar } from '../ui/navegacao';
import { EditorPartes, assinaturaPartes, erroPartes, partesParaSalvar } from '../ui/Partes';
import { Carregando, Erro, Modal, useCarregar } from '../ui/comum';
import { liberadaOuDepois, mensagemErro, rotuloTipo } from '../util';

export default function LaudoImpressao() {
  const { id = '' } = useParams();
  const conta = useConta();
  // Só o cabeçalho (liberada? tipo, endereço, código): o laudo em si vem da função do laudo web.
  const r = useCarregar(() => dados.vistoriaBasica(id), [id, conta.escopo.imobId]);
  const rc = r.dados;
  // ADM master: imprime em qualquer situação (a função do laudo também libera para ele).
  const liberada = !!rc && (liberadaOuDepois(rc.situacao) || conta.master);
  const web = useCarregar(
    () => (liberada && rc ? carregarLaudoWeb({ vistoriaId: id }, { tipo: rc.tipo, endereco: rc.endereco, codigo: rc.codigo_rv }) : Promise.resolve(null)),
    [id, liberada],
  );
  // Partes para assinatura (folha final do laudo): gestor, ADM master e o administrador da imobiliária conferem e
  // editam antes de gerar o PDF ou imprimir; os demais geram direto.
  const podePartes = conta.gestor || conta.master || !!conta.imob?.admin;
  const [pedido, setPedido] = useState<{ acao: 'pdf' | 'imprimir'; responder: (r: 'seguir' | 'mudou' | null) => void } | null>(null);
  const [webNovo, setWebNovo] = useState<RespostaLaudoWeb | null>(null);
  const preparar: PrepararLaudo | undefined = podePartes ? (acao) => new Promise((responder) => setPedido({ acao, responder })) : undefined;
  async function recarregarWeb() {
    if (!rc) return;
    setWebNovo(await carregarLaudoWeb({ vistoriaId: id }, { tipo: rc.tipo, endereco: rc.endereco, codigo: rc.codigo_rv }));
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  }
  const laudoWeb = webNovo ?? web.dados;

  useEffect(() => {
    // "Salvar como PDF" sugere o título: o mesmo nome do PDF baixado ("<Imobiliária> - <endereço> - Laudo <código>")
    if (laudoWeb?.laudo) document.title = nomeDoArquivoLaudo(laudoWeb.laudo);
    else if (rc) document.title = `Laudo ${rotuloTipo(rc.tipo)} · ${rc.codigo_rv ?? rc.endereco}`;
    return () => {
      document.title = 'Renova Vistoria';
    };
  }, [rc, laudoWeb]);

  if (r.erro) return <div style={{ padding: 16 }}><Erro erro={r.erro} tentar={r.recarregar} /></div>;
  if (!rc) return <Carregando texto="Montando o laudo…" />;

  const voltar = <BotaoVoltar para={`/vistorias/${id}`} className="btn btn-p" />;
  if (!liberada) {
    return (
      <div className="lw-pagina" style={{ background: 'var(--fundo, #eef0f4)' }}>
        <div className="laudo-barra">{voltar}</div>
        <div className="card" style={{ maxWidth: 560, margin: '40px auto' }}>
          <div className="aviso"><Icone nome="cadeado" /><span><b>Este laudo ainda não foi liberado.</b> O laudo final (tela e PDF) fica disponível depois que a revisão terminar e a vistoria for liberada.</span></div>
        </div>
      </div>
    );
  }
  return (
    <div className="lw-pagina">
      <BarraLaudo alvo={{ vistoriaId: id }} antes={voltar} preparar={preparar} aposMudar={recarregarWeb}
        comReparos={rc.tipo === 'saida' || rc.tipo === 'revistoria' || laudoWeb?.laudo.layout === 'saida'} laudo={laudoWeb?.laudo} pdfPronto={laudoWeb?.pdf} />
      {web.erro && !webNovo ? (
        <div style={{ maxWidth: 820, margin: '20px auto', padding: '0 16px' }}><Erro erro={web.erro} tentar={web.recarregar} /></div>
      ) : laudoWeb ? (
        <LaudoWeb laudo={laudoWeb.laudo} renovar={rc ? () => carregarLaudoWeb({ vistoriaId: id }, { tipo: rc.tipo, endereco: rc.endereco, codigo: rc.codigo_rv }).then((r) => r.laudo) : undefined} />
      ) : (
        <Carregando texto="Montando o laudo…" />
      )}
      {pedido && <PartesParaAssinatura vistoriaId={id} acao={pedido.acao} aoFim={(r) => { pedido.responder(r); setPedido(null); }} />}
    </div>
  );
}

const ORIGEM: Record<PartesVistoria['origem'], string> = {
  vistoria: 'Partes já conferidas para este laudo.',
  agendamento: 'Partes informadas no agendamento.',
  entrada: 'Partes da vistoria de origem (entrada).',
  locacao: 'Inquilino e locador do cadastro antigo da locação: confira.',
  nenhuma: 'Nenhuma parte informada ainda.',
};

/** "Partes para assinatura": confere e edita as partes antes de gerar o PDF ou imprimir. Salvar grava na vistoria
 *  (rv_vistoria_partes_salvar) e o PDF sai novo (as partes entram no código do PDF). */
function PartesParaAssinatura({ vistoriaId, acao, aoFim }: { vistoriaId: string; acao: 'pdf' | 'imprimir'; aoFim: (r: 'seguir' | 'mudou' | null) => void }) {
  const carga = useCarregar(() => dados.partesVistoria(vistoriaId), [vistoriaId]);
  // garantia do contrato (só a equipe Renova lê; para a imobiliária vem nula e não trava): fiador só com Fiador
  const gar = useCarregar(() => dados.garantiaDaVistoria(vistoriaId).catch(() => null), [vistoriaId]);
  const [partes, setPartes] = useState<Parte[] | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (carga.dados && partes === null) setPartes(carga.dados.partes);
  }, [carga.dados, partes]);
  const semServidor = !carga.carregando && !carga.erro && carga.dados === null;
  const original = carga.dados?.partes ?? [];
  // vindas de fora da vistoria (agendamento, origem, locação): gravar fixa estas partes no laudo
  const mudou = !!partes && (assinaturaPartes(partes) !== assinaturaPartes(original) || (carga.dados?.origem !== 'vistoria' && partesParaSalvar(partes).length > 0));
  const verbo = acao === 'pdf' ? 'gerar o PDF' : 'imprimir';
  async function salvarEGerar() {
    if (semServidor) return aoFim('seguir');
    if (!partes) return;
    const e = erroPartes(partes, gar.dados);
    if (e) return setErro(e);
    if (!mudou) return aoFim('seguir');
    setSalvando(true);
    setErro('');
    try {
      await dados.salvarPartesVistoria(vistoriaId, partesParaSalvar(partes));
      aoFim('mudou');
    } catch (x) {
      setErro(mensagemErro(x));
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Partes para assinatura" largura={880} aoFechar={() => aoFim(null)} sujo={!!partes && assinaturaPartes(partes) !== assinaturaPartes(original)}
      rodape={(
        <>
          <button className="btn" onClick={() => aoFim(null)} disabled={salvando}>Cancelar</button>
          {mudou && <button className="btn" onClick={() => aoFim('seguir')} disabled={salvando}>Ignorar e {verbo}</button>}
          <button className="btn btn-primario" onClick={salvarEGerar} disabled={salvando || (!partes && !semServidor)}>
            {salvando ? 'Salvando…' : mudou ? `Salvar e ${verbo}` : acao === 'pdf' ? 'Gerar o PDF' : 'Imprimir'}
          </button>
        </>
      )}>
      <p className="suave pequeno" style={{ margin: '0 0 10px' }}>
        Quem assina a folha final do laudo. Só o nome é obrigatório; o CPF sai mascarado (***.456.789-**). Os dados ficam só neste laudo, sem cadastro de pessoas.
        {carga.dados && <> <b>{ORIGEM[carga.dados.origem]}</b></>}
      </p>
      {carga.erro ? <Erro erro={carga.erro} tentar={carga.recarregar} />
        : semServidor ? <div className="aviso aviso-info pequeno"><Icone nome="info" />O servidor ainda não guarda as partes do laudo: o laudo sai com as linhas de assinatura em branco.</div>
        : partes ? <EditorPartes valor={partes} aoMudar={setPartes} contato={false} garantia={gar.dados} />
        : <Carregando texto="Lendo as partes…" />}
      {erro && <div className="aviso aviso-erro" role="alert" style={{ marginTop: 10 }}><Icone nome="alerta" />{erro}</div>}
    </Modal>
  );
}
