// Visita frustrada (pedido do Tiago, 01/11/2026): o vistoriador foi e a vistoria não aconteceu
// (morador ausente, sem acesso, imóvel impedido, cancelada na hora). O app registra motivo + foto + local + horário;
// aqui a equipe e a imobiliária veem a prova, e a Renova pode isentar / voltar a cobrar / anular.
import { useState } from 'react';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { VisitaFrustrada } from '../dados/tipos';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';
import { dataHoraBr, mensagemErro } from '../util';

export function ChipFrustrada({ f }: { f: VisitaFrustrada }) {
  if (f.situacao === 'anulada') return null;
  return (
    <span className="selo selo-vermelho mini" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} title={f.motivo_rotulo}>
      <Icone nome="cancelar" tam={12} />Frustrada{f.cobrar ? '' : ' · sem cobrança'}
    </span>
  );
}

const distancia = (m: number | null) => (m == null ? null : m < 1000 ? `${Math.round(m)} m do endereço` : `${(m / 1000).toFixed(1).replace('.', ',')} km do endereço`);

export function FrustradaCartao({ f, aoMudar }: { f: VisitaFrustrada; aoMudar?: () => void }) {
  const conta = useConta();
  const [corrigindo, setCorrigindo] = useState(false);
  const foto = useCarregar(() => dados.urlFotoFrustrada(f.foto_path).catch(() => null), [f.foto_path]);
  const anulada = f.situacao === 'anulada';
  const cobranca = anulada ? 'Anulada (não cobra)'
    : !f.cobrar ? 'Isenta (não cobra)'
    : f.fechamento_mes ? `Cobra no fechamento de ${f.fechamento_mes.split('-').reverse().join('/')}`
    : f.imob_id ? 'Cobra (entra no próximo fechamento)' : 'Cobra, falta escolher a imobiliária';
  const dist = distancia(f.dist_m);
  return (
    <section className="card pilha" style={{ gap: 8 }} aria-label="Visita frustrada">
      <div className="linha-entre">
        <b className="linha" style={{ gap: 6 }}><Icone nome="cancelar" tam={16} />Visita frustrada</b>
        <span className={`selo ${f.cobrar && !anulada ? 'selo-vermelho' : ''} mini`}>{cobranca}</span>
      </div>
      <div>{f.motivo_rotulo}</div>
      {f.obs && <div className="suave pequeno">“{f.obs}”</div>}
      <div className="suave pequeno">
        Registrada em {dataHoraBr(f.registrada_em)}{f.vistoriador_nome ? ` por ${f.vistoriador_nome}` : ''}
        {dist ? ` · ${dist}` : f.lat == null ? ' · sem localização' : ''}
      </div>
      {foto.dados && <a href={foto.dados} target="_blank" rel="noreferrer"><img src={foto.dados} alt="Foto da porta/local" style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 8 }} /></a>}
      {f.cobranca_motivo && <div className="suave pequeno">Ajuste da Renova: {f.cobranca_motivo}</div>}
      {conta.gestor && <button className="btn" onClick={() => setCorrigindo(true)}><Icone nome="editar" tam={16} />Ajustar cobrança</button>}
      {corrigindo && <ModalCorrigir f={f} aoFechar={() => setCorrigindo(false)} aoSalvar={() => { setCorrigindo(false); aoMudar?.(); }} />}
    </section>
  );
}

function ModalCorrigir({ f, aoFechar, aoSalvar }: { f: VisitaFrustrada; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const imobs = useCarregar(() => dados.imobiliarias(), []);
  const [acao, setAcao] = useState<'cobrar' | 'isentar' | 'anular'>(f.situacao === 'anulada' ? 'anular' : f.cobrar ? 'cobrar' : 'isentar');
  const [imob, setImob] = useState(f.imob_id ?? '');
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const ok = motivo.trim().length >= 5 && (acao !== 'cobrar' || !!imob);
  const salvar = async () => {
    setSalvando(true);
    try {
      await dados.corrigirFrustrada(f.id, { cobrar: acao === 'cobrar', motivo: motivo.trim(), anular: acao === 'anular', imob: imob || null });
      aviso('Cobrança ajustada.');
      aoSalvar();
    } catch (e) { aviso(mensagemErro(e), true); } finally { setSalvando(false); }
  };
  return (
    <Modal titulo="Ajustar cobrança da visita frustrada" aoFechar={aoFechar} sujo={!!motivo}
      rodape={<><button className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-p" disabled={!ok || salvando} onClick={salvar}>Salvar</button></>}>
      <div className="pilha" style={{ gap: 8 }}>
        {([['cobrar', 'Cobrar'], ['isentar', 'Isentar (não cobrar)'], ['anular', 'Anular (foi registrada por engano)']] as const).map(([v, t]) => (
          <label key={v} className="linha" style={{ gap: 8 }}><input type="radio" name="acao" checked={acao === v} onChange={() => setAcao(v)} />{t}</label>
        ))}
        {acao === 'cobrar' && (
          <label className="pilha" style={{ gap: 4 }}>Imobiliária que paga
            <select value={imob} onChange={(e) => setImob(e.target.value)}>
              <option value="">Escolher…</option>
              {(imobs.dados ?? []).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
          </label>
        )}
        <label className="pilha" style={{ gap: 4 }}>Motivo do ajuste (fica registrado)
          <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: a imobiliária avisou o cancelamento tarde, mas combinamos não cobrar." />
        </label>
        {f.fechamento_mes && <div className="aviso aviso-info pequeno"><Icone nome="info" />Já lançada no fechamento de {f.fechamento_mes.split('-').reverse().join('/')}; o ajuste atualiza a linha de lá.</div>}
      </div>
    </Modal>
  );
}
