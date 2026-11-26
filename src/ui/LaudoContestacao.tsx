// Laudo de Contestação (Tiago 13/11/2026): PDF no formato do laudo, só com os itens contestados e as respostas.
// A equipe Renova gera a prévia, confere aqui mesmo (na aba da contestação) e clica em "Confirmar e salvar". O salvo
// fica junto da vistoria e entra sozinho no documento "Contestação" da rescisão do contrato.
import { useState } from 'react';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { abrirLaudoContestacao, baixar, gerarLaudoContestacao, type PdfContestacao } from '../externo/laudoWebApi';
import { dataHoraBr, mensagemErro } from '../util';
import { EnviarLaudoContestacao } from './EnviarLaudoContestacao';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

interface Registro { id: string; versao: number; itens: number; gerado_em: string; confirmado_em?: string | null }
interface Situacao { salvo: Registro | null; previa: Registro | null }

async function situacao(vistoriaId: string): Promise<Situacao> {
  if (DEMO) return { salvo: null, previa: null };
  const r = await sb().rpc('rv_contestacao_laudo_situacao', { p_vistoria: vistoriaId });
  // banco ainda sem a função: a faixa simplesmente não aparece
  if (r.error) return { salvo: null, previa: null };
  return (r.data as Situacao | null) ?? { salvo: null, previa: null };
}

/** `podeGerar`: gestor e há contestação com todos os itens respondidos. */
export function LaudoContestacao({ vistoriaId, gestor, podeGerar, pendentes = 0 }: { vistoriaId: string; gestor: boolean; podeGerar: boolean; pendentes?: number }) {
  const aviso = useAviso();
  const sit = useCarregar(() => situacao(vistoriaId), [vistoriaId]);
  const [ocupado, setOcupado] = useState('');
  const [ver, setVer] = useState<{ pdf: PdfContestacao; previa: boolean } | null>(null);
  const [enviar, setEnviar] = useState(false);
  const salvo = sit.dados?.salvo ?? null;
  const previa = sit.dados?.previa ?? null;

  async function rodar(rotulo: string, f: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(rotulo);
    try {
      await f();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado('');
    }
  }
  const gerar = () => rodar('gerar', async () => {
    const pdf = await gerarLaudoContestacao(vistoriaId);
    setVer({ pdf, previa: true });
    sit.recarregar();
  });
  const abrir = (id: string | undefined, ehPrevia: boolean) => rodar('abrir', async () => {
    setVer({ pdf: await abrirLaudoContestacao(vistoriaId, id), previa: ehPrevia });
  });
  const confirmar = (id: string) => rodar('confirmar', async () => {
    const r = await sb().rpc('rv_contestacao_laudo_confirmar', { p_id: id });
    if (r.error) throw new Error(`Não foi possível salvar o laudo de contestação: ${r.error.message}`);
    aviso('Laudo de contestação salvo junto da vistoria. Na rescisão do contrato ele entra sozinho em “Contestação”.');
    setVer((v) => (v ? { ...v, previa: false } : v));
    sit.recarregar();
  });

  if (!salvo && !previa && !(gestor && podeGerar) && !(gestor && pendentes > 0)) return null;
  const idPrevia = ver?.previa ? ver.pdf.id ?? previa?.id : undefined;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="linha-entre" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>Laudo de contestação</h3>
          <div className="suave pequeno" style={{ marginTop: 4 }}>
            {salvo ? `Salvo em ${dataHoraBr(salvo.confirmado_em ?? salvo.gerado_em)} · ${salvo.itens} ${salvo.itens === 1 ? 'item' : 'itens'} · versão ${salvo.versao}.`
              : 'PDF no formato do laudo, só com os itens contestados e as respostas.'}
            {previa && gestor && ` Há uma prévia mais nova (versão ${previa.versao}) esperando você confirmar.`}
            {gestor && !podeGerar && pendentes > 0 && ' Responda todos os itens da contestação para gerar.'}
          </div>
        </div>
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          {salvo && <button className="btn" disabled={!!ocupado} onClick={() => abrir(undefined, false)}><Icone nome="imprimir" />{ocupado === 'abrir' ? 'Abrindo…' : 'Abrir e imprimir'}</button>}
          {salvo && gestor && <button className="btn" disabled={!!ocupado} onClick={() => setEnviar(true)} title="Manda o laudo salvo, com o PDF em anexo, pela suporte@"><Icone nome="email" />Enviar por e-mail</button>}
          {gestor && previa && <button className="btn" disabled={!!ocupado} onClick={() => abrir(previa.id, true)}><Icone nome="olho" />Ver a prévia</button>}
          {gestor && podeGerar && (
            <button className="btn btn-marinho" disabled={!!ocupado} aria-busy={ocupado === 'gerar'} onClick={gerar}
              title="Monta o PDF com as contestações já respondidas. Você confere a prévia e só então confirma.">
              <Icone nome="refazer" />{ocupado === 'gerar' ? 'Gerando…' : salvo || previa ? 'Gerar de novo' : 'Gerar laudo de contestação'}
            </button>
          )}
        </div>
      </div>
      {enviar && salvo && <EnviarLaudoContestacao vistoriaId={vistoriaId} aoFechar={() => setEnviar(false)} />}
      {ver && (
        <Modal titulo={ver.previa ? 'Prévia do laudo de contestação' : 'Laudo de contestação'} largura={980} aoFechar={() => setVer(null)}
          rodape={(
            <>
              <a className="btn" href={ver.pdf.url_ver} target="_blank" rel="noopener noreferrer">Abrir em outra aba</a>
              <button className="btn" onClick={() => baixar(ver.pdf.url)}><Icone nome="baixo" />Baixar</button>
              <span className="cresce" />
              <button className="btn" onClick={() => setVer(null)}>Fechar</button>
              {ver.previa && gestor && idPrevia && (
                <button className="btn btn-ok" disabled={!!ocupado} onClick={() => confirmar(idPrevia)}><Icone nome="ok" />{ocupado === 'confirmar' ? 'Salvando…' : 'Confirmar e salvar'}</button>
              )}
            </>
          )}>
          {ver.previa && <div className="aviso aviso-info" style={{ marginBottom: 10 }}><Icone nome="info" /><span>Confira o documento. Ele só passa a valer, e a aparecer para a imobiliária, depois de <b>Confirmar e salvar</b>.{ver.pdf.pendentes ? ` Ficaram de fora ${ver.pdf.pendentes} contestação(ões) ainda sem todas as respostas.` : ''}</span></div>}
          <iframe title="Laudo de contestação" src={ver.pdf.url_ver} style={{ width: '100%', height: '68vh', border: '1px solid var(--borda, #d5dae3)', borderRadius: 8, background: '#fff' }} />
          <div className="suave pequeno" style={{ marginTop: 6 }}>Para imprimir, use o botão de impressora do próprio visualizador acima. Se o PDF não aparecer, use “Abrir em outra aba”.</div>
        </Modal>
      )}
    </div>
  );
}
