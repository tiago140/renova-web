// Aba "Metas": meta semanal de vistorias e score mínimo por vistoriador + o resumo diário (e-mail às 19h para os gestores).
import { useState } from 'react';
import { operacao, type OpMeta } from '../../dados/operacao';
import { Icone } from '../../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useAviso, useCarregar } from '../../ui/comum';
import { hojeIso, inicioSemana, mensagemErro, somarDias } from '../../util';
import { BotaoCsv, Dica, Progresso } from './comum';
import { csvDe, diaMes } from './util';

export default function Metas({ tique }: { tique: number }) {
  const aviso = useAviso();
  const [semana, setSemana] = useState(() => inicioSemana(hojeIso()));
  const [editar, setEditar] = useState<OpMeta | 'padrao' | null>(null);
  const metas = useCarregar(() => operacao.metas(semana), [semana, tique], [semana]);
  const [dia, setDia] = useState(hojeIso());
  const resumo = useCarregar(() => operacao.resumoDiario(dia), [dia]);
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    if (!confirm('Enviar agora o resumo do dia por e-mail para os gestores da Renova?')) return;
    setEnviando(true);
    try {
      const n = await operacao.enviarResumo(dia);
      aviso(n ? `Resumo na fila de e-mails para ${n} gestor${n > 1 ? 'es' : ''}.` : 'Nenhum gestor com e-mail válido.');
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setEnviando(false);
    }
  };

  const m = metas.dados;
  return (
    <>
      <section className="card">
        <div className="linha-entre" style={{ marginBottom: 10 }}>
          <div>
            <h2>Metas da semana</h2>
            <div className="suave pequeno">Semana de {diaMes(semana)} a {diaMes(somarDias(semana, 6))} · meta padrão: {m?.padrao.vistorias ?? '—'} vistorias e score mínimo {m?.padrao.score_min ?? '—'}</div>
          </div>
          <div className="linha">
            <button className="btn btn-p btn-icone" aria-label="Semana anterior" onClick={() => setSemana(somarDias(semana, -7))}><Icone nome="voltar" tam={16} /></button>
            <button className="btn btn-p btn-icone" aria-label="Próxima semana" onClick={() => setSemana(somarDias(semana, 7))}><Icone nome="avancar" tam={16} /></button>
            <button className="btn btn-p" onClick={() => setEditar('padrao')}>Meta padrão</button>
            {m && <BotaoCsv nome={`metas_${semana}.csv`} gerar={() => csvDe(m.vistoriadores, [
              ['Vistoriador', (x) => x.nome], ['Meta de vistorias', (x) => x.meta_vistorias], ['Feitas', (x) => x.feitas], ['Agendadas', (x) => x.agendadas],
              ['Score mínimo', (x) => x.meta_score], ['Score', (x) => x.score], ['Meta personalizada', (x) => x.personalizada],
            ])} />}
          </div>
        </div>
        <FalhaAtualizar erro={metas.erro} dados={metas.dados} tentar={metas.recarregar} />
        {metas.erro && !m ? <Erro erro={metas.erro} tentar={metas.recarregar} /> : !m ? <Carregando /> : !m.vistoriadores.length ? (
          <Vazio texto="Nenhum vistoriador ativo." icone="pessoas" />
        ) : (
          <div className="op-metas">
            {m.vistoriadores.map((x) => (
              <div key={x.email} className="op-meta">
                <div className="linha-entre">
                  <b>{x.nome}</b>
                  <button className="btn btn-p btn-fantasma" onClick={() => setEditar(x)} aria-label={`Editar meta de ${x.nome}`}><Icone nome="lapis" tam={15} /> {x.personalizada ? 'meta própria' : 'padrão'}</button>
                </div>
                <div className="linha-entre pequeno"><span>Vistorias concluídas</span><span><b>{x.feitas}</b> de {x.meta_vistorias}{x.agendadas > x.feitas ? <small className="suave"> · {x.agendadas} na agenda</small> : null}</span></div>
                <Progresso valor={x.feitas} meta={x.meta_vistorias} rotulo={`Vistorias de ${x.nome}`} />
                <div className="linha-entre pequeno" style={{ marginTop: 6 }}>
                  <Dica texto="Score de qualidade da semana (0 a 100; 50 = mediana da equipe). Na semana, conta a partir de 1 vistoria."><span>Score da semana</span></Dica>
                  <span>{x.score == null ? <span className="suave">sem vistorias</span> : <b className={x.score >= x.meta_score ? 'op-hora' : 'op-tarde'}>{x.score}</b>} <small className="suave">mín. {x.meta_score}</small></span>
                </div>
                <Progresso valor={x.score ?? 0} meta={100} rotulo={`Score de ${x.nome}`} />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card op-sec">
        <div className="linha-entre" style={{ marginBottom: 10 }}>
          <div>
            <h2>Resumo diário</h2>
            <div className="suave pequeno">Vai por e-mail todo dia às 19h só para os gestores da Renova (fila de e-mails do portal). Aqui dá para ver e mandar na hora.</div>
          </div>
          <div className="linha">
            <input className="entrada" type="date" value={dia} max={hojeIso()} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Dia do resumo" style={{ width: 'auto', minHeight: 36 }} />
            <button className="btn btn-p btn-marinho" disabled={enviando || !resumo.dados} onClick={enviar}>{enviando ? 'Enviando…' : 'Enviar resumo agora'}</button>
          </div>
        </div>
        {resumo.erro && !resumo.dados ? <Erro erro={resumo.erro} tentar={resumo.recarregar} /> : !resumo.dados ? <Carregando /> : (
          <pre className="op-resumo-texto">{resumo.dados.texto}</pre>
        )}
      </section>

      {editar && <EditarMeta alvo={editar} padrao={m?.padrao} fechar={() => setEditar(null)} salvo={() => { setEditar(null); metas.recarregar(); }} />}
    </>
  );
}

function EditarMeta({ alvo, padrao, fechar, salvo }: { alvo: OpMeta | 'padrao'; padrao?: { vistorias: number; score_min: number }; fechar: () => void; salvo: () => void }) {
  const aviso = useAviso();
  const eh = alvo === 'padrao';
  const [vist, setVist] = useState(String(eh ? padrao?.vistorias ?? 20 : alvo.meta_vistorias));
  const [score, setScore] = useState(String(eh ? padrao?.score_min ?? 50 : alvo.meta_score));
  const [ocupado, setOcupado] = useState(false);
  const salvar = async (voltarPadrao = false) => {
    setOcupado(true);
    try {
      if (voltarPadrao && !eh) await operacao.salvarMeta(alvo.email, null, null);
      else await operacao.salvarMeta(eh ? null : alvo.email, Number(vist), Number(score));
      aviso('Meta salva.');
      salvo();
    } catch (e) {
      aviso(mensagemErro(e), true);
      setOcupado(false);
    }
  };
  return (
    <Modal titulo={eh ? 'Meta padrão da semana' : `Meta de ${alvo.nome}`} aoFechar={fechar} largura={460}
      rodape={<>
        {!eh && alvo.personalizada && <button className="btn" disabled={ocupado} onClick={() => salvar(true)}>Voltar ao padrão</button>}
        <button className="btn btn-primario" disabled={ocupado || !vist || !score} onClick={() => salvar()}>Salvar</button>
      </>}>
      <div className="grade-2">
        <label className="campo"><span>Vistorias por semana</span><input type="number" min={0} max={200} value={vist} onChange={(e) => setVist(e.target.value)} /></label>
        <label className="campo"><span>Score mínimo (0–100)</span><input type="number" min={0} max={100} value={score} onChange={(e) => setScore(e.target.value)} /></label>
      </div>
      <p className="suave pequeno">{eh ? 'Vale para todos que não têm meta própria.' : 'Só para este vistoriador. "Voltar ao padrão" apaga a meta própria.'}</p>
    </Modal>
  );
}
