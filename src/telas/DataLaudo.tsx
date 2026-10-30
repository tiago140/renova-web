// Data do laudo (pedido do Tiago, 30/10/2026).
// O administrador da imobiliária (não a equipe operacional) muda a "Data do laudo" de um laudo liberado e ainda sem
// assinatura — por exemplo, para reaproveitar o laudo. A data da vistoria e a de cada foto continuam as reais.
// Toda alteração fica registrada (rv_laudo_datas, imutável) e o ADM master vê o relatório em Ajustes, com destaque
// para quem colocou a data no FUTURO.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dados } from '../dados';
import type { AlteracaoDataLaudo } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, hojeIso, mensagemErro } from '../util';

export function BotaoDataLaudo({ vistoriaId, aoMudar }: { vistoriaId: string; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setAberto(true)} title="Mudar a data que sai no laudo (fica registrado)">
        <Icone nome="agenda" />Data do laudo
      </button>
      {aberto && <ModalDataLaudo vistoriaId={vistoriaId} aoFechar={() => setAberto(false)} aoSalvar={() => { setAberto(false); aoMudar(); }} />}
    </>
  );
}

function ModalDataLaudo({ vistoriaId, aoFechar, aoSalvar }: { vistoriaId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const s = useCarregar(() => dados.situacaoDataLaudo(vistoriaId), [vistoriaId]);
  const [data, setData] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const sit = s.dados;
  const atual = sit ? sit.data_laudo ?? sit.data_automatica : null;
  const escolhida = data ?? atual ?? '';
  const hoje = hojeIso();
  const futura = !!escolhida && escolhida > hoje;
  const foraDoLimite = !!escolhida && !!sit && ((!!sit.data_vistoria && escolhida < sit.data_vistoria) || escolhida > sit.maxima);
  const motivoOk = motivo.trim().length >= 5;

  async function salvar(nova: string | null) {
    setSalvando(true);
    try {
      const r = await dados.alterarDataLaudo(vistoriaId, nova, motivo.trim());
      if (!r.mudou) aviso('A data já era essa. Nada mudou.');
      else aviso(nova ? `Data do laudo: ${dataBr(nova)}. O PDF está sendo gerado de novo.` : 'O laudo voltou para a data automática. O PDF está sendo gerado de novo.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  const podeSalvar = !!sit?.pode && !!escolhida && !foraDoLimite && motivoOk && escolhida !== atual && !salvando;
  return (
    <Modal titulo="Data do laudo" aoFechar={aoFechar} sujo={!!motivo.trim() || data !== null}
      rodape={sit?.pode ? (
        <>
          {sit.data_laudo && (
            <button className="btn" disabled={!motivoOk || salvando} onClick={() => salvar(null)}
              title={motivoOk ? undefined : 'Escreva o motivo primeiro'}>Voltar à data automática</button>
          )}
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={!podeSalvar} onClick={() => salvar(escolhida)}>{salvando ? 'Salvando…' : 'Salvar a data'}</button>
        </>
      ) : <button className="btn" onClick={aoFechar}>Fechar</button>}>
      {s.erro && !sit ? <Erro erro={s.erro} tentar={s.recarregar} /> : !sit ? <Carregando /> : (
        <div className="pilha" style={{ gap: 12 }}>
          <dl className="dl-datas">
            <dt>Data da vistoria</dt><dd>{dataBr(sit.data_vistoria)}</dd>
            <dt>Data automática</dt><dd>{dataBr(sit.data_automatica)} <span className="suave pequeno">(liberação)</span></dd>
            <dt>Data no laudo hoje</dt>
            <dd><b>{dataBr(atual)}</b>{sit.data_laudo && <span className="selo selo-laranja" style={{ marginLeft: 6 }}>alterada</span>}</dd>
          </dl>
          {!sit.pode ? (
            <div className="aviso aviso-info"><Icone nome="cadeado" /><span>{sit.motivo || 'Você não pode mudar a data deste laudo.'}</span></div>
          ) : (
            <>
              <label className="campo">
                <span>Nova data do laudo</span>
                <input type="date" value={escolhida} min={sit.data_vistoria ?? undefined} max={sit.maxima}
                  onChange={(e) => setData(e.target.value || null)} />
              </label>
              {foraDoLimite && (
                <div className="aviso aviso-erro pequeno"><Icone nome="alerta" />
                  <span>A data vai de {dataBr(sit.data_vistoria)} (dia da vistoria) até {dataBr(sit.maxima)}.</span></div>
              )}
              {futura && !foraDoLimite && (
                <div className="aviso pequeno"><Icone nome="alerta" />
                  <span><b>Data no futuro.</b> Fica registrado no relatório da Renova que este laudo foi datado para frente.</span></div>
              )}
              <label className="campo">
                <span>Motivo da alteração</span>
                <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ex.: o contrato foi assinado depois; mesmo imóvel, novo locatário" />
              </label>
              <div className="suave pequeno">
                As fotos continuam com a data e a hora em que foram tiradas, e a data da vistoria não muda.
                Só o laudo sem assinatura pode mudar de data. Toda alteração fica registrada com o seu nome.
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Relatório do ADM master: quem mudou a data de qual laudo, e quem colocou para o futuro. */
export function RelatorioDatasLaudo() {
  const r = useCarregar(() => dados.logDatasLaudo(), []);
  const [soFuturo, setSoFuturo] = useState(false);
  const lista = r.dados ?? [];
  const futuras = lista.filter((x) => x.futura).length;
  const mostrar = soFuturo ? lista.filter((x) => x.futura) : lista;
  return (
    <section className="card pilha" style={{ maxWidth: 1040 }}>
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="agenda" /></span>
        <div className="cresce">
          <h2>Datas do laudo alteradas</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Toda vez que o administrador de uma imobiliária muda a data de um laudo, fica aqui. O registro não se edita
            nem se apaga. Só você (ADM master) vê.
          </p>
        </div>
      </div>
      <FalhaAtualizar erro={r.erro} dados={r.dados} tentar={r.recarregar} />
      {r.erro && !r.dados ? <Erro erro={r.erro} tentar={r.recarregar} /> : !r.dados ? <Carregando /> : !lista.length ? (
        <div className="suave">Nenhuma data de laudo foi alterada até agora.</div>
      ) : (
        <>
          <div className="linha" style={{ gap: 8 }}>
            {futuras > 0 && (
              <span className="selo selo-vermelho"><Icone nome="alerta" tam={13} />{futuras === 1 ? '1 para o futuro' : `${futuras} para o futuro`}</span>
            )}
            <span className="suave pequeno">{lista.length === 1 ? '1 alteração' : `${lista.length} alterações`}</span>
            <span className="cresce" />
            {futuras > 0 && (
              <label className="linha pequeno" style={{ gap: 6 }}>
                <input type="checkbox" checked={soFuturo} onChange={(e) => setSoFuturo(e.target.checked)} />Só as para o futuro
              </label>
            )}
          </div>
          <div className="rolagem-x">
            <table className="tabela datas-tabela">
              <thead><tr><th>Quando</th><th>Quem</th><th>Laudo</th><th>De → Para</th><th>Motivo</th></tr></thead>
              <tbody>{mostrar.map((x) => <LinhaData key={x.id} x={x} />)}</tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function LinhaData({ x }: { x: AlteracaoDataLaudo }) {
  const de = x.data_anterior ? dataBr(x.data_anterior) : `${dataBr(x.data_automatica)} (automática)`;
  const para = x.data_nova ? dataBr(x.data_nova) : `${dataBr(x.data_automatica)} (automática)`;
  return (
    <tr className={x.futura ? 'datas-futura' : ''}>
      <td className="sem-quebra">{dataHoraBr(x.em)}</td>
      <td><b>{x.por_nome || x.por}</b>{x.por_nome && <div className="suave pequeno">{x.por}</div>}{x.imobiliaria && <div className="suave pequeno">{x.imobiliaria}</div>}</td>
      <td>
        <Link to={`/vistorias/${x.vistoria_id}`}>{x.codigo_rv || 'Vistoria'}</Link>
        {x.endereco && <div className="suave pequeno">{x.endereco}</div>}
        <div className="suave pequeno">Vistoria em {dataBr(x.data_vistoria)}</div>
      </td>
      <td className="sem-quebra">
        {de} → <b>{para}</b>
        {x.futura && <div><span className="selo selo-vermelho" style={{ marginTop: 4 }}>PARA O FUTURO</span></div>}
      </td>
      <td>{x.motivo}</td>
    </tr>
  );
}
