// Revisão da vistoria (gestor) e leitura da vistoria liberada (imobiliária).
import { BotaoConcluirCorrecao, FaixaCorrecao, useCorrecaoNaRevisao } from '../ui/CorrecaoNaRevisao';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { checklistLiberacao, itensDoLaudo, pendentesDoBanco, pendentesIa, podeLiberar } from '../dados/liberacao';
import { ensinar as ensinarNova, MOTIVOS_NAO_PROBLEMA } from '../dados/licoesNova';
import { pendenciasDados, type PendenciaDado } from '../dados/pendenciasDados';
import { miniaturaNoServidor } from '../dados/snapshot';
import type { AchadoIa, AlteracaoIa, AmbienteLaudo, Correcao, FotoLaudo, ItemLaudo, MedidorLaudo, DadosMedidor, Refazer, RevisaoCompleta, ClassificacaoSaida } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { MenuMais } from '../ui/MenuMais';
import { Icone } from '../ui/Icone';
import { Ciclo, CodigoRV } from '../ui/Ciclo';
import { ROTULO_ACHADO, ROTULO_GRAVIDADE, SeloSituacao, corGravidade } from '../ui/Selos';
import { Carregando, Erro, FalhaAtualizar, Modal, Visualizador, useAviso, useCarregar, type FotoVer } from '../ui/comum';
import { corTipo, dataBr, dataHoraBr, liberadaOuDepois, mensagemErro, rotuloTipo } from '../util';
import { useRevisaoIa, type ProgressoIa } from './revisaoIa';
import { PainelContestacoes, PainelLinks } from './RevisaoLinks';
import { ReordenarAmbientes } from '../ui/ReordenarAmbientes';
import { EquipeDaVistoria } from './EquipeVistoria';
import { BuscaCtx, PainelBusca, TextoDestacado, type AbaBusca } from './LocalizarSubstituir';
import { BotaoDataLaudo } from './DataLaudo';
import { BotaoGarantia } from '../ui/Garantia';
import { papelForaDaGarantia, pessoaRepetida, rotuloPapel } from '../ui/Partes';
import { BotaoMedidores } from '../ui/Medidores';
import { BotaoChaves, SenhaFechadura } from '../ui/Chaves';
import { BotaoZipFotos } from '../ui/ZipFotos';
import { CobrancaExterna } from '../ui/CobrancaExterna';
import { ExcluidosDoLaudo, excluirDoLaudo, usePodeExcluirLaudo } from '../ui/ExcluirLaudo';
import { ModalApagarVistoria, useSouDono } from '../ui/ApagarVistoria';
import { DocumentoTexto } from './DocumentoTexto';
import { ControleVistoriador } from '../ui/ControleVistoriador';
import { avaliarVistoriador } from '../dados/avaliacaoVistoriador';

type Aba = 'revisao' | 'texto' | 'links' | 'contestacoes';
type Urls = Record<string, string>;

/** Abas com o Localizar e corrigir (Ctrl+F). */
const comBusca = (a: Aba) => a === 'revisao' || a === 'texto';

/** `solo`: página própria do texto corrido (abre em outra aba do navegador), com Liberar, Garantia e a busca. */
export default function Revisao({ solo = false }: { solo?: boolean } = {}) {
  const { id = '' } = useParams();
  const conta = useConta();
  const [busca, setBusca] = useSearchParams();
  const aba: Aba = solo ? 'texto' : (busca.get('aba') as Aba) || 'revisao';
  const r = useCarregar(() => dados.revisao(id, conta.escopo), [id, conta.escopo.imobId]);
  const rc = r.dados;
  const fotosUrls = useUrlsFotos(rc);
  const urls = fotosUrls.urls;
  const ia = useRevisaoIa(id, r.recarregar);
  const autoIniciada = useRef(false);
  const [liberar, setLiberar] = useState(false);
  const [acabouDeLiberar, setAcabouDeLiberar] = useState(0);
  const souDono = useSouDono();
  const navegar = useNavigate();
  const [apagarV, setApagarV] = useState(false);
  // Partes x garantia (Tiago, 03/11/2026): fiador com "Seguro fiança" trava o Liberar; a mesma pessoa em dois papéis avisa.
  const [versaoPartes, setVersaoPartes] = useState(0);
  const conf = useCarregar(async () => {
    if (!conta.gestor) return { trava: [] as string[], aviso: '' };
    const [p, g] = await Promise.all([dados.partesVistoria(id).catch(() => null), dados.garantiaDaVistoria(id).catch(() => null)]);
    const partes = p?.partes ?? [];
    const trava = partes.map((x) => (papelForaDaGarantia(x.papel, g) ? `${x.nome} (${rotuloPapel(x)}): ${papelForaDaGarantia(x.papel, g)}` : '')).filter(Boolean);
    return { trava, aviso: pessoaRepetida(partes) };
  }, [id, conta.gestor, versaoPartes]);
  const travaPartes = conf.dados?.trava ?? [];
  const [ver, setVer] = useState<{ fotos: FotoVer[]; i: number } | null>(null);
  // Localizar e substituir (Ctrl+F): painel ao lado; a busca destaca as ocorrências no texto dos itens
  const [painelBusca, setBuscaPainel] = useState<{ aba: AbaBusca; foco: number } | null>(null);
  const [reBusca, setReBusca] = useState<RegExp | null>(null);
  const abaRef = useRef(aba);
  abaRef.current = aba;
  useEffect(() => {
    if (!conta.gestor) return;
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !['f', 'h'].includes(e.key.toLowerCase()) || !comBusca(abaRef.current)) return;
      if (document.querySelector('.fundo-modal, .lightbox')) return; // janela aberta: o atalho é dela
      // segundo Ctrl+F com o campo da busca já em foco: deixa a busca do navegador
      if (e.key.toLowerCase() === 'f' && (document.activeElement as HTMLElement | null)?.closest?.('.busca-painel')) return;
      e.preventDefault();
      setBuscaPainel((b) => ({ aba: 'localizar', foco: (b?.foco ?? 0) + 1 }));
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [conta.gestor]);

  // ?item=ID (link "Ver fotos" do texto corrido): abre na revisão já no item
  const itemPedido = busca.get('item');
  const rolou = useRef(false);
  useEffect(() => {
    if (!rc || !itemPedido || rolou.current || aba !== 'revisao') return;
    rolou.current = true;
    setTimeout(() => irPara(itemPedido), 500);
  }, [rc, itemPedido, aba]);

  useOuvirRecarga(r.recarregar);
  // área de Correção: presença, recarga quando muda em outra aba/pessoa e "Correção concluída"
  const corr = useCorrecaoNaRevisao(id, conta.gestor, r.recarregar);
  // O que falta a IA revisar vem do banco (rv_ia_pendentes); sem ele (modo demonstração), das execuções lidas.
  const pendentes = useMemo(() => (!rc || !conta.gestor ? [] : rc.iaPendentes ? pendentesDoBanco(rc.iaPendentes) : pendentesIa(rc.laudo, rc.execucoes)), [rc, conta.gestor]);

  // Revisão automática da IA na primeira abertura (e retoma se parou no meio) — salvo quando a revisão em lote
  // (50% mais barata, até ~1 h) está ligada: aí o gestor escolhe "Revisar agora" se não quiser esperar.
  useEffect(() => {
    if (!rc || !conta.gestor || autoIniciada.current) return;
    if (rc.revisao.situacao !== 'em_revisao' || rc.resumo.concluida === false || !pendentes.length) return;
    if (rc.iaPendentes?.lote?.ativo) return;
    autoIniciada.current = true;
    ia.rodar(pendentes);
  }, [rc, conta.gestor, pendentes, ia]);

  // Pendências de dados (Tiago, 11/11/2026): conferências simples antes de liberar (horário, metragem, medidores, nome
  // de ambiente, item sem estado, pintura, revistoria sem foto). Só avisam. A metragem do agendamento só é lida quando
  // a da vistoria está em branco (o laudo usa a do agendamento nesse caso).
  const agendaId = rc?.resumo.agenda_id ?? null;
  const semMetragem = !!rc && !(Number(rc.laudo.cabecalho.metragem) > 0);
  const conferirDados = conta.gestor && rc?.revisao.situacao === 'em_revisao';
  const m2Agenda = useCarregar<number | null | undefined>(async () => {
    if (!conferirDados || !semMetragem) return undefined;
    if (!agendaId) return null;
    return dados.agendamento(agendaId).then((a) => a?.m2 ?? null, () => undefined);
  }, [agendaId, semMetragem, conferirDados]);
  const pendDados = useMemo(() => {
    if (!rc || !conferirDados) return [];
    // Chaves corrigidas no painel valem mais que as do app (as fotos continuam as do vistoriador).
    const ch = rc.revisao.chaves, c = rc.laudo.cabecalho;
    const laudo = ch && c.chaves ? { ...rc.laudo, cabecalho: { ...c, chaves: { ...ch, fotos: c.chaves.fotos } } } : rc.laudo;
    return pendenciasDados(laudo, m2Agenda.dados);
  }, [rc, conferirDados, m2Agenda.dados]);

  if (r.erro && !rc) return <Erro erro={r.erro} tentar={r.recarregar} />;
  if (!rc) return <Carregando texto="Abrindo a vistoria…" />;

  const { resumo, revisao, laudo } = rc;
  const liberada = liberadaOuDepois(revisao.situacao);
  const trocarAba = (a: Aba) => setBusca(a === 'revisao' ? {} : { aba: a }, { replace: true });
  const abas: [Aba, string][] = conta.gestor
    ? [['revisao', 'Revisão'], ['texto', 'Texto corrido (tipo Word)'], ['links', `Links${rc.links.length ? ` (${rc.links.length})` : ''}`], ['contestacoes', `Contestações${rc.contestacoes.length ? ` (${rc.contestacoes.length})` : ''}`]]
    : [['revisao', 'Laudo'], ['links', 'Links e contestações']];

  return (
    <FalhaFotoCtx.Provider value={fotosUrls.aoFalhar}>
      <Topo
        titulo={resumo.endereco || 'Vistoria sem endereço'}
        voltar={solo ? { para: `/vistorias/${id}`, texto: 'Revisão com fotos' } : { para: '/vistorias', texto: 'Vistorias' }}
        sub={
          <span className="linha" style={{ gap: 8 }}>
            <CodigoRV c={resumo.codigo_rv} />
            <span className={`selo ${corTipo(resumo.tipo)}`}>{rotuloTipo(resumo.tipo)}</span>
            <SeloSituacao s={revisao.situacao} revisor={revisao.revisor_email} />
            <span>{dataBr(resumo.data)} · {resumo.vistoriador_nome}{resumo.imobiliaria ? ` · ${resumo.imobiliaria}` : ''}</span>
          </span>
        }
      >
        {conta.gestor && !solo && (
          <Link className="btn" to={`/vistorias/${id}/texto`} target="_blank" rel="noopener"
            title="Abre o texto corrido numa página separada, inteira, já com o Liberar"><Icone nome="olho" />Texto em nova página</Link>
        )}
        {liberada || conta.gestor ? (
          <Link className="btn" to={`/vistorias/${id}/laudo`}><Icone nome="imprimir" />Laudo para imprimir</Link>
        ) : (
          <button className="btn" disabled title="O laudo só pode ser impresso depois de liberado"><Icone nome="cadeado" />Laudo para imprimir</button>
        )}
        {conta.gestor && comBusca(aba) && (
          <button className="btn" onClick={() => setBuscaPainel((b) => (b ? null : { aba: 'localizar', foco: 1 }))} aria-pressed={!!painelBusca}
            title="Procurar e trocar palavras em todos os itens, e revisar o português (Ctrl+F)"><Icone nome="busca" />Localizar e corrigir</button>
        )}
        {conta.gestor && revisao.situacao === 'em_revisao' && <BotaoConcluirCorrecao c={corr} />}
        {conta.gestor && revisao.situacao === 'em_revisao' && (
          <button className="btn btn-ok"
            title={ia.progresso.rodando ? 'A IA ainda está revisando; dá para liberar mesmo assim'
              : travaPartes.length ? 'Atenção: as partes não combinam com a garantia' : undefined}
            onClick={() => setLiberar(true)}><Icone nome="ok" />Liberar</button>
        )}
        {conta.gestor && <BotaoGarantia vistoriaId={id} aoMudar={() => { r.recarregar(); setVersaoPartes((n) => n + 1); }} />}
        {conta.gestor && <BotaoMedidores vistoriaId={id} aoMudar={r.recarregar} />}
        {conta.gestor && <BotaoChaves vistoriaId={id} aoMudar={r.recarregar} />}
        {(conta.gestor || conta.imob) && <SenhaFechadura vistoriaId={id} versao={rc} />}
        <BotaoZipFotos laudo={rc.laudo} codigo={resumo.codigo_rv ?? null} />
        {conta.gestor && liberada && <AcoesSituacao id={id} situacao={revisao.situacao} recarregar={r.recarregar} />}
        {/* só o administrador da imobiliária muda a data do laudo (registrado; o master vê em Ajustes) */}
        {(conta.gestor || conta.imob?.admin) && liberada && <BotaoDataLaudo vistoriaId={id} aoMudar={r.recarregar} />}
        {souDono && !solo && <button className="btn btn-perigo" onClick={() => setApagarV(true)} title="Só o Tiago: apaga esta vistoria de teste (com cópia de segurança)"><Icone nome="lixo" />Apagar vistoria de teste</button>}
      </Topo>
      <FalhaAtualizar erro={r.erro} dados={rc} tentar={r.recarregar} />
      {conta.gestor && <FaixaCorrecao c={corr} />}
      {conta.gestor && id && <CobrancaExterna vistoriaId={id} liberada={liberada} abrirAoLiberar={acabouDeLiberar} />}
      <AvisoFotos f={fotosUrls} />
      {travaPartes.length > 0 && (
        <div className="aviso aviso-erro" role="alert" style={{ marginBottom: 14 }}>
          <Icone nome="alerta" />
          <span>
            <b>Partes x garantia: </b>{travaPartes.join(' ')} Corrija em <b>Garantia</b> ou nas partes (Laudo para imprimir › Partes)
            {revisao.situacao === 'em_revisao' ? '; o Liberar fica travado até lá.' : ' e gere o PDF de novo.'}
          </span>
        </div>
      )}
      {conf.dados?.aviso && (
        <div className="aviso" style={{ marginBottom: 14 }}><Icone nome="info" /><span>{conf.dados.aviso}</span></div>
      )}
      {pendDados.length > 0 && (
        <div className="aviso" role="alert" style={{ marginBottom: 14 }}>
          <Icone nome="alerta" />
          <div className="cresce">
            <b>Pendências de dados ({pendDados.length}).</b> Confira antes de liberar; não impedem a liberação.
            <ListaPendenciasDados ps={pendDados} aoIr={aba === 'revisao' ? irParaPendencia : undefined} />
          </div>
        </div>
      )}

      {liberada && revisao.liberada_em && (
        <div className={`aviso ${revisao.revisor_email === 'IA' ? 'aviso-info' : 'aviso-ok'}`} style={{ marginBottom: 14 }}>
          <Icone nome={revisao.revisor_email === 'IA' ? 'ia' : 'ok'} />
          <span>
            {revisao.revisor_email === 'IA'
              ? <>Liberada pela IA em {dataHoraBr(revisao.liberada_em)}: a revisão automática terminou sem nenhuma pendência.</>
              : <>Liberada em {dataHoraBr(revisao.liberada_em)}{revisao.revisor_email && conta.gestor ? ` por ${revisao.revisor_email}` : ''}.</>}
            {revisao.data_laudo && <> <b>Data do laudo: {dataBr(revisao.data_laudo)}</b> (alterada pela imobiliária).</>}
          </span>
        </div>
      )}

      {/* Etapas + abas fixas no topo; só o conteúdo de baixo rola (Tiago, 27/11/2026) */}
      {!solo && <div className="rev-fixo">
      <div className="card card-p" style={{ marginBottom: 14 }}>
        <Ciclo
          etapa={revisao.situacao === 'em_revisao' ? 'em_revisao' : 'liberada'}
          liberadaIa={revisao.revisor_email === 'IA'}
        />
      </div>

      <div className="abas" role="tablist" style={{ marginBottom: 0 }}>
        {abas.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => trocarAba(k)}>{t}</button>
        ))}
      </div>
      </div>}
      {!solo && <div style={{ height: 16 }} />}

      {aba === 'links' ? (
        <>
          <PainelLinks rc={rc} recarregar={r.recarregar} />
          {!conta.gestor && <PainelContestacoes rc={rc} />}
        </>
      ) : aba === 'contestacoes' ? (
        <PainelContestacoes rc={rc} />
      ) : aba === 'texto' && conta.gestor ? (
        <BuscaCtx.Provider value={painelBusca ? reBusca : null}>
          <div className="pilha" style={{ gap: 14 }}>
            <div className="aviso aviso-info">
              <Icone nome="lapis" />
              <span>
                <b>Aqui o laudo inteiro é um texto só, sem fotos, como no Word.</b> Clique no texto de qualquer item para corrigir ali mesmo
                (Ctrl+Enter ou sair do campo salva). Use <b>Localizar</b> (Ctrl+F) para trocar uma palavra em tudo e <b>Português</b> para os erros.{' '}
                <b>Corrigir com IA</b> revisa tudo e já aplica a escrita no padrão; só aparece embaixo do item o que precisa da sua decisão.
              </span>
            </div>
            <details className="doc-ia-resumo">
              <summary className="linha" style={{ cursor: 'pointer', gap: 8 }}>
                <Icone nome="ia" tam={16} />
                <b>Correção com IA</b>
                <span className="suave pequeno">{resumoIa(rc)} — clique para ver</span>
              </summary>
              <div style={{ marginTop: 10 }}>
                <CartaoIa semBotao rc={rc} progresso={ia.progresso} pendentes={pendentes} aoRodar={() => ia.rodar(pendentes)} aoPausar={ia.pausar}
                  aoRevisarDeNovo={() => ia.rodar(itensDoLaudo(rc.laudo).map((i) => i.id), true)} recarregar={r.recarregar} />
              </div>
            </details>
            <DocumentoTexto rc={rc} recarregar={r.recarregar}
              abrirBusca={(b) => setBuscaPainel((x) => ({ aba: b, foco: (x?.foco ?? 0) + 1 }))}
              rodapeItem={(i) => <IaNoTexto rc={rc} i={i} recarregar={r.recarregar}
                verNaRevisao={() => { trocarAba('revisao'); setTimeout(() => irPara(i.id), 350); }} ia={ia} urls={urls} abrir={(fotos, k) => setVer({ fotos, i: k })} />}
              acoesBarra={rc.revisao.situacao === 'em_revisao' ? (
                <button className="btn btn-marinho" disabled={ia.progresso.rodando}
                  title={pendentes.length ? 'A IA revisa os itens que faltam e já aplica a escrita no padrão' : 'A IA passa de novo em todos os itens e corrige os textos no padrão'}
                  onClick={() => {
                    if (pendentes.length) return ia.rodar(pendentes);
                    if (confirm('A IA já passou por todos os itens. Corrigir tudo de novo, no padrão?')) ia.rodar(itensDoLaudo(rc.laudo).map((x) => x.id), true);
                  }}>
                  <Icone nome="ia" />{ia.progresso.rodando ? `IA corrigindo… ${ia.progresso.feitos}/${ia.progresso.total}` : pendentes.length ? 'Corrigir com IA' : 'Corrigir de novo com IA'}
                </button>
              ) : undefined} />
          </div>
        </BuscaCtx.Provider>
      ) : (
        <BuscaCtx.Provider value={painelBusca ? reBusca : null}>
        <div className="revisao">
          <Indice ambientes={laudo.ambientes} achados={rc.achados}
            reordenar={conta.gestor ? (
              <span className="linha" style={{ gap: 6 }}>
                <NovoAmbientePainel vistoriaId={id} aoSalvar={r.recarregar} />
                <ReordenarAmbientes vistoriaId={id} ambientes={laudo.ambientes} liberada={['liberada', 'em_contestacao', 'encerrada'].includes(rc.revisao.situacao)} aoMudar={r.recarregar} />
              </span>
            ) : imobPodeIncluir(conta, rc) ? <NovoAmbientePainel vistoriaId={id} aoSalvar={r.recarregar} /> : undefined} />
          <div className="pilha" style={{ gap: 14, minWidth: 0 }}>
            <ExcluidosDoLaudo vistoriaId={id} versao={rc} aoMudar={r.recarregar} />
            {conta.gestor && <ControleVistoriador vistoriaId={id} />}
            {conta.gestor && <EquipeDaVistoria vistoriaId={id} aoJuntar={r.recarregar} />}
            {conta.gestor && <CartaoIa rc={rc} progresso={ia.progresso} pendentes={pendentes} aoRodar={() => ia.rodar(pendentes)} aoPausar={ia.pausar}
              aoRevisarDeNovo={() => ia.rodar(itensDoLaudo(rc.laudo).map((i) => i.id), true)} recarregar={r.recarregar} />}
            {laudo.fotosFaltando > 0 && (
              <div className="aviso"><Icone nome="foto" /><span>{laudo.fotosFaltando} de {laudo.totalFotos} fotos ainda não chegaram do celular do vistoriador.</span></div>
            )}
            {laudo.ambientes.map((a) => (
              <Ambiente key={a.id} a={a} rc={rc} urls={urls} saida={!!a.itens.some((i) => i.entrada)} recarregar={r.recarregar} abrir={(fotos, i) => setVer({ fotos, i })} />
            ))}
            {laudo.ambientes.length > 0 && (
              <Medidores ms={laudo.medidores ?? []} numero={laudo.ambientes.length + 1} rc={rc} urls={urls} recarregar={r.recarregar} abrir={(fotos, i) => setVer({ fotos, i })} />
            )}
            {conta.gestor && laudo.ambientes.length > 0 && (
              <FotosChaves numero={laudo.ambientes.length + 2} rc={rc} urls={urls} recarregar={r.recarregar} abrir={(fotos, i) => setVer({ fotos, i })} />
            )}
            {!laudo.ambientes.length && <div className="card suave">Esta vistoria ainda não tem ambientes.</div>}
          </div>
        </div>
        </BuscaCtx.Provider>
      )}
      {painelBusca && conta.gestor && comBusca(aba) && (
        <PainelBusca rc={rc} aba={painelBusca.aba} setAba={(a) => setBuscaPainel((b) => ({ aba: a, foco: b?.foco ?? 1 }))} foco={painelBusca.foco}
          aoFechar={() => setBuscaPainel(null)} recarregar={r.recarregar} setBusca={setReBusca} />
      )}

      {apagarV && <ModalApagarVistoria vistoriaId={id} aoFechar={() => setApagarV(false)} aoApagar={() => navegar('/vistorias')} />}
      {liberar && <ModalLiberar rc={rc} pendDados={pendDados} aoFechar={() => setLiberar(false)} aoLiberar={() => { setLiberar(false); setAcabouDeLiberar((n) => n + 1); r.recarregar(); }} />}
      {ver && <Visualizador fotos={ver.fotos} inicio={ver.i} aoFechar={() => setVer(null)} />}
    </FalhaFotoCtx.Provider>
  );
}

// ---------- situação (rv_definir_situacao) ----------

/** Depois de liberada: Encerrar (fim do ciclo) ou Reabrir a revisão (os links externos param de abrir). */
function AcoesSituacao({ id, situacao, recarregar }: { id: string; situacao: RevisaoCompleta['revisao']['situacao']; recarregar: () => void }) {
  const aviso = useAviso();
  const [ocupado, setOcupado] = useState(false);
  async function mudar(nova: 'em_revisao' | 'encerrada', pergunta: string, ok: string) {
    if (!confirm(pergunta)) return;
    setOcupado(true);
    try {
      await dados.definirSituacao(id, nova);
      aviso(ok);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <>
      {situacao === 'liberada' && (
        <button className="btn" disabled={ocupado} onClick={() => mudar('encerrada', 'Encerrar esta vistoria? Ela continua visível, mas não aceita mais contestação.', 'Vistoria encerrada.')}>
          <Icone nome="cadeado" />Encerrar
        </button>
      )}
      <button className="btn btn-fantasma" disabled={ocupado} onClick={() => mudar('em_revisao', 'Reabrir a revisão? Enquanto estiver em revisão, os links externos (fotos, contestação, assinatura) param de abrir e o laudo não pode ser impresso.', 'Revisão reaberta.')}>
        Reabrir revisão
      </button>
    </>
  );
}

// ---------- fotos ----------

// As URLs assinadas valem 1 h: renova antes de vencer (50 min) e, se uma foto não abre (aba aberta muito tempo,
// computador que dormiu), renova uma vez na hora. Se ainda assim falhar, a tela avisa em vez de ficar sem foto calada.
const RENOVA_URLS_MS = 50 * 60_000;
/** Chamado pela foto que não carregou (depois de tentar a miniatura e o original). */
const FalhaFotoCtx = createContext<() => void>(() => {});

function useUrlsFotos(rc: RevisaoCompleta | undefined) {
  const [urls, setUrls] = useState<Urls>({});
  const [erro, setErro] = useState<unknown>(null);
  const [falhas, setFalhas] = useState(0);
  const [versao, setVersao] = useState(0);
  const ultima = useRef(0);
  const chave = rc ? `${rc.resumo.id}:${rc.laudo.totalFotos}:${itensDoLaudo(rc.laudo).map((i) => `${i.fotos.length}.${i.fotosRemovidas?.length ?? 0}`).join(',')}:${(rc.laudo.medidores ?? []).map((m) => m.fotos.length).join(',')}:${rc.laudo.fotosChaves?.length ?? 0}.${rc.laudo.fotosChavesRemovidas?.length ?? 0}` : '';
  useEffect(() => {
    if (!rc) return;
    const fotos = [
      ...itensDoLaudo(rc.laudo).flatMap((i) => [...i.fotos, ...(i.fotosRemovidas ?? []), ...(i.entrada?.fotos ?? [])]),
      ...(rc.laudo.medidores ?? []).flatMap((m) => m.fotos),
      ...(rc.laudo.fotosChaves ?? []), ...(rc.laudo.fotosChavesRemovidas ?? []),
    ].filter((f) => f.confirmada || f.url);
    // vídeo: só a miniatura (poster) é assinada aqui; o .mp4 é assinado no clique (dados.urlVideo) — egress, 30/10/2026
    const caminhos = fotos.flatMap((f) => (f.midia === 'video' ? [miniaturaNoServidor(f.caminho)] : [f.caminho, miniaturaNoServidor(f.caminho)]));
    let vivo = true;
    ultima.current = Date.now();
    dados.urlsFotos(caminhos).then(
      (u) => {
        if (!vivo) return;
        setUrls(u);
        setErro(null);
        setFalhas(0);
      },
      (e) => vivo && setErro(e),
    );
    const t = setTimeout(() => setVersao((v) => v + 1), RENOVA_URLS_MS);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, versao]);
  const renovar = useCallback(() => setVersao((v) => v + 1), []);
  const aoFalhar = useCallback(() => {
    if (Date.now() - ultima.current > 60_000) renovar();
    else setFalhas((n) => n + 1);
  }, [renovar]);
  return { urls, erro, falhas, renovar, aoFalhar };
}

/** Aviso visível quando as fotos não carregam (URLs não geradas ou vencidas). */
function AvisoFotos({ f }: { f: ReturnType<typeof useUrlsFotos> }) {
  if (!f.erro && !f.falhas) return null;
  return (
    <div className="aviso aviso-erro" role="alert" style={{ marginBottom: 12, alignItems: 'center' }}>
      <Icone nome="alerta" tam={16} />
      <span className="cresce">{f.erro ? mensagemErro(f.erro) : `${f.falhas === 1 ? 'Uma foto não carregou' : `${f.falhas} fotos não carregaram`}.`} As fotos podem aparecer em branco.</span>
      <button className="btn btn-p" onClick={f.renovar}>Carregar as fotos de novo</button>
    </div>
  );
}

const urlFoto = (urls: Urls, f: FotoLaudo) => f.url ?? urls[f.caminho];
/** Miniatura: a da foto; no vídeo, só o poster (`.mini.jpg`) — nunca o próprio vídeo (baixaria o .mp4 ao abrir a página). */
const urlMini = (urls: Urls, f: FotoLaudo) =>
  f.midia === 'video' ? (f.mini ?? urls[miniaturaNoServidor(f.caminho)]) : (f.mini ?? urls[miniaturaNoServidor(f.caminho)] ?? urlFoto(urls, f));
/** Item do visualizador: vídeo com a URL pedida no clique (assinada na hora, 1 h); foto com a URL que já veio. */
const paraVer = (urls: Urls, f: FotoLaudo, legenda: string): FotoVer => f.midia === 'video'
  ? { url: f.url ?? '', legenda, video: true, carregar: () => dados.urlVideo(f.caminho) }
  : { url: urlFoto(urls, f) ?? '', legenda };

function Fotos({ fotos, urls, destaque, rotulo, abrir, remover }: { fotos: FotoLaudo[]; urls: Urls; destaque?: Set<number>; rotulo: string; abrir: (f: FotoVer[], i: number) => void; remover?: (f: FotoLaudo) => void }) {
  const falhou = useContext(FalhaFotoCtx);
  if (!fotos.length) return <div className="suave pequeno" style={{ marginTop: 8 }}>Sem fotos.</div>;
  const lista: FotoVer[] = fotos.map((f, k) => paraVer(urls, f, `${rotulo} · ${f.midia === 'video' ? 'vídeo' : 'foto'} ${k + 1}`));
  return (
    <div className="fotos">
      {fotos.map((f, k) => {
        const mini = urlMini(urls, f);
        if (!f.confirmada && !mini && f.midia !== 'video') return <div key={f.id} className="foto falta">Ainda não chegou</div>;
        const marcada = destaque?.has(k);
        return (
          <button key={f.id} className={`foto${marcada ? ' foto-destaque' : ''}`} onClick={() => (lista[k].url || lista[k].carregar) && abrir(lista, k)} aria-label={`Abrir ${lista[k].legenda}`}>
            {f.midia === 'video'
              // vídeo: o poster (ou só o ▶); nada de <video> na grade
              ? (mini ? <img src={mini} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : <span className="foto-video-vazio">VÍDEO</span>)
              : mini ? <img src={mini} alt="" loading="lazy" onError={(e) => { const u = urlFoto(urls, f); if (u && e.currentTarget.src !== u) e.currentTarget.src = u; else falhou(); }} /> : null}
            <span className="marca-foto">{k + 1}</span>
            {f.midia === 'video' && <span className="marca-video" aria-hidden="true">▶</span>}
            {f.painel && <span className="marca-painel" title="Incluída pelo painel">painel</span>}
            {marcada && <span className="marca-achado" aria-label="A IA apontou esta foto"><Icone nome="alerta" tam={14} /></span>}
            {remover && (
              <span role="button" tabIndex={0} className="foto-remover" title={f.painel ? 'Excluir (incluída pelo painel)' : 'Tirar do laudo (dá para restaurar)'}
                aria-label={f.painel ? `Excluir ${lista[k].legenda}` : `Tirar do laudo ${lista[k].legenda}`}
                onClick={(e) => { e.stopPropagation(); remover(f); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); remover(f); } }}>×</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Só ADM master: incluir foto/vídeo no item (limites do app) e restaurar as que foram tiradas do laudo. */
function MidiasMaster({ i, vistoriaId, urls, ocupado, acao, telhado }: { telhado?: boolean; i: Pick<ItemLaudo, 'id' | 'fotos' | 'fotosRemovidas'>; vistoriaId: string; urls: Urls; ocupado: boolean; acao: (f: () => Promise<void>, ok: string) => Promise<void> }) {
  const [verRemovidas, setVerRemovidas] = useState(false);
  const [enviando, setEnviando] = useState('');
  const aviso = useAviso();
  const entrada = useRef<HTMLInputElement>(null);
  const removidas = i.fotosRemovidas ?? [];
  const videos = i.fotos.filter((f) => f.midia === 'video').length;
  async function escolher(lista: FileList | null) {
    const arquivos = [...(lista ?? [])];
    if (entrada.current) entrada.current.value = '';
    if (!arquivos.length) return;
    const novosVideos = arquivos.filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name)).length;
    if (!telhado && videos + novosVideos > 3) return aviso(`Limite de 3 vídeos por item (igual ao app): este item já tem ${videos}.`, true);
    if (telhado && videos + novosVideos > 10) return aviso(`Limite de 10 vídeos na vistoria de telhado: este item já tem ${videos}.`, true);
    await acao(async () => {
      for (const [k, f] of arquivos.entries()) {
        const etapa = `${k + 1} de ${arquivos.length}`;
        setEnviando(`Enviando ${etapa}…`);
        await dados.incluirMidia(vistoriaId, i.id, f, undefined, telhado ? { telhado: true, progresso: (t) => setEnviando(`${t} (${etapa})`) } : undefined);
      }
    }, arquivos.length === 1 ? 'Incluída no laudo.' : `${arquivos.length} arquivos incluídos no laudo.`);
    setEnviando('');
  }
  return (
    <div className="midias-master">
      <input ref={entrada} type="file" accept={telhado ? 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,.mov,.mp4' : 'image/jpeg,image/png,image/webp,video/mp4'} multiple hidden onChange={(e) => void escolher(e.target.files)} />
      <button className="btn btn-p" disabled={ocupado} onClick={() => entrada.current?.click()} title={telhado ? 'Fotos e vídeos do drone: o vídeo (até 2 min, qualquer tamanho) é reduzido aqui antes de subir' : 'Foto vira JPG; vídeo MP4 de até 15 s, no máximo 3 por item'}>
        <Icone nome="foto" tam={15} />{enviando || 'Incluir foto ou vídeo'}
      </button>
      {removidas.length > 0 && (
        <button className="btn btn-p btn-fantasma" onClick={() => setVerRemovidas((v) => !v)}>Removidas ({removidas.length})</button>
      )}
      <span className="suave mini">{telhado ? 'Drone: vídeo de até 2 min, qualquer tamanho (é reduzido antes de subir) · não feche a aba enquanto envia' : 'Vídeo: MP4 até 15 s · máx. 3 por item'}</span>
      {verRemovidas && removidas.length > 0 && (
        <div className="removidas">
          {removidas.map((f) => {
            const u = f.midia === 'video' ? urls[miniaturaNoServidor(f.caminho)] : (urls[miniaturaNoServidor(f.caminho)] ?? urls[f.caminho] ?? f.mini ?? f.url);
            return (
              <div key={f.id} className="removida">
                {u ? <img src={u} alt="" loading="lazy" /> : <div className="foto falta">{f.midia === 'video' ? 'vídeo' : 'sem prévia'}</div>}
                <button className="btn btn-p" disabled={ocupado} onClick={() => void acao(() => dados.ajustarMidia(vistoriaId, 'restaurar', f.id), 'Voltou para o laudo.')}>Restaurar</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- ambiente incluído pelo painel ----------

// Imobiliária (Tiago, 30/11/2026): inclui ambiente e item, com texto e fotos, só nas vistorias dela já liberadas e
// ainda não assinadas; só altera o que ela mesma incluiu. O servidor confere tudo de novo (rv_imob_pode_incluir).
const MARCA_IMOB = /\s*·\s*incluído pela imobiliária\s*$/i;
const semMarca = (t: string) => t.replace(MARCA_IMOB, '');
function imobPodeIncluir(conta: { gestor: boolean; imob: unknown }, rc: RevisaoCompleta): boolean {
  return !conta.gestor && !!conta.imob && rc.revisao.situacao === 'liberada' && rc.assinaturas.length === 0;
}

/** Botão "+ Ambiente" do índice: a equipe inclui um ambiente novo pelo web (comum ou Vistoria de telhado, com drone). */
function NovoAmbientePainel({ vistoriaId, aoSalvar }: { vistoriaId: string; aoSalvar: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn btn-p" onClick={() => setAberto(true)} title="Incluir um ambiente novo pelo painel (com itens, texto e fotos)">+ Ambiente</button>
      {aberto && <ModalAmbientePainel vistoriaId={vistoriaId} aoFechar={() => setAberto(false)} aoSalvar={() => { setAberto(false); aoSalvar(); }} />}
    </>
  );
}

const NOME_TELHADO = 'Telhado · imagens de drone';

/** Muda só o nome de um ambiente que veio do app (ex.: Área gourmet → Área de piscina). */
function ModalRenomearAmbiente({ vistoriaId, ambiente, aoFechar, aoSalvar }: { vistoriaId: string; ambiente: AmbienteLaudo; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [nome, setNome] = useState(semMarca(ambiente.nome));
  const [salvando, setSalvando] = useState(false);
  const mudou = nome.trim() !== semMarca(ambiente.nome).trim();
  async function salvar() {
    setSalvando(true);
    try {
      await dados.renomearAmbiente(vistoriaId, ambiente.id, nome.trim());
      aviso('Nome do ambiente alterado.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={`Renomear ${ambiente.nome}`} aoFechar={aoFechar} sujo={mudou}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={salvando || nome.trim().length < 2 || !mudou} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </>
      )}>
      <div className="pilha" style={{ gap: 12 }}>
        <label className="campo">
          <span>Nome do ambiente *</span>
          <input className="entrada" maxLength={80} autoFocus value={nome} placeholder="ex.: Área de piscina" onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && mudou && nome.trim().length >= 2 && !salvando) void salvar(); }} />
        </label>
        <div className="suave pequeno">O novo nome vale para o laudo, o PDF, a versão web e os links, inclusive nas fotos do ambiente. Os itens e os textos continuam como estão.</div>
      </div>
    </Modal>
  );
}

function ModalAmbientePainel({ vistoriaId, ambiente, aoFechar, aoSalvar }: { vistoriaId: string; ambiente?: AmbienteLaudo; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const soImob = !useConta().gestor; // imobiliária: só mexe nos itens que ela incluiu
  const novo = !ambiente;
  // ambiente que veio do app: aqui só entram (ou mudam) os itens incluídos pelo painel
  const extra = !!ambiente && !ambiente.painel;
  const [tipo, setTipo] = useState<'comum' | 'telhado'>(ambiente?.tipo === 'telhado' ? 'telhado' : 'comum');
  const [nome, setNome] = useState(semMarca(ambiente?.nome ?? ''));
  // item que já existe: o texto se corrige no próprio item (clicando nele); aqui só o nome
  const [itens, setItens] = useState<{ id?: string; nome: string; descricao: string; existente?: boolean }[]>(
    ambiente
      ? [...ambiente.itens.filter((i) => (!extra || i.painel) && (!soImob || !extra || i.porImob)).map((i) => ({ id: i.id, nome: semMarca(i.nome), descricao: i.textoOriginal ?? i.texto, existente: true })), ...(extra ? [{ nome: '', descricao: '' }] : [])]
      : [{ nome: '', descricao: '' }],
  );
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  function escolherTipo(t: 'comum' | 'telhado') {
    setTipo(t);
    setSujo(true);
    if (t === 'telhado') {
      if (!nome.trim()) setNome(NOME_TELHADO);
      if (itens.every((i) => !i.nome.trim())) setItens([{ nome: 'Vista aérea', descricao: '' }]);
    } else if (nome === NOME_TELHADO) setNome('');
  }
  const mudarItem = (k: number, c: Partial<{ nome: string; descricao: string }>) => { setItens(itens.map((x, j) => (j === k ? { ...x, ...c } : x))); setSujo(true); };
  const validos = itens.filter((i) => i.nome.trim());
  const tirados = ambiente ? ambiente.itens.filter((i) => (!extra || i.painel) && (!soImob || !extra || i.porImob) && !itens.some((x) => x.id === i.id)) : [];
  async function salvar() {
    if (tirados.some((i) => i.fotos.length) && !confirm(`${tirados.length === 1 ? 'O item tirado tem fotos' : 'Itens tirados têm fotos'} incluídas pelo painel: elas saem do laudo junto. Continuar?`)) return;
    setSalvando(true);
    try {
      await dados.salvarAmbientePainel(vistoriaId, { id: ambiente?.id, nome: nome.trim(), tipo: extra ? 'extra' : tipo, itens: validos.map((i) => ({ id: i.id, nome: i.nome.trim(), descricao: i.descricao.trim() })) });
      aviso(novo ? 'Ambiente incluído. Agora inclua as fotos em cada item dele.' : extra ? 'Itens salvos.' : 'Ambiente salvo.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={novo ? 'Incluir ambiente pelo painel' : extra ? `Incluir item em ${ambiente.nome}` : `Editar ${ambiente.nome}`} aoFechar={aoFechar} sujo={sujo}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={salvando || (!extra && (nome.trim().length < 2 || !validos.length)) || (!sujo && !novo)} onClick={salvar}>{salvando ? 'Salvando…' : novo ? 'Incluir ambiente' : 'Salvar'}</button>
        </>
      )}>
      <div className="pilha" style={{ gap: 12 }}>
        {novo && (
          <div className="campo">
            <span>Tipo</span>
            <div className="opcoes" role="group" aria-label="Tipo de ambiente">
              <button type="button" className="opcao" aria-pressed={tipo === 'comum'} onClick={() => escolherTipo('comum')}>Ambiente</button>
              <button type="button" className="opcao" aria-pressed={tipo === 'telhado'} onClick={() => escolherTipo('telhado')}>Vistoria de telhado (drone)</button>
            </div>
            {tipo === 'telhado' && <small className="suave" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400, fontSize: 12.5 }}>Aceita fotos e vídeos do drone. O vídeo pode ter até 2 minutos e qualquer tamanho: ele é reduzido aqui, antes de subir.</small>}
          </div>
        )}
        {!extra && <label className="campo">
          <span>Nome do ambiente *</span>
          <input className="entrada" maxLength={80} value={nome} placeholder={tipo === 'telhado' ? NOME_TELHADO : 'ex.: Área gourmet, Edícula, Depósito'} onChange={(e) => { setNome(e.target.value); setSujo(true); }} />
        </label>}
        <div className="campo">
          <span>{extra ? 'Itens incluídos pelo painel' : 'Itens *'}</span>
          <div className="pilha" style={{ gap: 8 }}>
            {itens.map((i, k) => (
              <div key={i.id ?? `novo-${k}`} className="pilha" style={{ gap: 4, border: '1px solid var(--linha, #dfe3e8)', borderRadius: 10, padding: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: itens.length > 1 || extra ? '1fr auto' : '1fr', gap: 6, alignItems: 'center' }}>
                  <input className="entrada" maxLength={80} value={i.nome} placeholder={tipo === 'telhado' ? 'ex.: Vista aérea, Telhas, Calhas e rufos, Caixa d’água' : 'ex.: Teto, Paredes, Piso, Porta'} aria-label={`Nome do item ${k + 1}`} onChange={(e) => mudarItem(k, { nome: e.target.value })} />
                  {(itens.length > 1 || extra) && <button type="button" className="btn btn-p btn-fantasma" aria-label={`Tirar o item ${k + 1}`} onClick={() => { setItens(itens.filter((_, j) => j !== k)); setSujo(true); }}><Icone nome="lixo" tam={15} /></button>}
                </div>
                {i.existente
                  ? <small className="suave" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400, fontSize: 12 }}>Para mudar o texto deste item, clique no texto dele na vistoria.</small>
                  : <textarea className="entrada" rows={2} maxLength={6000} value={i.descricao} placeholder="Descrição (opcional): pode ficar em branco e mostrar só as fotos" aria-label={`Descrição do item ${k + 1}`} onChange={(e) => mudarItem(k, { descricao: e.target.value })} />}
              </div>
            ))}
            <button type="button" className="btn btn-p" style={{ alignSelf: 'flex-start' }} onClick={() => { setItens([...itens, { nome: '', descricao: '' }]); setSujo(true); }}>+ Item</button>
          </div>
        </div>
        <div className="suave pequeno">
          {extra
            ? <>Os itens entram no fim deste ambiente, depois dos que vieram do app, e valem para o PDF, a versão web e os links. </>
            : <>O ambiente entra no fim do laudo (use <b>Reordenar</b> para mudar de lugar) e vale para o PDF, a versão web e os links. </>}
          As fotos são incluídas depois, em cada item.
        </div>
      </div>
    </Modal>
  );
}

// ---------- índice e IA ----------

function Indice({ ambientes, achados, reordenar }: { ambientes: AmbienteLaudo[]; achados: AchadoIa[]; reordenar?: ReactNode }) {
  const abertos = (a: AmbienteLaudo) => achados.filter((x) => x.situacao === 'aberto' && (x.ambiente_id === a.id || a.itens.some((i) => i.id === x.item_id))).length;
  const abertosMed = achados.filter((x) => x.situacao === 'aberto' && ehDeMedidor(x)).length;
  return (
    <nav className="card indice" aria-label="Ambientes">
      <div className="linha-entre" style={{ margin: '4px 6px 8px 10px' }}><div className="rotulo-sec">Ambientes</div>{reordenar}</div>
      {ambientes.map((a) => {
        const n = abertos(a);
        return (
          <a key={a.id} href={`#amb-${a.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`amb-${a.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>
            <span className="num">{a.numero}</span>
            <span className="cresce cortar">{a.nome}</span>
            {n > 0 && <span className="selo selo-vermelho" title="Achados abertos">{n}</span>}
          </a>
        );
      })}
      {ambientes.length > 0 && (
        <a href="#amb-medidores" onClick={(e) => { e.preventDefault(); document.getElementById('amb-medidores')?.scrollIntoView({ behavior: 'smooth' }); }}>
          <span className="num">{ambientes.length + 1}</span>
          <span className="cresce cortar">Medidores</span>
          {abertosMed > 0 && <span className="selo selo-vermelho" title="Achados abertos">{abertosMed}</span>}
        </a>
      )}
    </nav>
  );
}

/** Aba Texto corrido: o que a IA fez no item, compacto — correção (Aceitar/Desfazer/o que mudou), sugestões e apontamentos
 *  abertos (com "Ver na Revisão", onde estão as fotos e as decisões completas). */
function IaNoTexto({ rc, i, recarregar, verNaRevisao, urls, abrir }: { rc: RevisaoCompleta; i: ItemLaudo; recarregar: () => void; verNaRevisao: () => void; ia: ReturnType<typeof useRevisaoIa>; urls: Urls; abrir: (f: FotoVer[], i: number) => void }) {
  const aviso = useAviso();
  const [comFotos, setComFotos] = useState(false);
  const [verDif, setVerDif] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const corrIa = i.correcaoIa;
  const abertos = rc.achados.filter((x) => x.item_id === i.id && x.situacao === 'aberto');
  const refs = rc.refazer.filter((x) => x.item_id === i.id && x.situacao === 'pendente');
  // Só o que pede decisão aparece (Tiago, 17/11/2026): aviso de escrita/estilo não ocupa a tela.
  const altos = abertos.filter((x) => x.gravidade === 'alta');
  async function acao(f: () => Promise<void>, ok: string) {
    setOcupado(true);
    try {
      await f();
      aviso(ok);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  const conferir = corrIa?.situacao === 'aplicada' && corrIa.tipo === 'fato';
  return (
    <div className="doc-ia">
      {/* ver as fotos do item (outra página) e pedir à IA para corrigir só este item */}
      <div className="doc-ia-linha doc-acoes-item">
        <button className="btn btn-fantasma btn-p" aria-expanded={comFotos} onClick={() => setComFotos((v) => !v)}
          title="Mostra as fotos deste item aqui mesmo, embaixo do texto (clique numa foto para ampliar)">
          <Icone nome="foto" tam={14} />{comFotos ? 'Esconder fotos' : `Ver fotos${i.fotos.length ? ` (${i.fotos.length})` : ''}`}
        </button>
{corrIa && !conferir && (
          <button className="btn btn-fantasma btn-p" aria-expanded={verDif} onClick={() => setVerDif(!verDif)} title="Mostra o que a IA trocou neste texto; dá para desfazer">
            <Icone nome="ia" tam={14} />{verDif ? 'Esconder o que a IA mudou' : 'O que a IA mudou'}
          </button>
        )}
        {corrIa && !conferir && verDif && (
          <button className="btn btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(corrIa.id, 'desfeita'), 'Correção desfeita. Voltou o texto anterior.')}><Icone nome="desfazer" tam={14} />Desfazer</button>
        )}
      </div>
      {comFotos && (
        <div className="doc-fotos">
          {i.entrada && i.entrada.fotos.length > 0 && (
            <>
              <div className="rotulo-lado">Entrada{i.entrada.numero ? ` · ${i.entrada.numero}` : ''}</div>
              <Fotos fotos={i.entrada.fotos} urls={urls} rotulo={`Entrada · ${i.nome}`} abrir={abrir} />
              <div className="rotulo-lado" style={{ marginTop: 8 }}>{rotuloTipo(rc.resumo.tipo)}</div>
            </>
          )}
          <Fotos fotos={i.fotos} urls={urls} rotulo={i.nome} abrir={abrir} />
        </div>
      )}
      {corrIa && conferir && (
        <div className="doc-ia-linha doc-ia-fato">
          <Icone nome="ia" tam={14} />
          <span className="cresce">
            {corrIa.situacao === 'aplicada'
              ? <b>IA mudou informação: confira.</b>
              : 'Correção da IA conferida.'}
          </span>
          <button className="btn btn-fantasma btn-p" onClick={() => setVerDif(!verDif)}>{verDif !== conferir ? 'Esconder' : 'O que mudou'}</button>
          {corrIa.situacao === 'aplicada' && (
            <button className="btn btn-ok btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(corrIa.id, 'aceita'), 'Correção aceita.')}><Icone nome="ok" tam={14} />Aceitar</button>
          )}
          <button className="btn btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(corrIa.id, 'desfeita'), 'Correção desfeita. Voltou o texto anterior.')}><Icone nome="desfazer" tam={14} />Desfazer</button>
        </div>
      )}
      {corrIa && (verDif !== conferir) && <Diferencas c={corrIa} aoAjustar={corrIa.situacao !== 'desfeita' ? async (x, n) => { await ajustarTrocaIa(rc, corrIa, i.texto, x, n); aviso('Troca ajustada e salva.'); recarregar(); } : undefined} />}
      {(altos.length > 0 || i.sugestoes.length > 0 || refs.length > 0) && (
        <div className="doc-ia-linha">
          <Icone nome="alerta" tam={14} />
          <span className="cresce">
            {altos.slice(0, 3).map((x) => (
              <span key={x.id} className="doc-achado"><span className={`selo ${corGravidade(x.gravidade)}`}>{ROTULO_GRAVIDADE[x.gravidade] ?? x.gravidade}</span> {x.descricao}</span>
            ))}
            {altos.length > 3 && <span className="suave"> e mais {altos.length - 3}.</span>}
            {i.sugestoes.length > 0 && <span className="doc-achado">{i.sugestoes.length === 1 ? '1 sugestão de fato da IA' : `${i.sugestoes.length} sugestões de fato da IA`} para decidir.</span>}
            {refs.length > 0 && <span className="doc-achado">Pedido para refazer em aberto.</span>}
          </span>
          <button className="btn btn-p" onClick={verNaRevisao}>Ver na Revisão</button>
        </div>
      )}
    </div>
  );
}

/** Leva o revisor ao item (ou ao ambiente, ou aos medidores) de uma pendência de dados. */
function irParaPendencia(p: PendenciaDado) {
  if (p.itemId) return irPara(p.itemId);
  const id = p.ambienteId ? `amb-${p.ambienteId}` : p.codigo === 'medidores' ? 'amb-medidores' : '';
  if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
}

function ListaPendenciasDados({ ps, aoIr }: { ps: PendenciaDado[]; aoIr?: (p: PendenciaDado) => void }) {
  return (
    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
      {ps.map((p, k) => {
        const temLugar = !!(p.itemId || p.ambienteId || p.codigo === 'medidores');
        return (
          <li key={`${p.codigo}-${p.itemId ?? p.ambienteId ?? k}`}>
            {p.mensagem}
            {aoIr && temLugar && <> <a href="#" onClick={(e) => { e.preventDefault(); aoIr(p); }}>Ver</a></>}
          </li>
        );
      })}
    </ul>
  );
}

function irPara(itemId: string) {
  const el = document.getElementById(`item-${itemId}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('piscar');
  setTimeout(() => el.classList.remove('piscar'), 1600);
}

/** O que depende de decisão humana na correção da IA: mudança de informação a conferir, sugestão de fato e achado alto. */
function pontosIa(rc: RevisaoCompleta) {
  const fatos = rc.correcoes.filter((c) => c.origem === 'ia' && c.situacao === 'aplicada' && c.tipo === 'fato');
  const sugestoes = rc.correcoes.filter((c) => c.tipo === 'fato' && c.situacao === 'sugerida');
  const altos = rc.achados.filter((a) => a.situacao === 'aberto' && a.gravidade === 'alta');
  return { fatos, sugestoes, altos, total: fatos.length + sugestoes.length + altos.length };
}
/** Resultado em uma linha: "IA corrigiu 143 itens · 4 pontos para você decidir". */
function resumoIa(rc: RevisaoCompleta) {
  const n = new Set(itensDoLaudo(rc.laudo).filter((i) => i.correcaoIa).map((i) => i.id)).size;
  const p = pontosIa(rc).total;
  return `IA corrigiu ${n} ${n === 1 ? 'item' : 'itens'} · ${p ? `${p} ${p === 1 ? 'ponto' : 'pontos'} para você decidir` : 'nada para você decidir'}`;
}

function CartaoIa({ rc, progresso, pendentes, aoRodar, aoPausar, aoRevisarDeNovo, recarregar, semBotao }: { semBotao?: boolean; rc: RevisaoCompleta; progresso: ProgressoIa; pendentes: (string | null)[]; aoRodar: () => void; aoPausar: () => void; aoRevisarDeNovo: () => void; recarregar: () => void }) {
  const aviso = useAviso();
  const itens = itensDoLaudo(rc.laudo);
  const nomeItem = new Map([
    ...itens.map((i) => [i.id, `${i.ambiente} › ${i.nome}`] as const),
    ...(rc.laudo.medidores ?? []).map((m) => [m.itemId, `Medidores › ${m.rotulo}`] as const),
  ]);
  const abertos = rc.achados.filter((a) => a.situacao === 'aberto');
  // Intervenção da IA (29/10/2026): o texto já vem corrigido (escrita e informação); o revisor confere e aceita ou desfaz.
  const conferir = rc.correcoes.filter((c) => c.origem === 'ia' && c.situacao === 'aplicada');
  const conferirFato = conferir.filter((c) => c.tipo === 'fato').length;
  const [aceitando, setAceitando] = useState(false);
  const [deNovo, setDeNovo] = useState(false);
  async function aceitarTodas() {
    setAceitando(true);
    try {
      const n = await dados.aceitarCorrecoesIa(rc.resumo.id);
      aviso(n ? `${n} ${n === 1 ? 'correção aceita' : 'correções aceitas'}.` : 'Nada para aceitar.');
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setAceitando(false);
    }
  }
  const total = (rc.iaPendentes?.itens_total ?? itens.length) + 1;
  const feitosBanco = total - pendentes.length;
  const pct = progresso.rodando ? Math.round((progresso.feitos / Math.max(1, progresso.total)) * 100) : Math.round((feitosBanco / total) * 100);
  const gerais = abertos.filter((a) => !a.item_id && !ehDeMedidor(a));
  const [verTodos, setVerTodos] = useState(false);
  const pontos = pontosIa(rc);
  // Na tela, só o que pede decisão; o resto (escrita, estilo, lembretes) fica em "Ver detalhes".
  const lista = pontos.altos;
  const avisos = abertos.filter((a) => a.gravidade !== 'alta').sort((a, b) => ordemG(a.gravidade) - ordemG(b.gravidade));
  const [verAvisos, setVerAvisos] = useState(false);
  // Revisão em lote (Message Batches): a fila cuida da vistoria recém-concluída; o gestor pode adiantar.
  const lote = rc.iaPendentes?.lote;
  const emLote = !!lote && (lote.fila > 0 || lote.enviado > 0);
  const esperandoLote = !!lote?.ativo && pendentes.length > 0 && !progresso.rodando;

  useEffect(() => {
    if (progresso.terminouAgora && !progresso.erros.length) aviso('A IA terminou a revisão.');
  }, [progresso.terminouAgora, progresso.erros.length, aviso]);

  return (
    <section className="card cartao-ia">
      <div className="linha-entre">
        <div className="linha" style={{ gap: 10 }}>
          <span className="icone-ia"><Icone nome="ia" /></span>
          <div>
            <h2>Correção com IA</h2>
            <div className="suave pequeno">
              {progresso.rodando
                ? `Revisando item por item: ${progresso.feitos} de ${progresso.total}`
                : pendentes.length
                  ? emLote
                    ? `Revisão da Nova em andamento (lote) · na fila desde ${dataHoraBr(lote!.desde!)} · ${feitosBanco} de ${total} partes prontas`
                    : esperandoLote
                      ? `${feitosBanco} de ${total} partes revisadas · a Nova revisa em lote (até ~1 h depois de concluída, 50% mais barato)`
                      : `${feitosBanco} de ${total} partes revisadas`
                  : `Concluída · ${itens.length} itens e a revisão geral`}
            </div>
          </div>
        </div>
        {semBotao ? null : progresso.rodando ? (
          <button className="btn btn-p" onClick={aoPausar}>Pausar</button>
        ) : pendentes.length ? (
          <button className="btn btn-marinho btn-p" onClick={aoRodar} title={esperandoLote ? 'Roda a revisão agora, sem esperar o lote (preço normal)' : undefined}>
            <Icone nome="ia" tam={16} />{esperandoLote ? 'Corrigir agora' : feitosBanco > 0 ? 'Continuar de onde parou' : 'Corrigir com IA'}
          </button>
        ) : rc.revisao.situacao === 'em_revisao' ? (
          <button className="btn btn-p" onClick={() => setDeNovo(true)} title="A IA passa de novo em todos os itens e corrige os textos no padrão">
            <Icone nome="ia" tam={16} />Corrigir de novo com IA
          </button>
        ) : null}
      </div>
      {lote?.ultimo_erro && pendentes.length > 0 && !progresso.rodando && (
        <div className="aviso aviso-erro" style={{ marginTop: 10 }}>
          <Icone nome="alerta" />
          <span className="cresce">O lote não conseguiu revisar uma parte: {lote.ultimo_erro}. Use "Revisar agora".</span>
        </div>
      )}
      {(progresso.rodando || pendentes.length > 0) && (
        <div className="progresso" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>
      )}
      {progresso.erros.length > 0 && !progresso.rodando && (
        <div className="aviso aviso-erro" style={{ marginTop: 10 }}>
          <Icone nome="alerta" />
          <span className="cresce">{progresso.erros.length} {progresso.erros.length === 1 ? 'parte não foi revisada' : 'partes não foram revisadas'}: {progresso.erros[0].erro}</span>
          <button className="btn btn-p" onClick={aoRodar}>Tentar de novo</button>
        </div>
      )}

      {deNovo && !progresso.rodando && (
        <div className="aviso aviso-info" style={{ marginTop: 10 }}>
          <Icone nome="ia" />
          <span className="cresce">A IA passa de novo em todos os {itens.length} itens e já deixa cada texto corrigido no padrão (escrita e informação). Só o que mudar informação fica para você decidir.</span>
          <button className="btn btn-marinho btn-p" onClick={() => { setDeNovo(false); aoRevisarDeNovo(); }}>Corrigir de novo</button>
          <button className="btn btn-fantasma btn-p" onClick={() => setDeNovo(false)}>Cancelar</button>
        </div>
      )}

      <div className="resumo-ia-linha" style={{ marginTop: 12, fontWeight: 600 }}>{resumoIa(rc)}</div>

      {conferir.length > 0 && (
        <div className="aviso" style={{ marginTop: 10 }}>
          <Icone nome="ia" />
          <span className="cresce">
            {conferirFato > 0
              ? <><b>{conferirFato} {conferirFato === 1 ? 'correção muda informação' : 'correções mudam informação'}</b> e {conferirFato === 1 ? 'precisa' : 'precisam'} do seu aceite antes de liberar. Confira no item ou aceite tudo.</>
              : <>O laudo já mostra os textos corrigidos. Aceite para encerrar a conferência.</>}
          </span>
          <button className="btn btn-ok btn-p" disabled={aceitando} onClick={aceitarTodas}><Icone nome="ok" tam={16} />{aceitando ? 'Aceitando…' : `Aceitar todas (${conferir.length})`}</button>
        </div>
      )}

      {lista.length > 0 && (
        <div className="pilha-p" style={{ marginTop: 12 }}>
          <div className="rotulo-sec" style={{ margin: '4px 0' }}>Para você decidir</div>
          {(verTodos ? lista : lista.slice(0, 5)).map((a) => (
            <button key={a.id} className="achado-linha" onClick={() => (a.item_id ? irPara(a.item_id) : document.getElementById(ehDeMedidor(a) ? 'amb-medidores' : 'achados-gerais')?.scrollIntoView({ behavior: 'smooth' }))}>
              <span className={`selo ${corGravidade(a.gravidade)}`}>{ROTULO_GRAVIDADE[a.gravidade]}</span>
              <span className="cresce">
                <span className="forte">{a.item_id ? nomeItem.get(a.item_id) ?? 'Item' : ehDeMedidor(a) ? 'Medidores' : 'Vistoria inteira'}</span>
                <span className="suave"> — {a.descricao}</span>
              </span>
              <Icone nome="avancar" tam={16} />
            </button>
          ))}
          {lista.length > 5 && <button className="btn btn-fantasma btn-p" style={{ alignSelf: 'flex-start' }} onClick={() => setVerTodos(!verTodos)}>{verTodos ? 'Mostrar menos' : `Ver todos os ${lista.length}`}</button>}
        </div>
      )}
      {(avisos.length > 0 || rc.achados.some((a) => !a.item_id && !ehDeMedidor(a))) && (
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-fantasma btn-p" aria-expanded={verAvisos} onClick={() => setVerAvisos(!verAvisos)}>
            {verAvisos ? 'Esconder detalhes' : `Ver detalhes${avisos.length ? ` (${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'})` : ''}`}
          </button>
          {verAvisos && (
            <div className="pilha-p" style={{ marginTop: 8 }}>
              {avisos.slice(0, 200).map((a) => (
                <button key={a.id} className="achado-linha" onClick={() => (a.item_id ? irPara(a.item_id) : document.getElementById(ehDeMedidor(a) ? 'amb-medidores' : 'achados-gerais')?.scrollIntoView({ behavior: 'smooth' }))}>
                  <span className={`selo ${corGravidade(a.gravidade)}`}>{ROTULO_GRAVIDADE[a.gravidade]}</span>
                  <span className="cresce">
                    <span className="forte">{a.item_id ? nomeItem.get(a.item_id) ?? 'Item' : ehDeMedidor(a) ? 'Medidores' : 'Vistoria inteira'}</span>
                    <span className="suave"> — {a.descricao}</span>
                  </span>
                  <Icone nome="avancar" tam={16} />
                </button>
              ))}
              {gerais.length > 0 || rc.achados.some((a) => !a.item_id && !ehDeMedidor(a)) ? (
        <div id="achados-gerais" className="pilha-p" style={{ marginTop: 12 }}>
          <div className="rotulo-sec" style={{ margin: '4px 0' }}>Vistoria inteira (regras e leitura geral)</div>
          <ListaAchados achados={rc.achados.filter((a) => !a.item_id && !ehDeMedidor(a))} />
        </div>
      ) : null}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
const ordemG = (g: string) => (g === 'alta' ? 0 : g === 'media' ? 1 : 2);

// ---------- ambiente e item ----------

function Ambiente({ a, rc, urls, saida, recarregar, abrir }: { a: AmbienteLaudo; rc: RevisaoCompleta; urls: Urls; saida: boolean; recarregar: () => void; abrir: (f: FotoVer[], i: number) => void }) {
  const conta = useConta();
  const podeImob = imobPodeIncluir(conta, rc);
  const [refazer, setRefazer] = useState(false);
  const [editar, setEditar] = useState(false);
  const [renomear, setRenomear] = useState(false);
  const aviso = useAviso();
  const podeExcluir = usePodeExcluirLaudo();
  async function excluirDoApp() {
    if (!confirm(`Excluir o ambiente "${a.nome}" inteiro do laudo, com os ${a.itens.length} itens e as fotos dele?\n\nSai do laudo, do PDF e dos links. Fica guardado e dá para restaurar em "Excluídos do laudo".`)) return;
    try {
      const r = await excluirDoLaudo(rc.resumo.id, 'ambiente', a.id);
      aviso(`Ambiente excluído do laudo (${r.itens} itens, ${r.fotos} fotos).`);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  async function excluir() {
    if (!confirm(`Excluir o ambiente "${a.nome}", incluído pelo painel? Ele sai do laudo com os itens e as fotos incluídas nele.`)) return;
    try {
      await dados.excluirAmbientePainel(rc.resumo.id, a.id);
      aviso('Ambiente excluído.');
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }
  const fotos = a.itens.reduce((n, i) => n + i.fotos.length, 0);
  const refAmb = rc.refazer.filter((x) => x.ambiente_id === a.id && !x.item_id && x.situacao === 'pendente');
  return (
    <section className="card ambiente" id={`amb-${a.id}`}>
      <div className="ambiente-cab">
        <span className="num">{String(a.numero).padStart(2, '0')}</span>
        <div className="cresce">
          <h2>{a.nome}</h2>
          <div className="suave pequeno">{a.itens.length} itens · {fotos} fotos{a.observacao ? ` · ${a.observacao}` : ''}</div>
        </div>
        {a.tipo === 'telhado' && <span className="selo selo-azul" title="Imagens captadas por drone; vídeo de até 2 minutos">drone</span>}
        {(conta.gestor || (podeImob && a.porImob)) && a.painel && (
          <>
            <button className="btn btn-p" onClick={() => setEditar(true)} title="Mudar o nome e os itens deste ambiente"><Icone nome="lapis" tam={15} />Editar</button>
            <button className="btn btn-p btn-fantasma" onClick={excluir} title="Excluir este ambiente, incluído pelo painel"><Icone nome="lixo" tam={15} /></button>
          </>
        )}
        {(conta.gestor || podeImob) && !a.painel && <button className="btn btn-p so-desk" onClick={() => setEditar(true)} title="Incluir itens neste ambiente pelo painel (ou mudar os que foram incluídos)">+ Item</button>}
        {conta.gestor && !a.painel && <button className="btn btn-p so-desk" onClick={() => setRenomear(true)} title="Mudar o nome deste ambiente (ex.: Área gourmet → Área de piscina)"><Icone nome="lapis" tam={15} />Renomear</button>}
        {conta.gestor && !a.painel && <button className="btn btn-p so-desk" onClick={() => setRefazer(true)}><Icone nome="refazer" tam={16} />Refazer ambiente</button>}
        {podeExcluir && !a.painel && <button className="btn btn-p btn-perigo" onClick={() => void excluirDoApp()} title="Excluir este ambiente inteiro do laudo (dá para restaurar)"><Icone nome="lixo" tam={15} /></button>}
        {/* celular: o índice lateral e o botão acima somem — ficam neste menu */}
        <MenuMais className="so-cel" rotulo={`Ações do ambiente ${a.nome}`} itens={[
          ...((conta.gestor || podeImob) && !a.painel ? [{ rotulo: 'Incluir item', ic: 'lapis' as const, ao: () => setEditar(true) }] : []),
          ...(conta.gestor && !a.painel ? [{ rotulo: 'Renomear ambiente', ic: 'lapis' as const, ao: () => setRenomear(true) }] : []),
          ...(conta.gestor ? [{ rotulo: 'Refazer ambiente', ic: 'refazer' as const, ao: () => setRefazer(true) }] : []),
          ...(podeExcluir && !a.painel ? [{ rotulo: 'Excluir ambiente do laudo', ic: 'lixo' as const, ao: () => void excluirDoApp() }] : []),
          ...(rc.laudo.ambientes.length > 1 ? [{ rotulo: 'Ir para o ambiente', titulo: true }] : []),
          ...rc.laudo.ambientes.filter((x) => x.id !== a.id).map((x) => ({
            rotulo: `${x.numero}. ${x.nome}`, ao: () => document.getElementById(`amb-${x.id}`)?.scrollIntoView({ behavior: 'smooth' }),
          })),
        ]} />
      </div>
      {refAmb.map((x) => <AvisoRefazer key={x.id} r={x} recarregar={recarregar} />)}
      {saida && (
        <div className="cab-comparar so-desk">
          <span>Entrada</span>
          <span>{rotuloTipo(rc.resumo.tipo)}</span>
        </div>
      )}
      {a.itens.map((i) => <Item key={i.id} i={i} a={a} rc={rc} urls={urls} recarregar={recarregar} abrir={abrir} />)}
      {editar && <ModalAmbientePainel vistoriaId={rc.resumo.id} ambiente={a} aoFechar={() => setEditar(false)} aoSalvar={() => { setEditar(false); recarregar(); }} />}
      {renomear && <ModalRenomearAmbiente vistoriaId={rc.resumo.id} ambiente={a} aoFechar={() => setRenomear(false)} aoSalvar={() => { setRenomear(false); recarregar(); }} />}
      {refazer && <ModalRefazer vistoriaId={rc.resumo.id} ambienteId={a.id} itemId={null} titulo={`Refazer o ambiente ${a.nome}`} aoFechar={() => setRefazer(false)} aoSalvar={() => { setRefazer(false); recarregar(); }} />}
    </section>
  );
}

/** Achado da IA ou das regras sobre os medidores (leitura, foto, medidor faltando). */
const ehDeMedidor = (x: AchadoIa) => x.ambiente_id === 'medidores' || !!x.item_id?.startsWith('medidor:');

/** Editar ou incluir um medidor pelo painel, com os mesmos campos do app (rv_alterar_medidor). */
function ModalMedidor({ m, vistoriaId, aoFechar, aoSalvar }: { m: MedidorLaudo; vistoriaId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const novo = !!m.ausente;
  const [naoPossui, setNaoPossui] = useState(novo ? false : m.naoPossui);
  const [semAcesso, setSemAcesso] = useState(!!m.semAcesso);
  const [ligado, setLigado] = useState<boolean | null>(m.ligado);
  const [numero, setNumero] = useState(m.numero);
  const [leitura, setLeitura] = useState(m.leitura);
  const [motivo, setMotivo] = useState(m.motivoSemAcesso ?? '');
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const mudar = <T,>(f: (v: T) => void) => (v: T) => { f(v); setSujo(true); };
  const falta = !naoPossui && !semAcesso && (!numero.trim() || !leitura.trim());

  async function gravar(novos: DadosMedidor | null, ok: string) {
    setSalvando(true);
    try {
      await dados.alterarMedidor(vistoriaId, m.tipo, novos);
      aviso(ok);
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  const salvar = () => gravar({ nao_possui: naoPossui, ligado: naoPossui ? null : ligado, numero: numero.trim(), leitura: leitura.trim(), sem_acesso: !naoPossui && semAcesso, motivo_sem_acesso: motivo.trim() },
    'Medidor salvo. Se o laudo já estava liberado, o PDF está sendo gerado de novo.');
  const excluir = () => { if (confirm(`Excluir o medidor de ${m.rotulo.toLowerCase()} incluído pelo painel? Ele volta a ficar como veio do app (sem este medidor) e as fotos incluídas nele saem do laudo.`)) void gravar(null, 'Medidor excluído.'); };
  const desfazer = () => { if (confirm('Voltar este medidor ao que o vistoriador mandou pelo app?')) void gravar(null, 'Medidor voltou ao que veio do app.'); };

  return (
    <Modal titulo={`Medidor de ${m.rotulo.toLowerCase()}`} aoFechar={aoFechar} sujo={sujo}
      rodape={(
        <>
          {m.painel && (m.painel.criado
            ? <button className="btn btn-perigo" disabled={salvando} onClick={excluir}><Icone nome="lixo" tam={15} />Excluir medidor</button>
            : <button className="btn btn-fantasma" disabled={salvando} onClick={desfazer}>Voltar ao que veio do app</button>)}
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={salvando || falta || (!sujo && !novo)} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </>
      )}>
      <div className="pilha" style={{ gap: 12 }}>
        <div className="campo">
          <span>O imóvel tem este medidor?</span>
          <div className="opcoes" role="group" aria-label="O imóvel tem este medidor">
            <button type="button" className="opcao" aria-pressed={!naoPossui} onClick={() => mudar(setNaoPossui)(false)}>Possui</button>
            <button type="button" className="opcao" aria-pressed={naoPossui} onClick={() => mudar(setNaoPossui)(true)}>Não possui</button>
          </div>
        </div>
        {!naoPossui && (
          <>
            <div className="campo">
              <span>Situação</span>
              <div className="opcoes" role="group" aria-label="Situação do medidor">
                <button type="button" className="opcao" aria-pressed={ligado === true} onClick={() => mudar(setLigado)(true)}>Ligado</button>
                <button type="button" className="opcao" aria-pressed={ligado === false} onClick={() => mudar(setLigado)(false)}>Desligado</button>
                <button type="button" className="opcao" aria-pressed={ligado === null} onClick={() => mudar(setLigado)(null)}>Não informado</button>
              </div>
            </div>
            <label className="campo">
              <span>Nº do medidor{semAcesso ? '' : ' *'}</span>
              <input className="entrada" maxLength={60} value={numero} onChange={(e) => mudar(setNumero)(e.target.value)} />
            </label>
            <label className="campo">
              <span>Leitura{semAcesso ? '' : ' *'}</span>
              <input className="entrada" maxLength={60} value={leitura} onChange={(e) => mudar(setLeitura)(e.target.value)} />
            </label>
            <label className="linha" style={{ gap: 8 }}>
              <input type="checkbox" checked={semAcesso} onChange={(e) => mudar(setSemAcesso)(e.target.checked)} />
              <span>Sem acesso ao medidor</span>
            </label>
            {semAcesso && (
              <label className="campo">
                <span>Motivo (aparece no laudo)</span>
                <input className="entrada" maxLength={200} value={motivo} onChange={(e) => mudar(setMotivo)(e.target.value)} placeholder="ex.: quadro trancado pelo condomínio" />
              </label>
            )}
          </>
        )}
        <div className="suave pequeno">
          Vale para o PDF, a versão web e os links, e continua valendo se o app enviar a vistoria de novo. O que o vistoriador
          mandou fica guardado e dá para voltar.
        </div>
      </div>
    </Modal>
  );
}

/** Fotos das chaves (Tiago, 02/12/2026): a equipe Renova inclui, tira do laudo e restaura. O texto fica no botão "Chaves". */
function FotosChaves({ numero, rc, urls, recarregar, abrir }: { numero: number; rc: RevisaoCompleta; urls: Urls; recarregar: () => void; abrir: (f: FotoVer[], i: number) => void }) {
  const aviso = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const fotos = rc.laudo.fotosChaves ?? [];
  const itemId = `chaves:${rc.resumo.id}`;
  async function acao(f: () => Promise<void>, ok: string) {
    setOcupado(true);
    try {
      await f();
      aviso(ok);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  function remover(f: FotoLaudo) {
    if (ocupado) return;
    const nome = f.midia === 'video' ? 'este vídeo' : 'esta foto';
    if (f.painel) {
      if (!confirm(`Excluir ${nome}, incluído pelo painel? Sai do laudo, do PDF e dos links.`)) return;
      void acao(() => dados.ajustarMidia(rc.resumo.id, 'excluir', f.id), 'Excluída do laudo.');
    } else {
      if (!confirm(`Tirar ${nome} do laudo? Sai do PDF, da versão web e dos links. O original fica guardado e dá para restaurar.`)) return;
      void acao(() => dados.ajustarMidia(rc.resumo.id, 'ocultar', f.id), 'Tirada do laudo. Para desfazer, use "Removidas" nas chaves.');
    }
  }
  return (
    <section className="card ambiente" id="amb-chaves">
      <div className="ambiente-cab">
        <span className="num">{String(numero).padStart(2, '0')}</span>
        <div className="cresce">
          <h2>Chaves</h2>
          <div className="suave pequeno">{fotos.length} {fotos.length === 1 ? 'foto' : 'fotos'} · o texto e a quantidade ficam no botão "Chaves", no topo</div>
        </div>
      </div>
      <Fotos fotos={fotos} urls={urls} rotulo="Chaves" abrir={abrir} remover={remover} />
      <MidiasMaster i={{ id: itemId, fotos, fotosRemovidas: rc.laudo.fotosChavesRemovidas }} vistoriaId={rc.resumo.id} urls={urls} ocupado={ocupado} acao={acao} />
    </section>
  );
}

/** Medidores (energia, água, gás): situação, número, leitura (na saída, a da entrada ao lado), fotos e achados. */
const NUM = { fontVariantNumeric: 'tabular-nums' } as const;

function Medidores({ ms, numero, rc, urls, recarregar, abrir }: { ms: MedidorLaudo[]; numero: number; rc: RevisaoCompleta; urls: Urls; recarregar: () => void; abrir: (f: FotoVer[], i: number) => void }) {
  const conta = useConta();
  const aviso = useAviso();
  const [ocupado, setOcupado] = useState(false);
  // Fotos do medidor pelo painel (Tiago, 17/11/2026): mesmas regras do item — só o ADM master inclui, tira e restaura.
  async function acao(f: () => Promise<void>, ok: string) {
    setOcupado(true);
    try {
      await f();
      aviso(ok);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  function removerMidia(f: FotoLaudo) {
    if (ocupado) return;
    const nome = f.midia === 'video' ? 'este vídeo' : 'esta foto';
    if (f.painel) {
      if (!confirm(`Excluir ${nome}, incluído pelo painel? Sai do laudo, do PDF e dos links.`)) return;
      void acao(() => dados.ajustarMidia(rc.resumo.id, 'excluir', f.id), 'Excluída do laudo.');
    } else {
      if (!confirm(`Tirar ${nome} do laudo? Sai do PDF, da versão web e dos links. O original fica guardado e dá para restaurar.`)) return;
      void acao(() => dados.ajustarMidia(rc.resumo.id, 'ocultar', f.id), 'Tirada do laudo. Para desfazer, use "Removidas" no medidor.');
    }
  }
  const [editar, setEditar] = useState<MedidorLaudo | null>(null);
  const reais = ms;
  // Equipe Renova: os três medidores aparecem, para incluir pelo painel o que o app não mandou (Tiago, 17/11/2026).
  if (conta.gestor) {
    ms = [...ms, ...(['energia', 'agua', 'gas'] as const).filter((t) => !reais.some((m) => m.tipo === t)).map((t): MedidorLaudo => ({
      tipo: t, rotulo: ({ energia: 'Energia', agua: 'Água', gas: 'Gás' })[t], itemId: `medidor:${rc.resumo.id}:${t}`,
      naoPossui: true, ligado: null, numero: '', leitura: '', fotos: [], ausente: true,
    }))].sort((a, b) => ['energia', 'agua', 'gas'].indexOf(a.tipo) - ['energia', 'agua', 'gas'].indexOf(b.tipo));
  }
  const fotos = ms.reduce((n, m) => n + m.fotos.length, 0);
  const comEntrada = ms.some((m) => m.leituraEntrada);
  const achados = conta.gestor ? rc.achados.filter(ehDeMedidor) : [];
  const gerais = achados.filter((x) => !ms.some((m) => m.itemId === x.item_id));
  const situacao = (m: MedidorLaudo) => (m.ausente ? 'Não registrado no app' : m.naoPossui ? 'Não possui' : m.semAcesso ? 'Sem acesso' : m.ligado == null ? 'Não informado' : m.ligado ? 'Ligado' : 'Desligado');
  return (
    <section className="card ambiente" id="amb-medidores">
      <div className="ambiente-cab">
        <span className="num">{String(numero).padStart(2, '0')}</span>
        <div className="cresce">
          <h2>Medidores</h2>
          <div className="suave pequeno">{reais.length ? `${reais.length} ${reais.length === 1 ? 'medidor' : 'medidores'} · ${fotos} fotos` : 'Nenhum medidor registrado no app'}</div>
        </div>
      </div>
      <ListaAchados achados={gerais} />
      {ms.map((m) => {
        const doMedidor = achados.filter((x) => x.item_id === m.itemId);
        const destaque = new Set(doMedidor.filter((x) => x.situacao === 'aberto' && x.foto_indice != null).map((x) => x.foto_indice!));
        const semLeitura = !m.naoPossui && !m.leitura;
        return (
          <div key={m.tipo} className="item" id={`item-${m.itemId}`}>
            <div className="linha" style={{ gap: 6 }}>
              <span className="item-nome">{m.rotulo}</span>
              <span className={`selo ${m.naoPossui ? '' : m.ligado ? 'selo-verde' : m.ligado === false ? 'selo-laranja' : ''}`}>{situacao(m)}</span>
              {m.painel && <span className="selo selo-laranja" title={`Por ${m.painel.por}${m.painel.em ? ' em ' + new Date(m.painel.em).toLocaleString('pt-BR') : ''}`}>corrigido no painel</span>}
              <span className="cresce" />
              {conta.gestor && (
                <button className="btn btn-p" disabled={ocupado} onClick={() => setEditar(m)}>
                  <Icone nome="lapis" tam={14} />{m.ausente || m.naoPossui ? 'Incluir medidor' : 'Editar'}
                </button>
              )}
            </div>
            {!m.naoPossui && m.semAcesso && m.motivoSemAcesso && <div className="suave pequeno" style={{ marginTop: 4 }}>Sem acesso: {m.motivoSemAcesso}</div>}
            {!m.naoPossui && (
              <div className="linha pequeno" style={{ gap: 18, marginTop: 6, flexWrap: 'wrap' }}>
                <span><span className="suave">Nº do medidor: </span><b style={NUM}>{m.numero || '—'}</b></span>
                {comEntrada && <span><span className="suave">Leitura na entrada: </span><b style={NUM}>{m.leituraEntrada || '—'}</b></span>}
                <span><span className="suave">{comEntrada ? 'Leitura agora: ' : 'Leitura: '}</span><b style={semLeitura ? { ...NUM, color: 'var(--pendente)' } : NUM}>{m.leitura || 'sem leitura'}</b></span>
              </div>
            )}
            {!m.naoPossui && <Fotos fotos={m.fotos} urls={urls} destaque={destaque} rotulo={`Medidor de ${m.rotulo.toLowerCase()}`} abrir={abrir} remover={conta.master ? removerMidia : undefined} />}
            {!m.naoPossui && conta.master && <MidiasMaster i={{ id: m.itemId, fotos: m.fotos, fotosRemovidas: m.fotosRemovidas }} vistoriaId={rc.resumo.id} urls={urls} ocupado={ocupado} acao={acao} />}
            <ListaAchados achados={doMedidor} fotos={m.fotos} urls={urls} rotulo={`Medidor de ${m.rotulo.toLowerCase()}`} abrir={abrir} itemNome={`Medidor de ${m.rotulo.toLowerCase()}`} />
          </div>
        );
      })}
      {editar && <ModalMedidor m={editar} vistoriaId={rc.resumo.id} aoFechar={() => setEditar(null)} aoSalvar={() => { setEditar(null); recarregar(); }} />}
    </section>
  );
}

// Saída (Tiago, 28/11/2026): toda alteração precisa da classificação conferida contra o texto da entrada — sem isso o
// servidor não libera (bloqueio duro, vale até para o master). "Já constava na entrada" e "desgaste" não são cobráveis.
const OPCOES_CLASSIF: { v: ClassificacaoSaida; t: string; d: string }[] = [
  { v: 'dano', t: 'Dano · cobrar', d: 'A entrada registrou em bom estado e piorou fora do uso normal.' },
  { v: 'desgaste', t: 'Desgaste natural', d: 'Uso normal do imóvel. Não se cobra (art. 23, III).' },
  { v: 'ja_constava', t: 'Já constava na entrada', d: 'O defeito já está no texto ou nas fotos da entrada. Não se cobra.' },
  { v: 'alteracao', t: 'Alteração · locador verifica', d: 'Modificação feita na locação (art. 23, VI; art. 36).' },
  { v: 'manutencao', t: 'Estrutura · locador', d: 'Infiltração, umidade, trinca estrutural (art. 22).' },
];

function ConferirClassificacao({ i, rc, ocupado, acao }: { i: ItemLaudo; rc: RevisaoCompleta; ocupado: boolean; acao: (f: () => Promise<void>, ok: string) => void }) {
  const atual = rc.classificacoes?.[i.id];
  const doApp = (i.classificacao ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const sugestao = (OPCOES_CLASSIF.find((o) => doApp.startsWith(o.v))?.v ?? '') as ClassificacaoSaida | '';
  const [escolha, setEscolha] = useState<ClassificacaoSaida | ''>(atual?.classificacao ?? sugestao);
  const [obs, setObs] = useState(atual?.obs ?? '');
  const [editando, setEditando] = useState(!atual);
  const travado = rc.revisao.situacao !== 'em_revisao';
  if (atual && !editando) {
    const o = OPCOES_CLASSIF.find((x) => x.v === atual.classificacao);
    return (
      <div className="classif-ok">
        <Icone nome="ok" tam={15} />
        <span><b>Classificação conferida com a entrada:</b> {o?.t ?? atual.classificacao}{atual.obs ? ` · ${atual.obs}` : ''}
          <span className="suave pequeno"> · {atual.por.split('@')[0]} em {dataHoraBr(atual.em)}</span></span>
        {!travado && <button type="button" className="btn btn-fantasma btn-p" style={{ marginLeft: 'auto' }} onClick={() => setEditando(true)}>Alterar</button>}
      </div>
    );
  }
  return (
    <div className="classif-pendente">
      <div className="pequeno forte"><Icone nome="alerta" tam={14} /> Confira com a entrada antes de liberar: o que esta alteração é?</div>
      <div className="classif-opcoes" role="radiogroup" aria-label="Classificação da alteração">
        {OPCOES_CLASSIF.map((o) => (
          <label key={o.v} className={`classif-op${escolha === o.v ? ' ativa' : ''}`} title={o.d}>
            <input type="radio" name={`classif-${i.id}`} value={o.v} checked={escolha === o.v} onChange={() => setEscolha(o.v)} disabled={travado} />
            <span>{o.t}</span>
          </label>
        ))}
      </div>
      {escolha && <p className="suave pequeno" style={{ margin: '4px 0' }}>{OPCOES_CLASSIF.find((o) => o.v === escolha)?.d}</p>}
      <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="campo" style={{ flex: '1 1 240px' }} placeholder="Observação (opcional): ex. mancha já citada na entrada, foto 3" value={obs} onChange={(e) => setObs(e.target.value)} disabled={travado} maxLength={240} />
        <button type="button" className="btn btn-ok btn-p" disabled={!escolha || ocupado || travado}
          onClick={() => escolha && acao(async () => { await dados.classificarItem(rc.resumo.id, i.id, escolha, obs); setEditando(false); }, 'Classificação conferida.')}>
          <Icone nome="ok" tam={16} />Conferido com a entrada
        </button>
        {atual && <button type="button" className="btn btn-fantasma btn-p" onClick={() => setEditando(false)}>Cancelar</button>}
      </div>
    </div>
  );
}

function Item({ i, a, rc, urls, recarregar, abrir }: { i: ItemLaudo; a: AmbienteLaudo; rc: RevisaoCompleta; urls: Urls; recarregar: () => void; abrir: (f: FotoVer[], i: number) => void }) {
  const conta = useConta();
  const aviso = useAviso();
  const [corrigir, setCorrigir] = useState(false);
  const [refazer, setRefazer] = useState(false);
  const [verDif, setVerDif] = useState(false);
  const [verAvisos, setVerAvisos] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  // Fotos: no item que veio do app, incluir é do ADM master e tirar do laudo só tiago@ e contato@ (Tiago 26/11/2026);
  // no item incluído pelo painel, toda a equipe Renova.
  const podeExcluir = usePodeExcluirLaudo();
  const midiaImob = imobPodeIncluir(conta, rc) && !!i.porImob;
  const podeMidia = conta.master || podeExcluir || (conta.gestor && !!i.painel) || midiaImob;
  const podeTirar = podeExcluir || (conta.gestor && !!i.painel) || midiaImob;
  async function excluirItem() {
    if (!confirm(`Excluir o item "${i.nome}" do laudo${i.fotos.length ? `, com ${i.fotos.length} fotos` : ''}?\n\nSai do laudo, do PDF e dos links. Fica guardado e dá para restaurar em "Excluídos do laudo".`)) return;
    await acao(async () => { await excluirDoLaudo(rc.resumo.id, 'item', i.id); }, 'Item excluído do laudo.');
  }
  const achados = conta.gestor ? rc.achados.filter((x) => x.item_id === i.id) : [];
  const destaque = new Set(achados.filter((x) => x.situacao === 'aberto' && x.foto_indice != null).map((x) => x.foto_indice!));
  const refs = rc.refazer.filter((x) => x.item_id === i.id && x.situacao === 'pendente');
  const rotulo = `${a.nome} › ${i.nome}`;
  const corrIa = i.correcaoIa;
  const execOk = rc.execucoes.some((e) => e.item_id === i.id && e.situacao === 'concluida');

  async function acao(f: () => Promise<void>, ok: string) {
    setOcupado(true);
    try {
      await f();
      aviso(ok);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  function removerMidia(f: FotoLaudo) {
    if (ocupado) return;
    const nome = f.midia === 'video' ? 'este vídeo' : 'esta foto';
    if (f.painel) {
      if (!confirm(`Excluir ${nome}, incluído pelo painel? Sai do laudo, do PDF e dos links.`)) return;
      void acao(() => dados.ajustarMidia(rc.resumo.id, 'excluir', f.id), 'Excluída do laudo.');
    } else {
      if (!confirm(`Tirar ${nome} do laudo? Sai do PDF, da versão web e dos links. O original fica guardado e dá para restaurar.`)) return;
      void acao(() => dados.ajustarMidia(rc.resumo.id, 'ocultar', f.id), 'Tirada do laudo. Para desfazer, use "Removidas" no item.');
    }
  }

  const texto = (
    <>
      <p className={`item-texto${i.texto ? '' : ' vazio-texto'}`}>{i.texto ? <TextoDestacado texto={i.texto} /> : 'Sem texto.'}</p>
      {(i.classificacao || i.reparo) && (
        <div className="linha" style={{ gap: 8, marginTop: 6 }}>
          {i.classificacao && <span className="selo selo-vermelho">{i.classificacao}</span>}
          {i.reparo && <span className="forte pequeno">{i.reparo}</span>}
        </div>
      )}
    </>
  );

  return (
    <div className={`item${i.subitem ? ' subitem' : ''}`} id={`item-${i.id}`}>
      <div className="linha" style={{ gap: 6 }}>
        <span className="item-num">{i.numero}</span>
        <span className="item-nome">{i.nome}</span>
        {conta.gestor && corrIa && (corrIa.situacao === 'aplicada'
          ? <span className="selo selo-azul"><Icone nome="ia" tam={12} />Corrigido pela IA · conferir</span>
          : <span className="selo"><Icone nome="ia" tam={12} />Corrigido pela IA</span>)}
        {conta.gestor && i.correcaoManual && <span className="selo">Corrigido pelo revisor</span>}
        {conta.gestor && !execOk && rc.revisao.situacao === 'em_revisao' && <span className="selo">IA ainda não revisou</span>}
        {podeExcluir && !i.painel && <button className="btn btn-p btn-fantasma" style={{ marginLeft: 'auto' }} disabled={ocupado} onClick={() => void excluirItem()} title="Excluir este item do laudo (dá para restaurar)" aria-label={`Excluir o item ${i.nome}`}><Icone nome="lixo" tam={15} /></button>}
      </div>

      {i.entrada ? (
        <div className="comparar">
          <div className="lado-entrada">
            <div className="rotulo-lado">Entrada{i.entrada.numero ? ` · ${i.entrada.numero}` : ''}</div>
            <p className="item-texto suave">{i.entrada.texto || 'Sem texto na entrada.'}</p>
            {i.entrada.fotos.length > 0 ? <Fotos fotos={i.entrada.fotos} urls={urls} rotulo={`Entrada · ${rotulo}`} abrir={abrir} /> : null}
          </div>
          <div className="lado-saida">
            <div className="rotulo-lado">{rotuloTipo(rc.resumo.tipo)}</div>
            {texto}
            <Fotos fotos={i.fotos} urls={urls} destaque={destaque} rotulo={rotulo} abrir={abrir} remover={podeTirar ? removerMidia : undefined} />
            {podeMidia && <MidiasMaster i={i} vistoriaId={rc.resumo.id} urls={urls} ocupado={ocupado} acao={acao} telhado={a.tipo === 'telhado'} />}
          </div>
        </div>
      ) : (
        <>
          {texto}
          <Fotos fotos={i.fotos} urls={urls} destaque={destaque} rotulo={rotulo} abrir={abrir} remover={podeTirar ? removerMidia : undefined} />
          {podeMidia && <MidiasMaster i={i} vistoriaId={rc.resumo.id} urls={urls} ocupado={ocupado} acao={acao} telhado={a.tipo === 'telhado'} />}
        </>
      )}

      {conta.gestor && rc.resumo.tipo === 'saida' && i.situacao === 'alterado' && (
        <ConferirClassificacao i={i} rc={rc} ocupado={ocupado} acao={acao} />
      )}

      {conta.gestor && corrIa && (
        <div className={corrIa.tipo === 'fato' ? `caixa-ia${corrIa.situacao === 'aplicada' ? ' caixa-ia-fato' : ''}` : 'ia-discreta'}>
          <div className="linha-entre">
            <span className="pequeno">
              <Icone nome="ia" tam={14} />{' '}
              {corrIa.tipo !== 'fato'
                ? <span className="suave">A IA corrigiu a escrita deste texto.</span>
                : corrIa.situacao === 'aplicada'
                ? corrIa.tipo === 'fato'
                  ? <><b>A IA corrigiu este texto no padrão, mudando informação.</b> Confira as trocas abaixo.</>
                  : <>A IA corrigiu a escrita deste texto (sem mudar informação).</>
                : <>Correção da IA conferida.</>}
            </span>
            <span className="linha" style={{ gap: 4 }}>
              {corrIa.tipo !== 'fato' || corrIa.situacao !== 'aplicada'
                ? <button className="btn btn-fantasma btn-p" onClick={() => setVerDif(!verDif)}>{verDif ? 'Esconder' : 'Ver o que mudou'}</button>
                : null}
              {corrIa.situacao === 'aplicada' && corrIa.tipo === 'fato' && (
                <button className="btn btn-ok btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(corrIa.id, 'aceita'), 'Correção aceita.')}><Icone nome="ok" tam={16} />Aceitar</button>
              )}
              {(corrIa.tipo === 'fato' || verDif) && (
                <button className="btn btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(corrIa.id, 'desfeita'), 'Correção desfeita. Voltou o texto anterior.')}><Icone nome="desfazer" tam={16} />Desfazer</button>
              )}
            </span>
          </div>
          {(verDif || (corrIa.tipo === 'fato' && corrIa.situacao === 'aplicada')) && <Diferencas c={corrIa} aoAjustar={async (x, n) => { await ajustarTrocaIa(rc, corrIa, i.texto, x, n); aviso('Troca ajustada e salva.'); recarregar(); }} />}
        </div>
      )}

      {conta.gestor && i.sugestoes.map((s) => (
        <div key={s.id} className="caixa-sugestao">
          <div className="pequeno forte"><Icone nome="ia" tam={14} /> A IA sugere mudar um fato (olhando as fotos):</div>
          {s.alteracoes?.length ? s.alteracoes.map((x, k) => (
            <TrocaIa key={`${k}-${x.para}`} x={x} aoAjustar={async (n) => { await ajustarTrocaIa(rc, s, s.texto_corrigido, x, n); aviso('Sugestão aceita com o seu ajuste.'); recarregar(); }} />
          )) : (
            <div className="pilha-p" style={{ marginTop: 6 }}><div className="texto-antigo">{s.texto_original}</div><div className="forte" style={{ color: 'var(--ok)' }}>{s.texto_corrigido}</div></div>
          )}
          {s.avisos?.length ? <div className="suave mini">{s.avisos.join(' · ')}</div> : null}
          <div className="linha" style={{ gap: 6, marginTop: 8 }}>
            <button className="btn btn-ok btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(s.id, 'aceita'), 'Sugestão aceita.')}><Icone nome="ok" tam={16} />Aceitar</button>
            <button className="btn btn-p" disabled={ocupado} onClick={() => acao(() => dados.decidirCorrecao(s.id, 'rejeitada'), 'Sugestão rejeitada.')}>Rejeitar</button>
          </div>
        </div>
      ))}

      <ListaAchados achados={verAvisos ? achados : achados.filter((x) => x.gravidade === 'alta')} fotos={i.fotos} urls={urls} rotulo={rotulo} abrir={abrir} itemNome={i.nome} trecho={i.texto} />
      {(() => { const n = achados.filter((x) => x.gravidade !== 'alta').length; return n > 0 ? (
        <button className="btn btn-fantasma btn-p" style={{ alignSelf: 'flex-start' }} aria-expanded={verAvisos} onClick={() => setVerAvisos(!verAvisos)}>
          {verAvisos ? 'Esconder avisos da IA' : `${n} ${n === 1 ? 'aviso' : 'avisos'} da IA`}
        </button>
      ) : null; })()}
      {refs.map((x) => <AvisoRefazer key={x.id} r={x} recarregar={recarregar} />)}

      {!conta.gestor && conta.imob?.admin && rc.revisao.situacao !== 'em_revisao' && (
        // Administrador da imobiliária: só a correção do texto (liberar, refazer e IA ficam com a Renova).
        <div className="item-acoes">
          <button className="btn btn-p" onClick={() => setCorrigir(true)}><Icone nome="lapis" tam={16} />Corrigir texto</button>
        </div>
      )}
      {conta.gestor && (
        <div className="item-acoes">
          <button className="btn btn-p" onClick={() => setCorrigir(true)}><Icone nome="lapis" tam={16} />Corrigir texto</button>
          <button className="btn btn-p" onClick={() => setRefazer(true)}><Icone nome="refazer" tam={16} />Pedir para refazer</button>
          {rc.revisao.situacao === 'em_revisao' && (
            <button className="btn btn-fantasma btn-p" disabled={ocupado} onClick={() => acao(() => dados.iaRevisarItem(rc.resumo.id, i.id), 'A IA revisou o item de novo.')}><Icone nome="ia" tam={16} />{ocupado ? 'Revisando…' : 'Revisar de novo com a IA'}</button>
          )}
        </div>
      )}

      {corrigir && <ModalCorrigir rc={rc} a={a} i={i} aoFechar={() => setCorrigir(false)} aoSalvar={() => { setCorrigir(false); recarregar(); }} />}
      {refazer && <ModalRefazer vistoriaId={rc.resumo.id} ambienteId={a.id} itemId={i.id} titulo={`Refazer ${rotulo}`} aoFechar={() => setRefazer(false)} aoSalvar={() => { setRefazer(false); recarregar(); }} />}
    </div>
  );
}

/** Troca (de → para) da IA com "Ajustar": o revisor corrige só esta troca, escrevendo como deve ficar. */
function TrocaIa({ x, aoAjustar }: { x: AlteracaoIa; aoAjustar?: (novo: string) => Promise<void> }) {
  const [editando, setEditando] = useState(false);
  const [v, setV] = useState(x.para);
  const [salvando, setSalvando] = useState(false);
  const aviso = useAviso();
  async function salvar() {
    if (!aoAjustar) return;
    if (v.trim() === x.para.trim()) { setEditando(false); return; }
    setSalvando(true);
    try {
      await aoAjustar(v);
      setEditando(false);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className={`troca pequeno${x.tipo === 'fato' ? ' troca-fato' : ''}`}>
      {x.de ? <span className="de">{x.de}</span> : <span className="suave mini">acrescentou</span>}
      <Icone nome="avancar" tam={14} />
      {editando ? (
        <span className="linha cresce" style={{ gap: 6 }}>
          <input autoFocus value={v} disabled={salvando} onChange={(e) => setV(e.target.value)} spellCheck lang="pt-BR" style={{ flex: 1, minWidth: 160 }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); salvar(); } if (e.key === 'Escape') { e.stopPropagation(); setEditando(false); setV(x.para); } }} />
          <button className="btn btn-ok btn-p" disabled={salvando || !v.trim()} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          <button className="btn btn-p" disabled={salvando} onClick={() => { setEditando(false); setV(x.para); }}>Cancelar</button>
        </span>
      ) : (
        <>
          <span className="para">{x.para}</span>
          {x.motivo && <span className="suave mini">({x.motivo}{x.tipo === 'fato' ? ' · informação' : ''})</span>}
          {/* defeito que a IA viu só na foto e escreveu no texto: é o que o revisor precisa conferir (trava a liberação) */}
          {x.motivo === 'defeito na foto' && <span className="selo selo-laranja">conferir na foto</span>}
          {/* a NOVA trocou o que o texto dizia porque a foto desmente (ex.: "sem pintura" e a porta é branca) */}
          {x.motivo === 'corrigido pela foto' && <span className="selo selo-laranja">trocado pela foto</span>}
          {x.motivo === 'cor do locador' && <span className="selo selo-azul">cor do locador</span>}
          {aoAjustar && <button className="btn btn-fantasma btn-p" onClick={() => setEditando(true)} title="Corrigir só esta troca da IA">Ajustar</button>}
        </>
      )}
    </div>
  );
}

/** Corrige uma troca da IA: troca `x.para` por `novo` dentro do texto-base e grava como correção manual do revisor.
 *  Antes, a correção da IA é aceita (ajustar = conferir), e o banco confere que o texto não mudou. */
async function ajustarTrocaIa(rc: RevisaoCompleta, c: Correcao, base: string, x: AlteracaoIa, novo: string) {
  if (!novo.trim()) throw new Error('Escreva como deve ficar.');
  const pos = base.indexOf(x.para);
  if (pos < 0) throw new Error('Não achei esse trecho no texto atual. Use "Corrigir texto" para ajustar à mão.');
  const textoNovo = base.slice(0, pos) + novo.trim() + base.slice(pos + x.para.length);
  if (c.situacao !== 'aceita') await dados.decidirCorrecao(c.id, 'aceita');
  await dados.substituirTextos(rc.resumo.id, [{ item_id: c.item_id, ambiente: c.ambiente ?? '', item: c.item ?? '', texto_antes: base, texto_novo: textoNovo }]);
}

function Diferencas({ c, aoAjustar }: { c: Correcao; aoAjustar?: (x: AlteracaoIa, novo: string) => Promise<void> }) {
  return (
    <div className="pilha-p" style={{ marginTop: 8 }}>
      {c.alteracoes?.length ? c.alteracoes.map((x, k) => (
        <TrocaIa key={`${k}-${x.para}`} x={x} aoAjustar={aoAjustar ? (n) => aoAjustar(x, n) : undefined} />
      )) : null}
      <div className="rotulo-sec" style={{ margin: '4px 0 0' }}>Texto antes da IA</div>
      <div className="texto-antigo">{c.texto_original}</div>
    </div>
  );
}

/** Rótulo curto do tipo de achado (a lista é para bater o olho; o rótulo longo fica no "title"). */
const ACHADO_CURTO: Record<string, string> = {
  foto_sem_texto: 'Foto mostra', texto_sem_foto: 'Sem foto', divergencia: 'Não bate', faltou_descrever: 'Falta descrever',
  estado: 'Estado', quantidade: 'Quantidade', padrao: 'Padrão Renova', mudanca_nao_descrita: 'Mudou desde a entrada',
  reparo_ausente: 'Sem reparo', item_faltando: 'Item faltando', ambiente_vazio: 'Ambiente vazio', nao_verificado: 'Não verificado',
  sem_texto: 'Sem texto', sem_foto: 'Sem foto', fotos_em_x: 'Fotos em X', medidor: 'Medidor', chaves: 'Chaves',
  contradicao: 'Contradição', outro: 'Outro',
};
const normAch = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Texto do achado sem o "Foto 2:" do começo e sem o "— o texto não cita." do fim (a etiqueta já diz isso). */
function textoAchado(a: AchadoIa) {
  const d = (a.descricao || '').replace(/^\s*foto\s*\d+\s*[:.\-–—]\s*/i, '').replace(/\s*[—–-]\s*o texto n[ãa]o (cita|menciona)[^.]*\.?\s*$/i, '').trim();
  const ev = (a.evidencia || '').trim();
  // evidência só aparece quando acrescenta algo (a IA costuma repetir a descrição)
  const extra = ev && !normAch(d).includes(normAch(ev)) && !normAch(ev).includes(normAch(d)) ? ev : '';
  const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  return { d: cap(d || a.descricao), extra: extra ? `“${extra.replace(/^["“”']+|["“”']+$/g, '')}”` : '' };
}

/**
 * Pontos da IA (e das regras) de um item, em lista compacta: uma linha por ponto, com a foto pequena, uma etiqueta curta
 * (foto · tipo · gravidade) e o texto limpo; ✓ resolve, ✕ abre o "Não é problema" (com motivo). Os já conferidos ficam
 * recolhidos. "Resolver todos" fecha os abertos do item de uma vez (dá para reabrir).
 */
function ListaAchados({ achados, fotos, urls, rotulo, abrir, itemNome, trecho }: { achados: AchadoIa[]; fotos?: FotoLaudo[]; urls?: Urls; rotulo?: string; abrir?: (f: FotoVer[], i: number) => void; itemNome?: string; trecho?: string }) {
  const aviso = useAviso();
  const recarregar = useRecarregarRevisao();
  const [verFechados, setVerFechados] = useState(false);
  const [todos, setTodos] = useState(false);
  if (!achados.length) return null;
  const ordem = { alta: 0, media: 1, baixa: 2 } as Record<string, number>;
  const abertos = achados.filter((x) => x.situacao === 'aberto').sort((x, y) => (ordem[x.gravidade] ?? 3) - (ordem[y.gravidade] ?? 3));
  const fechados = achados.filter((x) => x.situacao !== 'aberto');
  async function resolverTodos() {
    setTodos(true);
    try {
      for (const x of abertos) await dados.decidirAchado(x.id, 'resolvido');
      aviso(`${abertos.length} pontos marcados como resolvidos.`);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      recarregar();
    } finally {
      setTodos(false);
    }
  }
  const props = { fotos, urls, rotulo, abrir, itemNome, trecho };
  return (
    <div className="achados">
      {abertos.length > 0 && (
        <div className="achados-cab">
          <span className="forte pequeno"><Icone nome="ia" tam={14} /> {abertos.length === 1 ? '1 ponto para conferir' : `${abertos.length} pontos para conferir`}</span>
          {abertos.length > 1 && (
            <button className="btn btn-fantasma btn-p" disabled={todos} onClick={resolverTodos} title="Marca todos os pontos abertos deste item como resolvidos (dá para reabrir)">
              <Icone nome="ok" tam={14} />{todos ? 'Resolvendo…' : 'Resolver todos'}
            </button>
          )}
        </div>
      )}
      {abertos.map((x) => <LinhaAchado key={x.id} a={x} {...props} />)}
      {fechados.length > 0 && (
        <button type="button" className="achados-fechados" onClick={() => setVerFechados(!verFechados)} aria-expanded={verFechados}>
          <Icone nome={verFechados ? 'baixo' : 'avancar'} tam={13} />
          {fechados.length === 1 ? '1 ponto já conferido' : `${fechados.length} pontos já conferidos`}
        </button>
      )}
      {verFechados && fechados.map((x) => <LinhaAchado key={x.id} a={x} {...props} />)}
    </div>
  );
}

function LinhaAchado({ a, fotos, urls, rotulo, abrir, itemNome, trecho }: { a: AchadoIa; fotos?: FotoLaudo[]; urls?: Urls; rotulo?: string; abrir?: (f: FotoVer[], i: number) => void; itemNome?: string; trecho?: string }) {
  const aviso = useAviso();
  const [ignorar, setIgnorar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const recarregar = useRecarregarRevisao();
  const foto = a.foto_indice != null && fotos ? fotos[a.foto_indice] : undefined;
  const mini = foto && urls ? urlMini(urls, foto) : undefined;
  const falhou = useContext(FalhaFotoCtx);
  async function decidir(s: 'resolvido' | 'aberto') {
    setOcupado(true);
    try {
      await dados.decidirAchado(a.id, s);
      aviso(s === 'resolvido' ? 'Marcado como resolvido.' : 'Ponto reaberto.');
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  const fechado = a.situacao !== 'aberto';
  const { d, extra } = textoAchado(a);
  return (
    <div className={`achado-l g-${a.gravidade}${fechado ? ' fechado' : ''}`}>
      {mini && fotos && urls && abrir ? (
        <button className="achado-l-foto" onClick={() => abrir(fotos.map((f, k) => paraVer(urls, f, `${rotulo} · foto ${k + 1}`)), a.foto_indice!)} aria-label={`Ver a foto ${a.foto_indice! + 1}`}>
          <img src={mini} alt="" onError={(e) => { const u = urlFoto(urls, foto!); if (u && e.currentTarget.src !== u) e.currentTarget.src = u; else falhou(); }} />
        </button>
      ) : <span className="achado-l-foto vazio" aria-hidden="true"><Icone nome={a.origem === 'regra' ? 'alerta' : 'ia'} tam={16} /></span>}
      <div className="achado-l-corpo">
        <div className="achado-l-tag" title={`${ROTULO_ACHADO[a.tipo] ?? a.tipo} · gravidade ${ROTULO_GRAVIDADE[a.gravidade] ?? a.gravidade}${a.origem === 'regra' ? ' · regra' : ' · IA'}`}>
          {a.foto_indice != null && <b>Foto {a.foto_indice + 1}</b>}
          <span>{ACHADO_CURTO[a.tipo] ?? ROTULO_ACHADO[a.tipo] ?? a.tipo.replace(/_/g, ' ')}</span>
          <span className="g">{ROTULO_GRAVIDADE[a.gravidade] ?? a.gravidade}</span>
          {a.situacao === 'resolvido' && <span className="selo selo-verde">Resolvido</span>}
          {a.situacao === 'ignorado' && <span className="selo">Não é problema</span>}
        </div>
        <div className="achado-l-texto">{d}</div>
        {extra && <div className="suave mini">{extra}</div>}
        {a.situacao === 'ignorado' && <div className="mini"><b>Motivo:</b> {a.justificativa || <span style={{ color: 'var(--pendente)' }}>falta justificar</span>}</div>}
      </div>
      <div className="achado-l-acoes">
        {fechado ? (
          <button className="btn btn-fantasma btn-p" disabled={ocupado} onClick={() => decidir('aberto')}>Reabrir</button>
        ) : (
          <>
            <button className="achado-bt ok" disabled={ocupado} onClick={() => decidir('resolvido')} title="Resolvido" aria-label="Resolvido"><Icone nome="ok" tam={16} /></button>
            <button className="achado-bt nao" disabled={ocupado} onClick={() => setIgnorar(true)} title="Não é problema" aria-label="Não é problema"><Icone nome="fechar" tam={16} /></button>
          </>
        )}
      </div>
      {ignorar && <ModalIgnorar a={a} itemNome={itemNome} trecho={trecho} aoFechar={() => setIgnorar(false)} aoSalvar={() => { setIgnorar(false); recarregar(); }} />}
    </div>
  );
}

// O Achado fica dentro do item e do cartão da IA; para não passar recarregar por todo lado,
// usa um evento simples que a página escuta.
const EVENTO_RECARREGAR = 'rv-recarregar-revisao';
function useRecarregarRevisao() {
  return () => window.dispatchEvent(new Event(EVENTO_RECARREGAR));
}
function useOuvirRecarga(f: () => void) {
  useEffect(() => {
    window.addEventListener(EVENTO_RECARREGAR, f);
    return () => window.removeEventListener(EVENTO_RECARREGAR, f);
  }, [f]);
}

function AvisoRefazer({ r, recarregar }: { r: Refazer; recarregar: () => void }) {
  const conta = useConta();
  const aviso = useAviso();
  return (
    <div className="aviso refazer-aviso" style={{ margin: '10px 0 0' }}>
      <Icone nome="refazer" />
      <span className="cresce"><b>Pedido para refazer</b> ({dataBr(r.em)}): {r.motivo}</span>
      {conta.gestor && (
        <button className="btn btn-p" onClick={async () => {
          try {
            await dados.cancelarRefazer(r.id);
            aviso('Pedido cancelado.');
            recarregar();
          } catch (e) {
            aviso(mensagemErro(e), true);
          }
        }}>Cancelar pedido</button>
      )}
    </div>
  );
}

// ---------- modais ----------

function ModalCorrigir({ rc, a, i, aoFechar, aoSalvar }: { rc: RevisaoCompleta; a: AmbienteLaudo; i: ItemLaudo; aoFechar: () => void; aoSalvar: () => void }) {
  const conta = useConta();
  const aviso = useAviso();
  const [texto, setTexto] = useState(i.texto);
  const [salvando, setSalvando] = useState(false);
  const [descrevendo, setDescrevendo] = useState(false);
  const [avisosIa, setAvisosIa] = useState<string[]>([]);
  const [descrito, setDescrito] = useState(false);
  // "Descrever com IA" (Tiago, 27/11/2026): a NOVA escreve o item do zero pelas fotos; o texto vem para a caixa e só
  // vale depois de "Salvar correção".
  async function descrever() {
    setDescrevendo(true);
    try {
      const r = await dados.iaDescreverItem(rc.resumo.id, i.id);
      setTexto(r.texto);
      setDescrito(true);
      setAvisosIa([...(r.cor_locador ? [`Usou a cor do locador: ${r.cor_locador}.`] : []), ...r.avisos]);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setDescrevendo(false);
    }
  }
  // Laudo assinado e revisão fechada: o texto assinado não muda por baixo (o banco também recusa).
  // A equipe Renova corrige mesmo assim (Tiago, 23/11/2026; o banco registra em rv_master_acoes).
  const assinado = rc.assinaturas.length > 0 && rc.revisao.situacao !== 'em_revisao';
  const travado = assinado && !conta.gestor;
  // Regra (Tiago, 28/11/2026): só o ADM master, e só com a descrição salva vazia ou muito fora do padrão.
  // O servidor confere as duas coisas de novo (painel-ia, descrever_item).
  // 28/11/2026 (16h49): o Tiago pediu o botão de volta em todo item — segue só para o ADM master e uma vez por item.
  const podeDescrever = conta.master && !descrito;
  async function salvar() {
    if (travado) return;
    if (texto.trim() === i.texto.trim()) return aoFechar();
    setSalvando(true);
    try {
      await dados.corrigirTexto({ vistoria_id: rc.resumo.id, item_id: i.id, ambiente: a.nome, item: i.nome, texto_original: i.textoOriginal ?? i.texto, texto_corrigido: texto.trim() });
      aviso('Texto corrigido.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={`Corrigir texto · ${i.nome}`} aoFechar={aoFechar} largura={640} sujo={texto.trim() !== i.texto.trim()}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-marinho" disabled={travado || salvando || !texto.trim()} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar correção'}</button></>}>
      {assinado && conta.gestor && (
        <div className="aviso aviso-info" role="status"><Icone nome="info" /><span><b>Laudo já assinado.</b> Como equipe Renova você pode corrigir; fica registrado, e quem assinou passa a ver que assinou uma versão anterior.</span></div>
      )}
      {travado && (
        <div className="aviso aviso-erro" role="alert"><Icone nome="cadeado" /><span><b>Este laudo já foi assinado.</b> Para corrigir, reabra a revisão{conta.gestor ? '' : ' (peça à Renova)'}; quem assinou passa a ver que assinou uma versão anterior.</span></div>
      )}
      <label className="campo">
        <span>Texto do item no laudo</span>
        <textarea rows={7} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus={!travado} readOnly={travado} />
      </label>
      {!travado && podeDescrever && (
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-p" disabled={descrevendo || salvando} onClick={descrever}>
            <Icone nome="ia" tam={16} />{descrevendo ? 'Descrevendo pelas fotos…' : 'Descrever com IA (pelas fotos)'}
          </button>
          <span className="suave pequeno">Uma vez por item: a IA escreve pelo que vê nas fotos. Confira e ajuste à mão antes de salvar.</span>
        </div>
      )}
      {avisosIa.length > 0 && (
        <div className="aviso aviso-info pequeno" role="status"><Icone nome="ia" /><span>{avisosIa.join(' ')}</span></div>
      )}
      {i.textoOriginal && <div className="pequeno"><span className="suave">Texto que veio do app:</span><div className="texto-antigo" style={{ textDecoration: 'none' }}>{i.textoOriginal}</div></div>}
      <div className="suave pequeno">O texto do app não é apagado: a correção fica por cima e aparece no laudo.</div>
    </Modal>
  );
}

const MOTIVOS_RAPIDOS = ['Foto escura', 'Foto tremida', 'Faltou foto de perto', 'Faltou foto geral', 'Texto incompleto'];
function ModalRefazer({ vistoriaId, ambienteId, itemId, titulo, aoFechar, aoSalvar }: { vistoriaId: string; ambienteId: string; itemId: string | null; titulo: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    try {
      await dados.pedirRefazer({ vistoria_id: vistoriaId, ambiente_id: ambienteId, item_id: itemId, motivo: motivo.trim() });
      aviso('Pedido registrado. O vistoriador vai ver no app.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} sujo={!!motivo.trim()}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-marinho" disabled={salvando || motivo.trim().length < 3} onClick={salvar}>{salvando ? 'Enviando…' : 'Pedir para refazer'}</button></>}>
      <div className="opcoes">
        {MOTIVOS_RAPIDOS.map((m) => <button key={m} type="button" className="opcao" aria-pressed={motivo === m} onClick={() => setMotivo(m)}>{m}</button>)}
      </div>
      <label className="campo">
        <span>O que precisa ser refeito?</span>
        <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: refazer as fotos do box com flash" />
      </label>
      <div className="suave pequeno">Enquanto houver pedido pendente, a vistoria não pode ser liberada.</div>
    </Modal>
  );
}

// "Não é problema": fecha o achado com o motivo e, se for da IA, guarda como lição da NOVA (rv_ia_licoes),
// que a painel-ia manda junto ao revisar itens do mesmo tipo. As lições ficam em Ajustes › Lições da NOVA.
function ModalIgnorar({ a, itemNome, trecho, aoFechar, aoSalvar }: { a: AchadoIa; itemNome?: string; trecho?: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [just, setJust] = useState('');
  const [ensinar, setEnsinar] = useState(a.origem !== 'regra');
  const [salvando, setSalvando] = useState(false);
  const daIa = a.origem !== 'regra';
  async function salvar() {
    setSalvando(true);
    try {
      await dados.decidirAchado(a.id, 'ignorado', just.trim());
      if (daIa && ensinar) {
        try {
          await ensinarNova(a, just, itemNome ?? null, trecho ?? null);
          aviso('Marcado como não é problema. A NOVA aprendeu com este caso.');
        } catch (e) {
          aviso(`Marcado como não é problema, mas a lição não foi guardada: ${mensagemErro(e)}`, true);
        }
      } else {
        aviso('Marcado como não é problema.');
      }
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Não é problema" aoFechar={aoFechar} sujo={!!just.trim()}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-marinho" disabled={salvando || just.trim().length < 5} onClick={salvar}>{salvando ? 'Salvando…' : 'Confirmar'}</button></>}>
      <div className="pequeno">{a.descricao}</div>
      <div className="opcoes">
        {MOTIVOS_NAO_PROBLEMA.map((m) => <button key={m} type="button" className="opcao" aria-pressed={just === m} onClick={() => setJust(m)}>{m}</button>)}
      </div>
      <label className="campo">
        <span>Por que não é problema?</span>
        <textarea rows={3} value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: a mancha é reflexo da luz, conferido nas outras fotos" autoFocus />
        <span className="ajuda">Obrigatório. Fica registrado com o seu e-mail. Quanto mais claro o motivo, melhor a NOVA aprende.</span>
      </label>
      {daIa ? (
        <label className="linha pequeno" style={{ gap: 8 }}>
          <input type="checkbox" checked={ensinar} onChange={(e) => setEnsinar(e.target.checked)} />
          <span>Ensinar a NOVA: não apontar isso de novo em {itemNome ? `“${itemNome}” e itens do mesmo tipo` : 'laudos parecidos'}</span>
        </label>
      ) : (
        <div className="suave pequeno">Este achado é de regra fixa do sistema (não da IA): vale só para esta vistoria.</div>
      )}
    </Modal>
  );
}

function ModalLiberar({ rc, pendDados, aoFechar, aoLiberar }: { rc: RevisaoCompleta; pendDados: PendenciaDado[]; aoFechar: () => void; aoLiberar: () => void }) {
  const aviso = useAviso();
  // Bloqueios conferidos no banco na hora de abrir (a mesma regra que rv_liberar usa).
  const b = useCarregar(() => dados.bloqueiosLiberacao(rc.resumo.id), [rc.resumo.id]);
  const lista = b.dados ? checklistLiberacao(rc, b.dados) : [];
  const pode = !!b.dados && podeLiberar(b.dados);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  // Nota do vistoriador obrigatória ao liberar (Tiago, 28/11/2026: "usar de fato o ciclo de qualidade"). Sugestão pelo
  // que a revisão precisou: refazer, correção de fato, correção de escrita. Por enquanto NÃO mexe no pagamento.
  const sugerida = notaSugerida(rc);
  const [nota, setNota] = useState<number>(sugerida.nota);
  const [coment, setComent] = useState('');
  // Avaliação do vistoriador pela equipe: opcional (Tiago, 01/12/2026). Só é gravada se a pessoa marcar.
  const [avaliar, setAvaliar] = useState(false);
  async function liberar() {
    // Tiago, 01/12/2026: a equipe libera a qualquer momento; nada trava (nota e motivo viram recomendação).
    setSalvando(true);
    setErro('');
    try {
      if (avaliar) { try { await avaliarVistoriador(rc.resumo.id, nota, coment || sugerida.motivo); } catch { /* a nota não segura a liberação */ } }
      await dados.liberar(rc.resumo.id);
      aviso('Vistoria liberada. Laudo e links já podem ser usados.');
      aoLiberar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Liberar vistoria" aoFechar={aoFechar} largura={600}
      rodape={<><button className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-ok" disabled={salvando} onClick={liberar}><Icone nome="ok" />{salvando ? 'Liberando…' : 'Liberar vistoria'}</button></>}>
      <p style={{ margin: 0 }}>Depois de liberada, a vistoria aparece para a imobiliária, o laudo pode ser impresso e os links (fotos, contestação e assinatura) podem ser gerados.</p>
      {b.erro ? <Erro erro={b.erro} tentar={b.recarregar} /> : !b.dados ? <Carregando texto="Conferindo o que falta…" /> : null}
      <ul className="checklist">
        {lista.map((c) => (
          <li key={c.chave} className={c.ok ? 'ok' : c.bloqueia ? 'bloqueia' : 'info'}>
            <span className="marca-check"><Icone nome={c.ok ? 'ok' : c.bloqueia ? 'fechar' : 'info'} tam={16} /></span>
            <div>
              <div className="forte">{c.titulo}</div>
              <div className="suave pequeno">{c.detalhe}</div>
            </div>
          </li>
        ))}
        {b.dados && (
          <li className={pendDados.length ? 'info' : 'ok'}>
            <span className="marca-check"><Icone nome={pendDados.length ? 'info' : 'ok'} tam={16} /></span>
            <div>
              <div className="forte">Dados da vistoria conferidos</div>
              {pendDados.length
                ? <div className="suave pequeno">{pendDados.length} {pendDados.length === 1 ? 'pendência de dados' : 'pendências de dados'} (não {pendDados.length === 1 ? 'impede' : 'impedem'} liberar):<ListaPendenciasDados ps={pendDados} /></div>
                : <div className="suave pequeno">Nenhuma pendência de dados</div>}
            </div>
          </li>
        )}
      </ul>
      {b.dados && pode && b.dados.master && lista.some((c) => c.bloqueia && !c.ok) && (
        <div className="aviso aviso-info"><Icone nome="info" /><span><b>Liberação com pendências.</b> Os pontos em vermelho não impedem: a vistoria é liberada assim mesmo e fica registrado quais pendências havia.</span></div>
      )}
      {b.dados && pode && b.dados.bloqueios.some((x) => x.codigo === 'nao_concluida') && (
        <div className="aviso aviso-erro"><Icone nome="alerta" /><span><b>A vistoria não foi concluída no app.</b> Você pode liberar assim mesmo: o laudo sai com o que já chegou ao servidor, e o que ainda estiver só no celular do vistoriador fica de fora. Fica registrado.</span></div>
      )}
      {b.dados && !pode && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{b.dados.master ? 'Vistoria que ainda não foi concluída e enviada pelo app não pode ser liberada.' : 'Resolva os pontos em vermelho para liberar.'}</span></div>}
      {b.dados && (
        <div className="nota-liberar">
          <label className="linha" style={{ gap: 8, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={avaliar} onChange={(e) => setAvaliar(e.target.checked)} />
            <span className="forte">Avaliar o vistoriador nesta vistoria <span className="suave pequeno">(opcional)</span></span>
          </label>
          {avaliar && (<>
          <div className="linha" style={{ gap: 6, margin: '6px 0' }} role="radiogroup" aria-label="Nota de 1 a 5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className={`nota-bt${nota === n ? ' ativa' : ''}`} aria-pressed={nota === n} onClick={() => setNota(n)}>{n}</button>
            ))}
            <span className="suave pequeno" style={{ marginLeft: 6 }}>Sugerida: {sugerida.nota} · {sugerida.motivo}</span>
          </div>
          <input className="campo" style={{ width: '100%' }} value={coment} onChange={(e) => setComent(e.target.value)} maxLength={300}
            placeholder={nota <= 3 ? 'Motivo da nota (recomendado)' : 'Comentário (opcional)'} />
          <div className="suave pequeno" style={{ marginTop: 4 }}>5 sem correção · 4 só escrita · 3 correção de fato ou foto · 2 pedido para refazer · 1 refazer grave. Ainda não entra no pagamento.</div>
          </>)}
        </div>
      )}
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
    </Modal>
  );
}

/** Nota sugerida pelo que a revisão precisou fazer (5 = nada; 1 = refazer de vários itens). */
function notaSugerida(rc: RevisaoCompleta): { nota: number; motivo: string } {
  const refazer = rc.refazer.length;
  const fato = rc.correcoes.filter((c) => c.tipo === 'fato' && ['aplicada', 'aceita'].includes(String(c.situacao))).length;
  const escrita = rc.correcoes.filter((c) => c.tipo !== 'fato' && ['aplicada', 'aceita'].includes(String(c.situacao))).length;
  if (refazer >= 3) return { nota: 1, motivo: `${refazer} pedidos para refazer` };
  if (refazer > 0) return { nota: 2, motivo: `${refazer} pedido(s) para refazer` };
  if (fato > 0) return { nota: 3, motivo: `${fato} correção(ões) de fato` };
  if (escrita > 0) return { nota: 4, motivo: `${escrita} correção(ões) de escrita` };
  return { nota: 5, motivo: 'sem correções' };
}
