// Lista da tela Vistorias em tabela (padrão). Uma vistoria por linha, separada por dia, em seis colunas fixas:
// Vistoria (código + tipo) · Imóvel · Imobiliária e vistoriador · Quando (agendada e realizada) · Andamento · Ação.
// Andamento = trilha de 4 passos (Agendada → Em campo → Revisão → Liberada) com o rótulo da situação e o que falta.
// Uma ação principal por linha (a que a situação pede); o resto fica no menu "⋯". No celular cada linha vira um cartão.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConta } from '../../conta';
import { Icone } from '../../ui/Icone';
import { MenuMais, type ItemMenu } from '../../ui/MenuMais';
import { ModalApagarVistoria, useSouDono } from '../../ui/ApagarVistoria';
import { ModalCancelar } from '../../ui/CancelarVistoria';
import { copiar, Modal, useAviso } from '../../ui/comum';
import { sb } from '../../dados/supabase';
import { abrirLaudoContestacao, baixar, pdfDoLaudo } from '../../externo/laudoWebApi';
import { dados } from '../../dados';
import { baixarZipFotos } from '../../ui/ZipFotos';
import { rotuloEtapa, type EtapaV, type LinhaV, type PainelV } from '../../dados/painelVistorias';
import { chaveTipo, corDoTipo, corTipo, diaLongo, hojeIso, HORARIOS, mensagemErro, rotuloTipo, somarDias, urlDoLink } from '../../util';
import { SegVisao, destinoLinha, haQuanto, imobPodeEditar, textoFotos, type VisaoLista } from './Lista';
import { iniciais, nomeImob, nomeLugar } from './rotulos';
import { SeletorVistoriador, podeAtribuir } from './SeletorVistoriador';
import { QuemLiberou, TempoLiberacao } from './QuemLiberou';
import { baixarXlsx } from '../../dados/xlsx';
import { DEMO } from '../../config';

/** Locador e locatário do agendamento (só nomes; no máximo 2 por lado, ou empresa + 1 nome). Vem de rv_agendas_partes_resumo. */
export type PartesV = Record<string, { locador: string[]; locatario: string[] }>;
const textoPartes = (x: { locador: string[]; locatario: string[] } | undefined) =>
  x ? [x.locador.join(' / '), x.locatario.join(' / ')].filter(Boolean).join(' - ') : '';

const PASSOS = ['Agendada', 'Em campo', 'Revisão', 'Liberada'];
const PASSO: Record<EtapaV, number> = { agendada: 0, frustrada: 1, campo: 1, recebida: 2, revisao: 2, ajustes: 2, liberada: 3, contestacao: 3 };

const hora = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
const diaCurto = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')} ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
};
const diaDe = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Tom da situação: ok (liberada), atencao (ajustes, atraso), problema (contestação, sem registro), andamento (o resto). */
function tom(l: LinhaV): 'ok' | 'atencao' | 'problema' | 'andamento' | 'neutro' | 'frustrada' {
  if (l.etapa === 'frustrada') return 'frustrada';
  if (l.sem_registro || l.etapa === 'contestacao') return 'problema';
  if (l.etapa === 'ajustes' || l.atrasada) return 'atencao';
  if (l.etapa === 'liberada') return 'ok';
  if (l.etapa === 'agendada') return 'neutro';
  return 'andamento';
}

/** Linha de apoio do Andamento: o que falta ou o que chama atenção. */
function notaAndamento(l: LinhaV, imob: boolean): { t: string; alerta?: boolean } | null {
  const f = textoFotos(l);
  if (l.sem_registro) return { t: 'O dia passou e o app não registrou', alerta: true };
  if (l.etapa === 'frustrada') return { t: 'Laudo da frustrada com foto e mapa' };
  if (imob) return l.etapa === 'liberada' ? { t: 'Laudo pronto' } : imobPodeEditar(l) ? { t: 'Aguardando vistoriador · dá para editar' } : null;
  if (l.alerta === 'prontas') return { t: 'Pronta para liberar' };
  switch (l.etapa) {
    case 'agendada': return l.vistoriador ? null : { t: 'Sem vistoriador', alerta: true };
    case 'campo': return f.pend ? { t: f.t, alerta: true } : l.mexida_em ? { t: `Mexida no app ${haQuanto(l.mexida_em)}`, alerta: l.atrasada } : null;
    case 'recebida': return l.desde ? { t: `Chegou ${haQuanto(l.desde)}`, alerta: l.atrasada } : null;
    case 'revisao': return l.achados_abertos ? { t: `${l.achados_abertos} ${l.achados_abertos === 1 ? 'achado' : 'achados'} da IA em aberto` } : l.ia_em ? { t: 'IA sem achados' } : null;
    case 'ajustes': return { t: `${l.refazer_pendentes} ${l.refazer_pendentes === 1 ? 'ajuste pedido' : 'ajustes pedidos'}`, alerta: true };
    case 'liberada': return { t: l.revisor_email === 'IA' ? 'Liberada pela IA' : 'Liberada pela equipe' };
    case 'contestacao': return { t: `${l.contestacoes_abertas} ${l.contestacoes_abertas === 1 ? 'contestação aberta' : 'contestações abertas'}`, alerta: true };
  }
}

function Andamento({ l, imob }: { l: LinhaV; imob: boolean }) {
  const p = PASSO[l.etapa];
  const t = tom(l);
  const nota = notaAndamento(l, imob);
  const rotulo = l.sem_registro ? 'Sem registro' : rotuloEtapa(l.etapa, imob);
  // Equipe: data, hora e quem liberou embaixo de "Liberada" (Tiago, 03/12/2026)
  const liberadaEquipe = !imob && !!l.liberada_em && (l.etapa === 'liberada' || l.etapa === 'contestacao');
  return (
    <div className={`vtt-and t-${t}`}>
      <div className="vtt-trilha" role="img" aria-label={`Passo ${p + 1} de 4: ${rotulo}`}>
        {PASSOS.map((n, i) => <span key={n} title={n} className={i < p ? 'feito' : i === p ? 'atual' : ''} />)}
      </div>
      <div className="vtt-and-rot">{rotulo}</div>
      {nota && !(liberadaEquipe && l.etapa === 'liberada') && <div className={`vtt-and-nota${nota.alerta ? ' alerta' : ''}`}>{nota.t}</div>}
      {liberadaEquipe && <div className="vtt-and-nota"><QuemLiberou l={l} className="vtt-lib" rotulo={l.etapa === 'liberada' ? '' : 'Liberada'} icone={false} /></div>}
      {liberadaEquipe && <div className="vtt-and-nota"><TempoLiberacao l={l} /></div>}
    </div>
  );
}

/** Acesso rápido da linha (Tiago, 28/11/2026): baixar o laudo, o ZIP das fotos e copiar os links de fotos e de
 *  contestação sem abrir a vistoria. PDF e ZIP abrem a vistoria já baixando; os links são lidos na hora e copiados. */
interface FixinV { id?: string; numero?: string | number; status?: string; status_txt?: string; total?: number | null; pdf_url?: string | null; pdf2_url?: string | null; prazo_dias?: number | null; erro?: string; pedido_em?: string; itens?: { ambiente?: string; servico: string; descricao?: string | null; valor: number }[]; expira_em?: string | null; expirado?: boolean; aprovado_em?: string | null; aprovado_por?: string; rodada?: number }
const brl = (n: number | null | undefined) => (n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Orçamento da FixIn ligado à vistoria: pede (uma vez) e mostra o que voltou, sem sair da lista. */
function ModalOrcamentoFixin({ v, endereco, aoFechar }: { v: string; endereco: string; aoFechar: () => void }) {
  const aviso = useAviso();
  const [d, setD] = useState<{ fixin: FixinV | null; reparos: number; itens: number } | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [baixou, setBaixou] = useState(false);
  async function chamar(acao: 'fixin_vistoria' | 'fixin_vistoria_pedir' | 'fixin_vistoria_aprovar', novo = false) {
    setOcupado(true); setErro('');
    if (DEMO) {   // modo demonstração: orçamento fictício, sem ir ao servidor
      const itens = [['1.1 - Paredes', '1 - Cozinha', 'Pintura usada, fazer pintura na mesma cor.', 980], ['1.2 - Pia', '1 - Cozinha', 'Filtro com vazamento, fazer reparo.', 260], ['3.2 - Gabinete', '3 - Banheiro', 'Lateral com inchamento leve, fazer reparo geral.', 748], ['4.1 - Paredes', '4 - Dormitório 1', 'Pintura usada, fazer pintura.', 1429], ['5.1 - Paredes', '5 - Dormitório 2', 'Pintura usada na cor branca, fazer pintura na mesma cor.', 1429]]
        .map(([servico, ambiente, descricao, valor]) => ({ servico: String(servico), ambiente: String(ambiente), descricao: String(descricao), valor: Number(valor) }));
      const base: FixinV = { id: 'demo', numero: 'RV-ORC-0002', status: 'enviado', status_txt: 'Orçamento pronto', total: 4846, pdf_url: '#', pdf2_url: '#', pedido_em: new Date().toISOString(), itens };
      setD({ fixin: acao === 'fixin_vistoria_aprovar' ? { ...base, numero: 'ORC-0190', status: 'aprovado', aprovado_em: new Date().toISOString(), aprovado_por: 'equipe Renova' } : base, reparos: 5, itens: 5 });
      setOcupado(false); return;
    }
    try {
      const r = await sb().functions.invoke('devolucao', { body: { acao, vistoria_id: v, novo } });
      let j = r.data as { ok?: boolean; motivo?: string; fixin?: FixinV | null; reparos?: number; itens?: number } | null;
      // recusa do servidor (ex.: "ainda tem item sem valor"): o motivo vem no corpo da resposta de erro
      if (r.error && !j) { try { j = await (r.error as { context?: Response }).context?.json() ?? null; } catch { /* sem corpo */ } }
      if (r.error || !j?.ok) throw new Error(j?.motivo ?? r.error?.message ?? 'A FixIn não respondeu.');
      if (acao === 'fixin_vistoria_aprovar') aviso(`Orçamento nº ${j.fixin?.numero ?? '—'} aprovado. O pagamento segue direto com a FixIn.`);
      if (acao === 'fixin_vistoria_pedir' && novo) setBaixou(false);
      setD((x) => ({ fixin: j.fixin ?? null, reparos: j.reparos ?? x?.reparos ?? j.itens ?? 0, itens: j.itens ?? 0 }));
      if (acao === 'fixin_vistoria_pedir') aviso(j.fixin?.erro ? `FixIn: ${j.fixin.erro}` : `Pedido enviado à FixIn (nº ${j.fixin?.numero ?? '—'}).`, !!j.fixin?.erro);
    } catch (e) { setErro(mensagemErro(e)); } finally { setOcupado(false); }
  }
  useEffect(() => { void chamar('fixin_vistoria'); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [v]);
  const f = d?.fixin;
  const pronto = f?.total != null;
  // Validade (Tiago, 01/12/2026): o pré-orçamento fica 15 dias na FixIn. Sem aprovação, no 14º dia já dá para pedir
  // outro; no 15º ele é excluído lá e some daqui. Aprovado não vence.
  const aprovado = ['aprovado', 'em_execucao', 'finalizado'].includes(f?.status ?? '');
  const fim = f?.expira_em ? new Date(f.expira_em) : f?.pedido_em ? new Date(new Date(f.pedido_em).getTime() + 15 * 864e5) : null;
  const faltam = fim ? Math.ceil((fim.getTime() - Date.now()) / 864e5) : null;
  const vencido = !aprovado && (f?.expirado === true || (faltam != null && faltam <= 0));
  const podeNovo = !aprovado && (vencido || (faltam != null && faltam <= 1));
  function baixarOsDois() {
    for (const u of [f?.pdf_url, f?.pdf2_url]) if (u) window.open(u, '_blank', 'noopener');
    setBaixou(true);
  }
  function aprovar() {
    if (!f || !window.confirm(`Aprovar o Orçamento 1 (o mais barato), de ${brl(f.total)}?\n\nEle vira orçamento definitivo na FixIn. O pagamento e a execução seguem direto com a FixIn.`)) return;
    void chamar('fixin_vistoria_aprovar');
  }
  return (
    <Modal titulo="Orçamento · FixIn" aoFechar={aoFechar} largura={600}>
      <div className="pilha-p">
        <div className="suave pequeno">{endereco}</div>
        {!d && !erro && <div className="suave">Consultando a FixIn…</div>}
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
        {d && !f?.id && (
          <>
            <div>{d.reparos ? <>Esta vistoria tem <b>{d.reparos}</b> {d.reparos === 1 ? 'reparo apontado' : 'reparos apontados'}. O pedido leva o endereço, os reparos e o link do laudo (sem nome nem CPF).</> : 'Esta vistoria não tem reparos apontados para orçar.'}</div>
            {f?.erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>Não foi para a FixIn: {f.erro}</span></div>}
            {!!d.reparos && <div className="aviso"><Icone nome="info" /><span>O orçamento fica disponível por <b>15 dias</b> a partir do pedido. Depois desse prazo ele é excluído da FixIn e é preciso pedir de novo.</span></div>}
            <button className="btn btn-primario" disabled={ocupado || !d.reparos} onClick={() => chamar('fixin_vistoria_pedir')}><Icone nome="ferramenta" tam={16} />{ocupado ? 'Enviando…' : 'Pedir orçamento à FixIn'}</button>
          </>
        )}
        {d && f?.id && (
          <>
            <div className="fx-topo">
              <div><span className="fx-rot">Pedido na FixIn</span><b>{String(f.numero ?? '—')}</b></div>
              <span className={`selo ${aprovado ? 'selo-verde' : vencido ? 'selo-vermelho' : pronto ? 'selo-verde' : 'selo-aviso'}`}>{aprovado ? 'Aprovado' : vencido ? 'Expirado' : f.status_txt ?? (pronto ? 'Orçamento pronto' : 'Recebido pela FixIn')}</span>
            </div>
            {!pronto && !vencido && <div className="aviso"><Icone nome="relogio" /><span>A FixIn está montando os dois orçamentos. Eles aparecem aqui sozinhos, juntos, quando ficarem prontos.</span></div>}
            {pronto && !vencido && (
              <div className="fx-opcoes">
                <div className={`fx-op fx-op1${aprovado ? ' fx-aprovado' : ''}`}>
                  <div className="fx-op-cab"><span>Orçamento 1</span><em>{aprovado ? 'Aprovado' : 'Mais barato'}</em></div>
                  <div className="fx-valor">{brl(f.total)}</div>
                  <div className="fx-sub">{f.prazo_dias ? `Execução em ${f.prazo_dias} dia(s)` : 'É este que vale na aprovação'}</div>
                  {f.pdf_url && <a className="btn btn-p" href={f.pdf_url} target="_blank" rel="noreferrer" onClick={() => setBaixou(true)}><Icone nome="baixo" tam={14} />Abrir PDF</a>}
                </div>
                <div className="fx-op">
                  <div className="fx-op-cab"><span>Orçamento 2</span><em className="fx-cinza">30% acima</em></div>
                  <div className="fx-valor fx-valor2">{brl(Math.round((f.total ?? 0) * 1.3 * 100) / 100)}</div>
                  <div className="fx-sub">Valor aproximado; o exato está no PDF</div>
                  {f.pdf2_url ? <a className="btn btn-p" href={f.pdf2_url} target="_blank" rel="noreferrer" onClick={() => setBaixou(true)}><Icone nome="baixo" tam={14} />Abrir PDF</a> : <span className="suave pequeno">PDF ainda não enviado</span>}
                </div>
              </div>
            )}
            {pronto && !vencido && (f.itens?.length ?? 0) > 0 && (
              <details className="fx-itens">
                <summary>Ver os {f.itens!.length} itens do Orçamento 1</summary>
                <table>
                  <tbody>
                    {f.itens!.map((i, k) => (
                      <tr key={k}>
                        <td><b>{i.servico}</b>{i.ambiente ? <span> · {i.ambiente}</span> : null}{i.descricao ? <div>{i.descricao}</div> : null}</td>
                        <td>{brl(i.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td>Total</td><td>{brl(f.total)}</td></tr></tfoot>
                </table>
              </details>
            )}
            {aprovado ? (
              <div className="aviso"><Icone nome="ok" /><span><b>Aprovado</b>{f.aprovado_em ? ` em ${new Date(f.aprovado_em).toLocaleDateString('pt-BR')}` : ''}{f.aprovado_por ? ` por ${f.aprovado_por}` : ''}. O pagamento e a execução seguem direto com a FixIn.</span></div>
            ) : vencido ? (
              <div className="aviso aviso-erro"><Icone nome="alerta" /><span>O prazo de <b>15 dias</b> deste orçamento terminou{fim ? ` em ${fim.toLocaleDateString('pt-BR')}` : ''} e ele foi excluído da FixIn. Peça um novo.</span></div>
            ) : (
              <div className="fx-prazo">
                <div className="fx-prazo-txt"><Icone nome="relogio" tam={14} /><span>Disponível por <b>15 dias</b>{fim ? <>, até <b>{fim.toLocaleDateString('pt-BR')}</b> ({faltam === 1 ? 'falta 1 dia' : `faltam ${faltam} dias`})</> : null}. Sem aprovação, é excluído da FixIn.</span></div>
                {faltam != null && <div className="fx-barra"><i style={{ width: `${Math.max(4, Math.min(100, (faltam / 15) * 100))}%` }} className={faltam <= 3 ? 'fx-fim' : ''} /></div>}
              </div>
            )}
            <div className="fx-acoes">
              {!vencido && f.pdf_url && f.pdf2_url && <button className="btn" onClick={baixarOsDois}><Icone nome="baixo" tam={16} />Baixar os 2 PDFs</button>}
              {pronto && !aprovado && !vencido && (
                <button className="btn btn-ok" disabled={ocupado || !baixou} title={baixou ? 'Aprova o Orçamento 1, o mais barato' : 'Abra ou baixe os orçamentos antes de aprovar'} onClick={aprovar}><Icone nome="ok" tam={16} />{ocupado ? 'Aprovando…' : 'Aprovar orçamento'}</button>
              )}
              {podeNovo && <button className="btn" disabled={ocupado} onClick={() => chamar('fixin_vistoria_pedir', true)}><Icone nome="ferramenta" tam={14} />{ocupado ? 'Enviando…' : 'Pedir novo orçamento'}</button>}
              <button className="btn btn-fantasma" disabled={ocupado} onClick={() => chamar('fixin_vistoria')}><Icone nome="refazer" tam={14} />{ocupado ? 'Consultando…' : 'Atualizar'}</button>
            </div>
            {pronto && !aprovado && !vencido && !baixou && <div className="suave pequeno">Abra os orçamentos para liberar o botão de aprovar. A aprovação vale sempre para o Orçamento 1.</div>}
          </>
        )}
      </div>
    </Modal>
  );
}

/** Acesso rápido da linha (Tiago, 28/11/2026): tudo acontece AQUI, sem sair da lista. Cada atalho tem a sua cor e o seu ícone. */
function AcessoRapido({ v, laudoPronto, saida, contesta, codigo, endereco }: { v: string; laudoPronto: boolean; saida: boolean; contesta: boolean; codigo: string | null; endereco: string }) {
  const aviso = useAviso();
  const conta = useConta();
  const { master } = conta;
  const [lendo, setLendo] = useState<string | null>(null);
  const [andamento, setAndamento] = useState<string | null>(null);
  const [orc, setOrc] = useState(false);
  /** Link de fotos: abre numa aba nova (Tiago, 28/11/2026). Quem quiser copiar, copia o endereço do navegador.
   *  A aba é aberta já no clique (senão o navegador bloqueia como pop-up) e recebe o endereço quando ele chega. */
  async function abrirFotos() {
    const aba = window.open('', '_blank');
    if (aba) { try { aba.opener = null; aba.document.title = 'Abrindo as fotos…'; } catch { /* outra origem */ } }
    setLendo('fotos');
    try {
      const r = await sb().from('rv_links').select('token, expira_em').eq('vistoria_id', v).eq('tipo', 'fotos').is('cancelado_em', null).is('link_mae', null)
        .order('criado_em', { ascending: false }).limit(1);
      if (r.error) throw new Error(r.error.message);
      const l = (r.data ?? [])[0] as { token: string; expira_em: string } | undefined;
      if (!l) { aba?.close(); return aviso('Esta vistoria ainda não tem link de fotos. Ele é criado quando o laudo é liberado.', true); }
      const url = urlDoLink(l.token);
      if (aba) aba.location.href = url;
      else window.open(url, '_blank', 'noopener');
      if (new Date(l.expira_em).getTime() <= Date.now()) aviso('O link de fotos já venceu.', true);
    } catch (e) {
      aba?.close();
      aviso(`Não foi possível abrir o link: ${e instanceof Error ? e.message : String(e)}`, true);
    } finally {
      setLendo(null);
    }
  }
  async function copiarLink(tipo: 'fotos' | 'contestacao') {
    setLendo(tipo);
    try {
      const r = await sb().from('rv_links').select('id, token, expira_em, cancelado_em').eq('vistoria_id', v).eq('tipo', tipo).is('cancelado_em', null).is('link_mae', null)
        .order('criado_em', { ascending: false }).limit(1);
      if (r.error) throw new Error(r.error.message);
      const l = (r.data ?? [])[0] as { id: string; token: string; expira_em: string } | undefined;
      const nome = tipo === 'fotos' ? 'link de fotos' : 'link de contestação';
      if (!l) return aviso(`Esta vistoria ainda não tem ${nome}. Ele é criado quando o laudo é liberado.`, true);
      let vencido = new Date(l.expira_em).getTime() <= Date.now();
      // prazo acabou: o Master (ou Administrativo) reabre o MESMO link daqui, com 5, 10 ou 15 dias e o motivo
      if (vencido && tipo === 'contestacao' && master) {
        const dias = window.prompt('O prazo de contestação acabou. Reabrir o mesmo link por quantos dias? (5, 10 ou 15)', '5');
        if (dias && ['5', '10', '15'].includes(dias.trim())) {
          const motivo = window.prompt('Motivo da reabertura (fica registrado):', '');
          if (motivo && motivo.trim().length >= 3) {
            const x = await sb().rpc('rv_link_reabrir', { p_link: l.id, p_dias: Number(dias.trim()), p_motivo: motivo.trim() });
            if (x.error) throw new Error(x.error.message);
            vencido = false;
            aviso(`Contestação reaberta por ${dias.trim()} dias.`);
          }
        }
      }
      const ok = await copiar(urlDoLink(l.token));
      aviso(!ok ? 'Não foi possível copiar.' : vencido ? `Copiado, mas o ${nome} já venceu. Só o Master reabre o prazo.` : `${nome[0].toUpperCase()}${nome.slice(1)} copiado.`, !ok || vencido);
    } catch (e) {
      aviso(`Não foi possível ler o link: ${e instanceof Error ? e.message : String(e)}`, true);
    } finally {
      setLendo(null);
    }
  }
  async function rodar(rotulo: string, f: () => Promise<void>) {
    if (lendo) return;
    setLendo(rotulo);
    try { await f(); } catch (e) { aviso(mensagemErro(e), true); } finally { setLendo(null); }
  }
  const pdfLaudo = (id: string, nome: string) => async () => {
    baixar((await pdfDoLaudo({ vistoriaId: id })).url);
    aviso(`${nome} baixando.`);
  };
  const zip = () => rodar('zip', async () => {
    const rc = await dados.revisao(v, conta.escopo);
    await baixarZipFotos(rc.laudo, codigo, aviso, setAndamento);
  });
  /** Laudo de contestação salvo (PDF): baixa direto. */
  const pdfContestacao = () => rodar('cpdf', async () => {
    const s = await sb().rpc('rv_contestacao_laudo_situacao', { p_vistoria: v });
    const salvo = (s.data as { salvo?: { id: string } | null } | null)?.salvo;
    if (!salvo) { aviso('Ainda não há laudo de contestação salvo. Ele é gerado na vistoria, depois de responder todos os itens.', true); return; }
    baixar((await abrirLaudoContestacao(v, salvo.id)).url);
  });
  /** Vistoria inicial (a de entrada) do mesmo imóvel: baixa o PDF dela. */
  const vistoriaInicial = () => rodar('ini', async () => {
    const r = await sb().from('app_vistorias').select('entrada_id').eq('id', v).maybeSingle();
    const e = (r.data as { entrada_id?: string | null } | null)?.entrada_id;
    if (!e) { aviso('Esta saída não tem a vistoria de entrada vinculada.', true); return; }
    await pdfLaudo(e, 'Laudo da vistoria inicial')();
  });
  const Rap = ({ k, cor, ico, rot, dica, acao }: { k: string; cor: string; ico: Parameters<typeof Icone>[0]['nome']; rot: string; dica: string; acao: () => void }) => (
    <button type="button" className={`vtt-rap vtt-rap-${cor}`} disabled={lendo !== null} aria-busy={lendo === k} onClick={acao} title={dica}>
      <Icone nome={ico} tam={13} />{lendo === k ? (k === 'zip' && andamento ? andamento : 'Aguarde…') : rot}
    </button>
  );
  return (
    <div className="vtt-rapido" aria-label="Acesso rápido">
      {laudoPronto && <Rap k="pdf" cor="vermelho" ico="imprimir" rot="PDF" dica="Baixar o PDF do laudo" acao={() => rodar('pdf', pdfLaudo(v, 'PDF do laudo'))} />}
      <Rap k="zip" cor="azul" ico="foto" rot="ZIP" dica="Baixar todas as fotos em ZIP" acao={zip} />
      <Rap k="fotos" cor="verde" ico="link" rot="Link de fotos" dica="Abrir o link externo das fotos numa aba nova" acao={abrirFotos} />
      {laudoPronto && contesta && <Rap k="contestacao" cor="laranja" ico="copiar" rot="Link de contestação" dica="Copiar o link de contestação" acao={() => copiarLink('contestacao')} />}
      {laudoPronto && contesta && <Rap k="cpdf" cor="roxo" ico="contestacao" rot="Contestação (PDF)" dica="Baixar o laudo de contestação já salvo" acao={pdfContestacao} />}
      {saida && <Rap k="ini" cor="petroleo" ico="vistoria" rot="Vistoria inicial" dica="Baixar o laudo da vistoria de entrada deste imóvel" acao={vistoriaInicial} />}
      {saida && <Rap k="orc" cor="ambar" ico="ferramenta" rot="Orçamento" dica="Pedir e acompanhar o orçamento da FixIn" acao={() => setOrc(true)} />}
      {orc && <ModalOrcamentoFixin v={v} endereco={endereco} aoFechar={() => setOrc(false)} />}
    </div>
  );
}

/** Replicar vistoria: novo agendamento do mesmo imóvel, só com dia, horário, tipo e vistoriador (sem os nomes das assinaturas). */
function ModalReplicar({ agendaId, tipo, endereco, aoFechar }: { agendaId: string; tipo: string | null; endereco: string; aoFechar: () => void }) {
  const aviso = useAviso();
  const navegar = useNavigate();
  const [dia, setDia] = useState(hojeIso());
  const [hora, setHora] = useState(HORARIOS[0]);
  const [tp, setTp] = useState((tipo ?? 'ENTRADA').toUpperCase());
  const [vist, setVist] = useState('');
  const [lista, setLista] = useState<{ email: string; nome: string }[]>([]);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    void sb().from('portal_membros').select('email, nome').eq('ativo', true).eq('papel', 'vistoriador').order('nome')
      .then(({ data }) => setLista((data ?? []) as { email: string; nome: string }[]));
  }, []);
  async function criar() {
    setSalvando(true);
    const r = await sb().rpc('rv_replicar_agendamento', { p_agenda: agendaId, p_dia: dia, p_inicio: hora, p_vistoriador_email: vist || null, p_tipo: tp });
    setSalvando(false);
    if (r.error) return aviso('Não foi possível replicar: ' + r.error.message, true);
    const novo = r.data as { id: string; codigo_rv: string };
    aviso(`Agendamento ${novo.codigo_rv} criado${vist ? ' e enviado ao vistoriador' : ' (sem vistoriador)'}.`);
    aoFechar();
    navegar(`/agenda/${encodeURIComponent(novo.id)}`);
  }
  return (
    <Modal titulo="Replicar vistoria" aoFechar={aoFechar} largura={520}>
      <div className="pilha">
        <div className="suave pequeno">{endereco}<br />Mesmo imóvel, imobiliária, metragem, mobília e chaves. Os nomes das assinaturas não são copiados.</div>
        <div className="linha">
          <label className="campo"><span>Tipo</span>
            <select className="entrada" value={tp} onChange={(e) => setTp(e.target.value)}>
              <option value="ENTRADA">Entrada</option><option value="SAIDA">Saída</option><option value="REVISTORIA">Revistoria</option><option value="CONSTATACAO">Constatação</option>
            </select></label>
          <label className="campo"><span>Dia</span><input className="entrada" type="date" min={hojeIso()} value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} /></label>
          <label className="campo"><span>Horário</span><input className="entrada" type="time" list="rep-horas" value={hora} onChange={(e) => e.target.value && setHora(e.target.value)} />
            <datalist id="rep-horas">{HORARIOS.map((h) => <option key={h} value={h} />)}</datalist></label>
        </div>
        <label className="campo"><span>Vistoriador</span>
          <select className="entrada" value={vist} onChange={(e) => setVist(e.target.value)}>
            <option value="">Sem vistoriador (definir depois)</option>
            {lista.map((m) => <option key={m.email} value={m.email}>{m.nome}</option>)}
          </select></label>
        <div className="linha" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-fantasma" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={salvando} onClick={criar}>{salvando ? 'Criando…' : 'Criar agendamento'}</button>
        </div>
      </div>
    </Modal>
  );
}

function Linha({ l, imob, aoLiberar, liberando, partes }: { l: LinhaV; imob: boolean; aoLiberar: (l: LinhaV) => void; liberando: boolean; partes?: PartesV[string] }) {
  const navegar = useNavigate();
  const aviso = useAviso();
  const { master } = useConta();
  const souDono = useSouDono();
  const [apagar, setApagar] = useState(false);
  const [replicar, setReplicar] = useState(false);
  const [cancelar, setCancelar] = useState(false);
  const destino = destinoLinha(l, imob);
  const laudoPronto = l.etapa === 'liberada' || l.etapa === 'contestacao';
  // Código do contrato (o da imobiliária, ex.: CA0028): fica embaixo do REVIST e vai no cartão do laudo. A própria
  // imobiliária cadastra e corrige (lápis), além da equipe Renova. Tiago 06/11 e 25/11/2026.
  const [cli, setCli] = useState(l.codigo_imovel ?? '');
  const [editCli, setEditCli] = useState<string | null>(null);
  useEffect(() => setCli(l.codigo_imovel ?? ''), [l.codigo_imovel]);
  const cod = l.codigo_rv ?? (cli || 'Sem código');
  async function salvarCli() {
    if (editCli === null || !l.agenda_id) return setEditCli(null);
    const r = await sb().rpc('rv_definir_codigo_cliente', { p_agenda: l.agenda_id, p_codigo: editCli.trim() || null });
    if (r.error) return aviso('Não foi possível salvar o código do contrato: ' + r.error.message, true);
    setCli((r.data as string | null) ?? '');
    setEditCli(null);
    aviso('Código do contrato salvo. Ele aparece no cartão do laudo.');
  }
  const v = l.vistoria_id;
  const agendada = l.agendada_para ?? (l.origem === 'agenda' ? l.data : null);

  // ação principal: a que a situação pede
  let principal: ReactNode = null;
  if (l.etapa === 'frustrada' && l.agenda_id) {
    principal = <Link className="btn btn-p btn-frus" to={`/vistorias/frustrada/${encodeURIComponent(l.agenda_id)}`}>Ver frustrada</Link>;
  } else if (imob) {
    if (laudoPronto && v) principal = <Link className="btn btn-p" to={`/vistorias/${v}`}>Ver laudo</Link>;
    // sem vistoriador definido, a própria imobiliária edita o agendamento (Tiago, 25/11/2026)
    else if (imobPodeEditar(l)) principal = <Link className="btn btn-p" to={`/agenda/${encodeURIComponent(l.agenda_id!)}`}>Editar</Link>;
  } else if (l.alerta === 'prontas') {
    principal = <button type="button" className="btn btn-p btn-ok" disabled={liberando} onClick={() => aoLiberar(l)}>{liberando ? 'Liberando…' : 'Liberar'}</button>;
  } else if (l.etapa === 'contestacao' && v) {
    principal = <Link className="btn btn-p" to={`/vistorias/${v}`}>Responder</Link>;
  } else if (laudoPronto && v) {
    principal = <Link className="btn btn-p" to={`/vistorias/${v}/laudo`}>Ver laudo</Link>;
  } else if (v) {
    principal = <Link className="btn btn-p btn-primario" to={`/vistorias/${v}`}>{l.etapa === 'campo' ? 'Acompanhar' : 'Revisar'}</Link>;
  } else if (l.agenda_id) {
    principal = <Link className="btn btn-p" to={`/agenda/${l.agenda_id}`}>Abrir</Link>;
  }

  if (l.cancelada) principal = <span className="ag-chip-cancelada" title={l.cancelada.motivo ?? undefined}><Icone nome="cancelar" tam={12} />Cancelada</span>;
  const menu: ItemMenu[] = [];
  if (l.etapa === 'frustrada' && l.agenda_id) menu.push({ rotulo: 'Laudo da vistoria frustrada', ic: 'imprimir', para: `/vistorias/frustrada/${encodeURIComponent(l.agenda_id)}` });
  if (!imob && v) menu.push({ rotulo: 'Abrir revisão', ic: 'olho', para: `/vistorias/${v}` });
  if (!imob && l.agenda_id) menu.push({ rotulo: 'Editar agendamento', ic: 'lapis', para: `/agenda/${l.agenda_id}` });
  if (!imob && (laudoPronto || master) && v) menu.push({ rotulo: 'Imprimir laudo / PDF', ic: 'imprimir', para: `/vistorias/${v}/laudo` });
  // Equipe Renova (Tiago, 23/11/2026): libera a vistoria concluída mesmo com pendências (o banco recusa a que ainda está em campo).
  if (!imob && v && l.alerta !== 'prontas' && ['recebida', 'revisao', 'ajustes'].includes(l.etapa)) {
    menu.push({ rotulo: 'Liberar mesmo com pendências', ic: 'ok', ao: () => aoLiberar(l) });
  }
  // Replicar (Tiago, 28/11/2026): agendamento novo com o mesmo imóvel, só escolhendo dia, horário e vistoriador
  if (!imob && l.agenda_id && !l.cancelada) menu.push({ rotulo: 'Replicar vistoria (novo agendamento)', ic: 'copiar', ao: () => setReplicar(true) });
  // Comparativo (Tiago, 01/12/2026): caso mais complexo vai para a ferramenta Comparativo já montado (entrada do
  // agendamento ou do sistema, saída do servidor). Só equipe Renova, na vistoria de saída já recebida.
  if (!imob && v && chaveTipo(l.tipo) === 'saida' && !l.cancelada && !['agendada', 'campo', 'frustrada'].includes(l.etapa)) {
    menu.push({ rotulo: 'Abrir no Comparativo', ic: 'copiar', ao: () => { window.open(`/comparativo/?vistoria=${encodeURIComponent(v)}`, '_blank', 'noopener'); } });
  }
  // Cancelar pela lista (Tiago, 01/12/2026): a mesma regra da agenda. A imobiliária cancela enquanto a vistoria não está
  // no app; a equipe Renova, até a liberação. O banco confere de novo (rv_cancelar_bloqueio).
  // 04/12/2026: a imobiliária também cancela com a vistoria no app, até a liberação (o banco confere).
  if (l.agenda_id && !l.cancelada && l.etapa !== 'frustrada' && !laudoPronto) {
    menu.push({ rotulo: 'Cancelar vistoria', ic: 'cancelar', ao: () => setCancelar(true) });
  }
  if (souDono && v) menu.push({ rotulo: 'Apagar vistoria de teste', ic: 'lixo', ao: () => setApagar(true) });
  menu.push({
    rotulo: 'Copiar código', ic: 'copiar',
    ao: async () => { const c = cli || cod; const ok = await copiar(c); aviso(ok ? `Código ${c} copiado.` : 'Não foi possível copiar.', !ok); },
  });
  if (l.agenda_id) menu.push({ rotulo: cli ? 'Trocar código do contrato' : 'Pôr código do contrato', ic: 'lapis', ao: () => setEditCli(cli) });

  return (
    <tr className={l.cancelada ? 'vt-cancelada' : destino ? 'clicavel' : ''} style={{ ['--tipo' as string]: corDoTipo(l.tipo) }}
      title={l.cancelada ? `Cancelada${l.cancelada.por_tipo === 'imobiliaria' ? ' pela imobiliária' : l.cancelada.por_tipo === 'vistoriador' ? ' pelo vistoriador' : ' pela Renova'}${l.cancelada.motivo ? `: ${l.cancelada.motivo}` : ''}` : undefined}
      onClick={(e) => { if (destino && !(e.target as HTMLElement).closest('a,button,[role=menu]')) navegar(destino); }}>
      <td className="vtt-c-vist" data-rot="Vistoria">
        {editCli !== null ? (
          <div className="vtt-cod-ed" onClick={(e) => e.stopPropagation()}>
            <input autoFocus value={editCli} maxLength={30} placeholder="Código do contrato" aria-label="Código do contrato"
              onChange={(e) => setEditCli(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === 'Enter') void salvarCli(); if (e.key === 'Escape') setEditCli(null); }} />
            <button type="button" className="btn btn-p" onClick={() => void salvarCli()}>Salvar</button>
          </div>
        ) : (
          <div className="vtt-cod">
            {destino ? <Link to={destino} className={!l.codigo_rv && !cli ? 'sem' : ''}>{cod}</Link> : cod}
            {l.agenda_id && <button type="button" className="vtt-cod-lapis" title="Código do contrato (o código da imobiliária). Aparece no laudo." aria-label="Editar código do contrato" onClick={() => setEditCli(cli)}><Icone nome="lapis" tam={12} /></button>}
          </div>
        )}
        {l.codigo_rv && cli && editCli === null && <div className="vtt-cli">Contrato {cli}</div>}
        {/* tipo bem visível (Tiago, 28/11/2026): cor cheia, caixa alta e uma seta por tipo */}
        <span className={`selo vtt-tipo ${corTipo(l.tipo)}`}>{laudoPronto && <Icone nome="cadeado" tam={11} />}{rotuloTipo(l.tipo)}</span>
        {/* locador e locatário em letra pequena, embaixo do tipo (Tiago, 01/12/2026) */}
        {partes && (partes.locador.length > 0 || partes.locatario.length > 0) && (
          <div className="vtt-partes">
            {partes.locador.length > 0 && <div title={`Locador: ${partes.locador.join(' / ')}`}><b>Prop.</b> {partes.locador.map((n, i) => <span key={i}>{n}</span>)}</div>}
            {partes.locatario.length > 0 && <div title={`Locatário: ${partes.locatario.join(' / ')}`}><b>Loc.</b> {partes.locatario.map((n, i) => <span key={i}>{n}</span>)}</div>}
          </div>
        )}
      </td>
      <td className="vtt-c-imovel" data-rot="Imóvel">
        <div className="vtt-end" title={l.endereco ?? ''}>{l.endereco || 'Sem endereço'}</div>
        <div className="vtt-sub">
          {l.cidade ? nomeLugar(l.cidade) : 'Sem cidade'}
        </div>
        {l.obs && <div className="vtt-obs" title={l.obs}><Icone nome="info" tam={12} />{l.obs}</div>}
        {!imob && v && <AcessoRapido v={v} laudoPronto={laudoPronto} saida={/sa[ií]da/i.test(l.tipo ?? '')} contesta={!/constata/i.test(l.tipo ?? '')} codigo={l.codigo_rv ?? null} endereco={l.endereco ?? ''} />}
      </td>
      <td className="vtt-c-quem" data-rot={imob ? 'Vistoriador' : 'Imobiliária e vistoriador'}>
        {!imob && <div className="vtt-imob">{nomeImob(l.imobiliaria)}</div>}
        {!imob && podeAtribuir(l)
          ? <div className="vtt-vist"><SeletorVistoriador l={l} /></div>
          : <div className={`vtt-vist${l.vistoriador ? '' : ' sem'}`} title={l.vistoriador_email ?? ''}>
            <span className="vtt-av" aria-hidden="true">{l.vistoriador ? iniciais(l.vistoriador) : '?'}</span>{l.vistoriador ?? (imob ? 'A definir' : 'Sem vistoriador')}
          </div>}
      </td>
      <td className="vtt-c-quando" data-rot="Quando">
        <div className="vtt-ag">{agendada ? <>{diaCurto(agendada)} <b>{hora(agendada)}</b></> : <span className="suave">Sem agendamento</span>}</div>
        <div className="vtt-sub">
          {l.etapa === 'frustrada' ? 'Não realizada · frustrada no local' : l.realizada_inicio
            ? l.realizada_fim ? <>Feita {hora(l.realizada_inicio)} – {hora(l.realizada_fim)}</> : <>Começou {hora(l.realizada_inicio)}</>
            : 'Ainda não começou'}
        </div>
        {(l.ultima_interacao ?? l.mexida_em) && <div className="vtt-sub mini">Atualizada {haQuanto(l.ultima_interacao ?? l.mexida_em)}</div>}
      </td>
      <td className="vtt-c-and" data-rot="Andamento"><Andamento l={l} imob={imob} /></td>
      <td className="vtt-c-acao"><div>{principal}<MenuMais itens={menu} /></div>
        {replicar && l.agenda_id && <ModalReplicar agendaId={l.agenda_id} tipo={l.tipo} endereco={l.endereco ?? ''} aoFechar={() => setReplicar(false)} />}
        {cancelar && l.agenda_id && <ModalCancelar agendaId={l.agenda_id} aoFechar={() => setCancelar(false)} aoCancelar={() => { setCancelar(false); if (!DEMO) window.location.reload(); }} />}
        {apagar && v && <ModalApagarVistoria vistoriaId={v} aoFechar={() => setApagar(false)} aoApagar={() => { setApagar(false); window.location.reload(); }} />}</td>
    </tr>
  );
}

function LegendaTabela({ imob }: { imob: boolean }) {
  return (
    <div className="card vtt-legenda" role="region" aria-label="Como ler a tabela">
      <div>
        <b>Andamento</b>
        <p>Os 4 tracinhos mostram em que passo a vistoria está: <i>Agendada → Em campo → Revisão → Liberada</i>.</p>
        <ul className="vtt-leg-tons">
          <li><span className="vtt-and t-andamento"><span className="vtt-trilha"><span className="feito" /><span className="atual" /><span /><span /></span></span>Azul: andando normalmente</li>
          <li><span className="vtt-and t-ok"><span className="vtt-trilha"><span className="feito" /><span className="feito" /><span className="feito" /><span className="atual" /></span></span>Verde: laudo liberado</li>
          {!imob && <li><span className="vtt-and t-atencao"><span className="vtt-trilha"><span className="feito" /><span className="feito" /><span className="atual" /><span /></span></span>Laranja: atrasada ou com ajuste pedido</li>}
          {!imob && <li><span className="vtt-and t-problema"><span className="vtt-trilha"><span className="atual" /><span /><span /><span /></span></span>Vermelho: contestação ou sem registro no app</li>}
        </ul>
      </div>
      <div>
        <b>Colunas</b>
        <ul>
          <li><b>Vistoria:</b> código e tipo (o cadeado indica laudo liberado)</li>
          <li><b>Quando:</b> dia e hora agendados; embaixo, a hora em que foi feita no app</li>
          {!imob && <li><b>Ação:</b> o botão é o próximo passo (Revisar, Liberar, Responder…); o resto fica em “⋯”</li>}
        </ul>
      </div>
    </div>
  );
}

export function Tabela({ p, imob, visao, aoVisao, titulo, aoLiberar, liberando, vazio }: {
  p: PainelV; imob: boolean; visao: VisaoLista; aoVisao: (v: VisaoLista) => void; titulo: string;
  aoLiberar: (l: LinhaV) => void; liberando: string | null; vazio: ReactNode;
}) {
  const [qtd, setQtd] = useState(50);
  const [legenda, setLegenda] = useState(false);
  useEffect(() => setQtd(50), [p]);
  const [partes, setPartes] = useState<PartesV>({});
  const idsAgenda = [...new Set(p.linhas.map((l) => l.agenda_id).filter((x): x is string => !!x))].sort().join(',');
  useEffect(() => {
    let vivo = true;
    if (!idsAgenda) { setPartes({}); return; }
    if (DEMO) {   // modo demonstração: nomes fictícios, sem ir ao servidor
      const P = ['Marina Duarte Lopes', 'Henrique Sales Moura', 'Construtora Vale Verde Ltda', 'Celina Prado Teixeira'], L = ['Rafael Antunes Prado', 'Bianca Nogueira Reis', 'Otávio Mendes Faria', 'Lívia Campos Arruda'];
      setPartes(Object.fromEntries(idsAgenda.split(',').map((id, i) => [id, { locador: [P[i % P.length]], locatario: [L[i % L.length]] }])));
      return;
    }
    void sb().rpc('rv_agendas_partes_resumo', { p_agendas: idsAgenda.split(',') }).then((r) => { if (vivo && !r.error) setPartes((r.data as PartesV | null) ?? {}); });
    return () => { vivo = false; };
  }, [idsAgenda]);
  /** Excel da lista que está na tela (com os filtros aplicados): uma vistoria por linha, com proprietário e locatário. */
  function exportar() {
    const linhas = p.linhas.filter((l, i, a) => a.findIndex((x) => x.chave === l.chave) === i).map((l) => {
      const ag = l.agendada_para ?? l.data, x = l.agenda_id ? partes[l.agenda_id] : undefined;
      const quem = textoPartes(x);
      return [ag ? new Date(ag).toLocaleDateString('pt-BR') : '', l.agendada_para ? hora(l.agendada_para) : '', l.codigo_rv ?? '', l.codigo_imovel ?? '', rotuloTipo(l.tipo),
        [l.endereco ?? '', quem].filter(Boolean).join(' · '), l.endereco ?? '', l.cidade ? nomeLugar(l.cidade) : '', x?.locador.join(' / ') ?? '', x?.locatario.join(' / ') ?? '',
        nomeImob(l.imobiliaria), l.vistoriador ?? '', l.cancelada ? 'Cancelada' : rotuloEtapa(l.etapa, imob), l.obs ?? ''];
    });
    baixarXlsx(`vistorias_${hojeIso()}.xlsx`, [{ nome: 'Vistorias',
      cabecalho: ['Dia', 'Horário', 'Código', 'Contrato', 'Tipo', 'Endereço com prop - locatário', 'Endereço', 'Cidade', 'Proprietário', 'Locatário', 'Imobiliária', 'Vistoriador', 'Situação', 'Observação'],
      linhas, larguras: [11, 8, 18, 12, 13, 70, 42, 16, 30, 30, 26, 22, 16, 30] }]);
  }
  // Chave única por linha (uma linha repetida deixava linhas velhas na tela ao trocar o filtro) e dias em ordem: as
  // canceladas vêm no fim da lista e, sem ordenar, o mesmo dia virava dois grupos com a mesma chave.
  const vistas = new Set<string>();
  const ls = p.linhas.filter((l) => (vistas.has(l.chave) ? false : (vistas.add(l.chave), true)))
    .map((l, i) => ({ l, i, d: diaDe(l.agendada_para ?? l.data) }))
    .sort((a, b) => (a.d === b.d ? a.i - b.i : a.d < b.d ? 1 : -1))
    .map((x) => x.l)
    .slice(0, qtd);
  const hoje = hojeIso(), ontem = somarDias(hoje, -1), amanha = somarDias(hoje, 1);
  const dias: { d: string; itens: LinhaV[] }[] = [];
  for (const l of ls) {
    const d = diaDe(l.agendada_para ?? l.data);
    const ult = dias[dias.length - 1];
    if (ult && ult.d === d) ult.itens.push(l); else dias.push({ d, itens: [l] });
  }
  const nomeDia = (d: string) => `${d === hoje ? 'Hoje · ' : d === ontem ? 'Ontem · ' : d === amanha ? 'Amanhã · ' : ''}${d ? diaLongo(d) : 'Sem data'}`;
  return (
    <section aria-label="Tabela de vistorias">
      <div className="vt-lista-cab">
        <h2>{titulo}<small>{p.total_linhas} {p.total_linhas === 1 ? 'vistoria' : 'vistorias'}</small></h2>
        <div className="vtt-cab-dir">
          {p.linhas.length > 0 && <button className="btn btn-fantasma" title="Baixa em Excel a lista que está na tela, com os filtros aplicados" onClick={exportar}><Icone nome="baixar" tam={15} />Exportar Excel</button>}
          <button className="btn btn-fantasma" aria-expanded={legenda} onClick={() => setLegenda((v) => !v)}>
            <Icone nome="info" tam={15} />{legenda ? 'Fechar explicação' : 'Como ler'}
          </button>
          <SegVisao visao={visao} aoVisao={aoVisao} />
        </div>
      </div>
      {legenda && <LegendaTabela imob={imob} />}
      {!ls.length ? vazio : (
        <>
          <div className="vtt-caixa">
            <table className="vtt">
              <thead>
                <tr>
                  <th className="vtt-c-vist">Vistoria</th><th>Imóvel</th><th className="vtt-c-quem">{imob ? 'Vistoriador' : 'Imobiliária · vistoriador'}</th>
                  <th className="vtt-c-quando">Quando</th><th className="vtt-c-and">Andamento</th><th className="vtt-c-acao"><span className="sr">Ação</span></th>
                </tr>
              </thead>
              {dias.map((g, gi) => (
                <tbody key={`${g.d}#${gi}`}>
                  <tr className="vtt-dia"><th colSpan={6} scope="colgroup">{nomeDia(g.d)}<span>{g.itens.length}</span></th></tr>
                  {g.itens.map((l) => <Linha key={l.chave} l={l} imob={imob} aoLiberar={aoLiberar} liberando={liberando === l.chave} partes={l.agenda_id ? partes[l.agenda_id] : undefined} />)}
                </tbody>
              ))}
            </table>
          </div>
          {p.linhas.length > ls.length && (
            <div className="vt-mais-linhas">
              <button className="btn" onClick={() => setQtd((q) => q + 50)}>Mostrar mais {Math.min(50, p.linhas.length - ls.length)}</button>
              <div style={{ marginTop: 6 }}>Mostrando {ls.length} de {p.total_linhas}</div>
            </div>
          )}
          {p.total_linhas > p.linhas.length && ls.length === p.linhas.length && <div className="vt-mais-linhas">Mostrando {ls.length} de {p.total_linhas}. Use os filtros ou um período menor para ver as outras.</div>}
        </>
      )}
    </section>
  );
}
