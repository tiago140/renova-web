// Garantia locatícia do contrato (portal_agenda.garantia / rv_locacoes.garantia): código no banco, rótulo na tela
// e no laudo ("GARANTIA: Seguro fiança"). Códigos: fianca | caucao | fiador | titulo | credaluga | loft | credpago | garantidora | sem.
import { useState } from 'react';
import { dados } from '../dados';
import { EXTRAS_AGENDA, ROTULO_EXTRA, type ExtraAgenda, type Garantia } from '../dados/tipos';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { Carregando, Erro, Modal, useAviso, useCarregar } from './comum';

export const ROTULO_GARANTIA: Record<Garantia, string> = {
  fianca: 'Seguro fiança',
  caucao: 'Caução',
  fiador: 'Fiador',
  titulo: 'Título de capitalização',
  credaluga: 'Credaluga',
  loft: 'Loft',
  credpago: 'CredPago',
  garantidora: 'Garantidora',
  sem: 'Sem garantia',
};

export const rotuloGarantia = (g?: string | null) => (g ? ROTULO_GARANTIA[g as Garantia] ?? g : null);

/** Serviços extras do agendamento (vistoria de telhado, drone): marca um, os dois ou nenhum. Só sinaliza na agenda. */
export function EscolhaExtras({ valor, aoMudar }: { valor: ExtraAgenda[]; aoMudar: (e: ExtraAgenda[]) => void }) {
  return (
    <div className="campo">
      <span>Serviços extras <span className="suave" style={{ fontWeight: 500 }}>(opcional)</span></span>
      <div className="opcoes" role="group" aria-label="Serviços extras">
        {EXTRAS_AGENDA.map((e) => (
          <button key={e} type="button" className="opcao" aria-pressed={valor.includes(e)}
            onClick={() => aoMudar(valor.includes(e) ? valor.filter((x) => x !== e) : EXTRAS_AGENDA.filter((x) => x === e || valor.includes(x)))}>
            {ROTULO_EXTRA[e]}
          </button>
        ))}
      </div>
      <span className="ajuda">Marque se esta vistoria também tem vistoria de telhado ou uso de drone. Aparece no agendamento, na agenda e para o vistoriador.</span>
    </div>
  );
}

/** Chips de escolha única; clicar na escolhida desmarca (volta a "não informada"). `obrigatoria`: entrada não agenda sem. */
export function EscolhaGarantia({ valor, aoMudar, obrigatoria }: { valor: Garantia | null; aoMudar: (g: Garantia | null) => void; obrigatoria?: boolean }) {
  return (
    <div className="campo">
      <span>Garantia locatícia{obrigatoria ? ' *' : ''}</span>
      <div className="opcoes" role="group" aria-label="Garantia locatícia">
        {(Object.keys(ROTULO_GARANTIA) as Garantia[]).map((g) => (
          <button key={g} type="button" className="opcao" aria-pressed={valor === g} onClick={() => aoMudar(valor === g ? null : g)}>
            {ROTULO_GARANTIA[g]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Botão "Garantia" da Revisão (equipe Renova): mostra a garantia do contrato e deixa corrigir. Fica registrado. */
export function BotaoGarantia({ vistoriaId, aoMudar }: { vistoriaId: string; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setAberto(true)} title="Ver ou corrigir a garantia do contrato (fica registrado)">
        <Icone nome="lapis" />Garantia
      </button>
      {aberto && <ModalGarantia vistoriaId={vistoriaId} aoFechar={() => setAberto(false)} aoSalvar={() => { setAberto(false); aoMudar(); }} />}
    </>
  );
}

function ModalGarantia({ vistoriaId, aoFechar, aoSalvar }: { vistoriaId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const atual = useCarregar(() => dados.garantiaDaVistoria(vistoriaId), [vistoriaId]);
  const [nova, setNova] = useState<Garantia | null | undefined>(undefined);   // undefined = ainda não mexeu
  const [salvando, setSalvando] = useState(false);
  const pronto = atual.dados !== undefined;
  const valor = nova === undefined ? (atual.dados ?? null) : nova;
  const mudou = pronto && nova !== undefined && nova !== (atual.dados ?? null);

  async function salvar() {
    setSalvando(true);
    try {
      const r = await dados.alterarGarantia(vistoriaId, valor);
      aviso(r.mudou ? `Garantia: ${rotuloGarantia(valor) ?? 'não informada'}. Se o laudo já estava liberado, o PDF está sendo gerado de novo.` : 'A garantia já era essa. Nada mudou.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Garantia locatícia" aoFechar={aoFechar} sujo={mudou}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={!mudou || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar a garantia'}</button>
        </>
      )}>
      {atual.erro && !pronto ? <Erro erro={atual.erro} tentar={atual.recarregar} /> : !pronto ? <Carregando /> : (
        <div className="pilha" style={{ gap: 12 }}>
          <div>Hoje no laudo: <b>{rotuloGarantia(atual.dados) ?? 'não informada'}</b></div>
          <EscolhaGarantia valor={valor} aoMudar={setNova} />
          <div className="suave pequeno">
            Vale para o agendamento e para o contrato (locação) ligado a ele. A mudança fica registrada com o seu nome
            e, se o laudo já está liberado, o PDF é gerado de novo com a garantia nova.
          </div>
        </div>
      )}
    </Modal>
  );
}
