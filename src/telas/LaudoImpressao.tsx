// Laudo FINAL no painel (/vistorias/:id/laudo): a tela é a versão web do laudo (o mesmo documento do PDF, montado
// pela função painel/api/laudo_pdf.py); "Baixar PDF" gera/reaproveita o PDF oficial; "Imprimir" fica de reserva.
// Só abre com a vistoria liberada (ou depois).
import { Historico } from '../ui/Historico';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { avaliarVistoriador, minhaAvaliacao } from '../dados/avaliacaoVistoriador';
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
  const liberada = !!rc && (liberadaOuDepois(rc.situacao) || conta.gestor); // equipe Renova imprime a qualquer momento (Tiago 01/12/2026)
  const web = useCarregar(
    () => (liberada && rc ? carregarLaudoWeb({ vistoriaId: id }, { tipo: rc.tipo, endereco: rc.endereco, codigo: rc.codigo_rv }) : Promise.resolve(null)),
    [id, liberada],
  );
  // Partes para assinatura (folha final do laudo): gestor, ADM master e o administrador da imobiliária conferem e
  // editam antes de gerar o PDF ou imprimir; os demais geram direto.
  const podePartes = conta.gestor || conta.master || !!conta.imob?.admin;
  const [pedido, setPedido] = useState<{ acao: 'pdf' | 'imprimir'; responder: (r: 'seguir' | 'mudou' | 'sem_assinaturas' | null) => void } | null>(null);
  const [webNovo, setWebNovo] = useState<RespostaLaudoWeb | null>(null);
  const preparar: PrepararLaudo | undefined = podePartes ? (acao) => new Promise((responder) => setPedido({ acao, responder })) : undefined;
  // Avaliação do vistoriador: pedida uma vez por pessoa e por laudo, na hora de imprimir ou baixar. Pular não trava.
  const [avaliar, setAvaliar] = useState<(() => void) | null>(null);
  const [jaAvaliou, setJaAvaliou] = useState(false);
  async function antesDeSair() {
    if (jaAvaliou) return;
    const nota = await minhaAvaliacao(id);
    setJaAvaliou(true); // pergunta uma vez só por abertura do laudo, mesmo se a pessoa pular
    if (nota !== null) return; // já avaliou, ou não dá para avaliar agora
    await new Promise<void>((ok) => setAvaliar(() => ok));
    setAvaliar(null);
  }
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
      <BarraLaudo alvo={{ vistoriaId: id }} antes={voltar} preparar={preparar} aposMudar={recarregarWeb} antesDeSair={antesDeSair}
        comReparos={rc.tipo === 'saida' || rc.tipo === 'revistoria' || laudoWeb?.laudo.layout === 'saida'} laudo={laudoWeb?.laudo} pdfPronto={laudoWeb?.pdf} />
      {web.erro && !webNovo ? (
        <div style={{ maxWidth: 820, margin: '20px auto', padding: '0 16px' }}><Erro erro={web.erro} tentar={web.recarregar} /></div>
      ) : laudoWeb ? (
        <LaudoWeb laudo={laudoWeb.laudo} renovar={rc ? () => carregarLaudoWeb({ vistoriaId: id }, { tipo: rc.tipo, endereco: rc.endereco, codigo: rc.codigo_rv }).then((r) => r.laudo) : undefined} />
      ) : (
        <Carregando texto="Montando o laudo…" />
      )}
      {avaliar && <AvaliarVistoriador vistoriaId={id} aoFim={avaliar} />}
      {pedido && <PartesParaAssinatura vistoriaId={id} acao={pedido.acao} aoFim={(r) => { pedido.responder(r); setPedido(null); }} />}
    </div>
  );
}

const NOTAS = ['', 'Ruim', 'Regular', 'Bom', 'Muito bom', 'Excelente'];

/** "Como foi o trabalho do vistoriador?": 1 a 5 estrelas e comentário opcional, antes de o laudo sair. */
function AvaliarVistoriador({ vistoriaId, aoFim }: { vistoriaId: string; aoFim: () => void }) {
  const [nota, setNota] = useState(0);
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function enviar() {
    if (!nota) return;
    setSalvando(true);
    setErro('');
    try {
      await avaliarVistoriador(vistoriaId, nota, texto);
      aoFim();
    } catch (x) {
      setErro(mensagemErro(x));
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Avalie o vistoriador" largura={460} aoFechar={aoFim}
      rodape={(
        <>
          <button className="btn" onClick={aoFim} disabled={salvando}>Agora não</button>
          <button className="btn btn-primario" onClick={enviar} disabled={!nota || salvando}>{salvando ? 'Enviando…' : 'Enviar e continuar'}</button>
        </>
      )}>
      <p className="suave pequeno" style={{ margin: '0 0 12px' }}>Como foi o trabalho do vistoriador neste laudo? Leva um toque e o laudo sai em seguida.</p>
      <div role="radiogroup" aria-label="Nota de 1 a 5" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} de 5: ${NOTAS[n]}`} onClick={() => setNota(n)}
            style={{ background: 'none', border: 0, padding: 2, cursor: 'pointer', fontSize: 34, lineHeight: 1, color: n <= nota ? '#F2A01D' : 'var(--borda, #c9cfd9)' }}>★</button>
        ))}
        <span className="forte" style={{ marginLeft: 8 }}>{NOTAS[nota]}</span>
      </div>
      <textarea className="entrada" style={{ marginTop: 12 }} rows={3} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Comentário (opcional)" />
      {erro && <div className="aviso aviso-erro" role="alert" style={{ marginTop: 10 }}><Icone nome="alerta" />{erro}</div>}
    </Modal>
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
function PartesParaAssinatura({ vistoriaId, acao, aoFim }: { vistoriaId: string; acao: 'pdf' | 'imprimir'; aoFim: (r: 'seguir' | 'mudou' | 'sem_assinaturas' | null) => void }) {
  const carga = useCarregar(() => dados.partesVistoria(vistoriaId), [vistoriaId]);
  // garantia do contrato (só a equipe Renova lê; para a imobiliária vem nula e não trava): fiador só com Fiador
  const gar = useCarregar(() => dados.garantiaDaVistoria(vistoriaId).catch(() => null), [vistoriaId]);
  const razoes = useCarregar(() => dados.razoesImobiliaria({ vistoriaId }).catch(() => []), [vistoriaId]);
  const [partes, setPartes] = useState<Parte[] | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    // Sem ninguém cadastrado: já abre com as linhas de locador e locatário para preencher (Tiago, 04/12/2026).
    if (carga.dados && partes === null) {
      setPartes(carga.dados.partes.length ? carga.dados.partes
        : [{ papel: 'locador', tipo: 'pf', nome: '' }, { papel: 'locatario', tipo: 'pf', nome: '' }]);
    }
  }, [carga.dados, partes]);
  const semServidor = !carga.carregando && !carga.erro && carga.dados === null;
  const original = carga.dados?.partes ?? [];
  // vindas de fora da vistoria (agendamento, origem, locação): gravar fixa estas partes no laudo
  const mudou = !!partes && (assinaturaPartes(partes) !== assinaturaPartes(original) || (carga.dados?.origem !== 'vistoria' && partesParaSalvar(partes).length > 0));
  const verbo = acao === 'pdf' ? 'gerar o PDF' : 'imprimir';
  // Partes que vieram de antes (agendamento, entrada, cadastro): antes de imprimir, confirma de novo se este laudo
  // vai mesmo precisar das assinaturas; só então abre a conferência das partes (Tiago, 02/12/2026).
  const [confirmou, setConfirmou] = useState(false);
  const origem = carga.dados?.origem;
  if (!confirmou && (origem === 'agendamento' || origem === 'entrada' || origem === 'locacao') && (carga.dados?.partes.length ?? 0) > 0) {
    return (
      <Modal titulo="Este laudo vai precisar das assinaturas?" largura={520} aoFechar={() => aoFim(null)}
        rodape={(
          <>
            <button className="btn" onClick={() => aoFim(null)}>Cancelar</button>
            <button className="btn" onClick={() => aoFim('sem_assinaturas')}>Não, {verbo} sem assinaturas</button>
            <button className="btn btn-primario" onClick={() => setConfirmou(true)}>Sim, conferir as partes</button>
          </>
        )}>
        <p style={{ margin: 0 }}>{ORIGEM[origem]} Confirme se as assinaturas continuam necessárias. Se sim, a tela das partes abre de novo para você conferir os nomes antes de {verbo}.</p>
      </Modal>
    );
  }
  async function salvarEGerar() {
    if (semServidor) return aoFim('seguir');
    if (!partes) return;
    const e = erroPartes(partes, gar.dados);
    if (e) return setErro(e);
    // Antes de imprimir ou gerar o PDF com a folha de assinaturas: locador e locatário com nome (Tiago, 04/12/2026).
    const com = (papel: string) => partes.some((p) => p.papel === papel && p.nome.trim());
    const falta = [!com('locador') && 'o locador', !com('locatario') && 'o locatário'].filter(Boolean);
    if (falta.length) return setErro(`Informe ${falta.join(' e ')} para ${verbo} com a folha de assinaturas, ou use "${acao === 'pdf' ? 'Gerar' : 'Imprimir'} sem assinaturas".`);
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
          <button className="btn" onClick={() => aoFim('sem_assinaturas')} disabled={salvando}>{acao === 'pdf' ? 'Gerar' : 'Imprimir'} sem assinaturas</button>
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
        : partes ? <EditorPartes valor={partes} aoMudar={setPartes} contato={false} garantia={gar.dados} razoes={razoes.dados ?? undefined} />
        : <Carregando texto="Lendo as partes…" />}
      <Historico vistoriaId={vistoriaId} campo="partes" />
      {erro && <div className="aviso aviso-erro" role="alert" style={{ marginTop: 10 }}><Icone nome="alerta" />{erro}</div>}
    </Modal>
  );
}
