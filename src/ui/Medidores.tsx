// Medidores em cima ou embaixo, POR LAUDO (rv_revisoes.medidores_posicao). Sem escolha própria vale o padrão da
// imobiliária (Personalização do laudo). Só a equipe Renova; fica gravado e, se o laudo já foi liberado, o PDF sai de novo.
import { useState } from 'react';
import { dados } from '../dados';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { Carregando, Erro, Modal, useAviso, useCarregar } from './comum';

type Posicao = 'inicio' | 'fim';
const ROTULO: Record<Posicao, string> = { inicio: 'Em cima (antes dos ambientes)', fim: 'Embaixo (depois dos ambientes)' };

export function BotaoMedidores({ vistoriaId, aoMudar }: { vistoriaId: string; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setAberto(true)} title="Escolher se os medidores ficam em cima ou embaixo neste laudo">
        <Icone nome="lapis" />Medidores
      </button>
      {aberto && <ModalMedidores vistoriaId={vistoriaId} aoFechar={() => setAberto(false)} aoSalvar={() => { setAberto(false); aoMudar(); }} />}
    </>
  );
}

function ModalMedidores({ vistoriaId, aoFechar, aoSalvar }: { vistoriaId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const atual = useCarregar(() => dados.medidoresDoLaudo(vistoriaId), [vistoriaId]);
  const [nova, setNova] = useState<Posicao | null | undefined>(undefined);   // undefined = ainda não mexeu; null = padrão
  const [salvando, setSalvando] = useState(false);
  const info = atual.dados;
  const pronto = info !== undefined;
  const hoje: Posicao | null = info?.propria ? info.posicao : null;
  const valor = nova === undefined ? hoje : nova;
  const mudou = pronto && nova !== undefined && nova !== hoje;

  async function salvar() {
    setSalvando(true);
    try {
      const r = await dados.alterarMedidores(vistoriaId, valor);
      aviso(r.mudou ? 'Medidores: posição salva. Se o laudo já estava liberado, o PDF está sendo gerado de novo.' : 'Nada mudou.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Medidores no laudo" aoFechar={aoFechar} sujo={mudou}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={!mudou || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </>
      )}>
      {atual.erro && !pronto ? <Erro erro={atual.erro} tentar={atual.recarregar} /> : !info ? <Carregando /> : (
        <div className="pilha" style={{ gap: 12 }}>
          <div>Hoje neste laudo: <b>{ROTULO[info.posicao]}</b> {info.propria ? <span className="selo selo-laranja">escolhido neste laudo</span> : <span className="suave">(padrão da imobiliária)</span>}</div>
          <div className="campo">
            <span>Onde ficam os medidores</span>
            <div className="opcoes" role="group" aria-label="Posição dos medidores neste laudo">
              <button type="button" className="opcao" aria-pressed={valor === null} onClick={() => setNova(null)}>Padrão da imobiliária ({info.padrao === 'inicio' ? 'em cima' : 'embaixo'})</button>
              {(['inicio', 'fim'] as Posicao[]).map((p) => (
                <button key={p} type="button" className="opcao" aria-pressed={valor === p} onClick={() => setNova(p)}>{ROTULO[p]}</button>
              ))}
            </div>
          </div>
          <div className="suave pequeno">
            Vale só para este laudo (PDF e versão web). Em cima, a numeração das fotos começa pelos medidores. Se o laudo já está
            liberado, o PDF é gerado de novo.
          </div>
        </div>
      )}
    </Modal>
  );
}
