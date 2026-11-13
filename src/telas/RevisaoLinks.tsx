// Aba "Links" da vistoria: gerar, copiar, cancelar e refazer links externos (só depois de liberada),
// assinaturas recebidas e contestações. A imobiliária vê tudo só para leitura.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { LinkExterno, Papel, RevisaoCompleta, TipoLink } from '../dados/tipos';
import { Icone } from '../ui/Icone';
import { Modal, copiar, useAviso } from '../ui/comum';
import { SIT_CONTESTACAO } from '../ui/Selos';
import { LaudoContestacao } from '../ui/LaudoContestacao';
import { sb } from '../dados/supabase';
import { ROTULO_PAPEL, dataHoraBr, formatarDocumento, liberadaOuDepois, mensagemErro, prazoRestante, situacaoLink, urlDoLink } from '../util';

const OPCOES: { chave: string; tipo: TipoLink; papel: Papel; titulo: string; texto: string }[] = [
  { chave: 'fotos', tipo: 'fotos', papel: 'imobiliaria', titulo: 'Fotos', texto: 'Ver ambientes, itens e fotos' },
  { chave: 'cont-inq', tipo: 'contestacao', papel: 'inquilino', titulo: 'Contestação · inquilino', texto: 'O inquilino aponta o que discorda' },
  { chave: 'cont-loc', tipo: 'contestacao', papel: 'locador', titulo: 'Contestação · locador', texto: 'O locador aponta o que discorda' },
  { chave: 'ass-inq', tipo: 'assinatura', papel: 'inquilino', titulo: 'Assinatura · inquilino', texto: 'Aceite com nome e CPF' },
  { chave: 'ass-loc', tipo: 'assinatura', papel: 'locador', titulo: 'Assinatura · locador', texto: 'Aceite com nome e CPF' },
];
const ROTULO_LINK: Record<TipoLink, string> = { fotos: 'Fotos', contestacao: 'Contestação', assinatura: 'Assinatura' };
const SITUACAO_LINK: Record<string, [string, string]> = {
  ativo: ['Ativo', 'selo-verde'], expirado: ['Expirado', 'selo-aviso'], cancelado: ['Cancelado', 'selo-vermelho'],
};

export function PainelLinks({ rc, recarregar }: { rc: RevisaoCompleta; recarregar: () => void }) {
  const conta = useConta();
  const liberada = liberadaOuDepois(rc.revisao.situacao);
  const [novo, setNovo] = useState<LinkExterno | null>(null);

  return (
    <div className="pilha" style={{ gap: 14 }}>
      {!liberada ? (
        <div className="card">
          <div className="aviso"><Icone nome="cadeado" /><span><b>Os links só podem ser gerados depois que a vistoria for liberada.</b> Termine a revisão e toque em Liberar.</span></div>
        </div>
      ) : conta.gestor ? (
        <GerarLink vistoriaId={rc.resumo.id} aoGerar={(l) => { setNovo(l); recarregar(); }} />
      ) : null}

      {novo && (
        <div className="card card-novo-link">
          <div className="linha-entre" style={{ marginBottom: 8 }}>
            <h3><Icone nome="ok" tam={18} /> Link criado · {ROTULO_LINK[novo.tipo]} ({ROTULO_PAPEL[novo.papel]})</h3>
            <button className="btn btn-fantasma btn-p" onClick={() => setNovo(null)}>Fechar</button>
          </div>
          <UrlLink l={novo} destaque />
        </div>
      )}

      <section className="card">
        <h2 style={{ marginBottom: 6 }}>Links gerados</h2>
        {!rc.links.length ? <div className="suave">Nenhum link gerado ainda.</div> : rc.links.map((l) => <LinhaLink key={l.id} l={l} recarregar={recarregar} />)}
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 6 }}>Assinaturas</h2>
        {!rc.assinaturas.length ? <div className="suave">Ninguém assinou ainda.</div> : rc.assinaturas.map((a) => (
          <div key={a.id} className="link-linha linha-entre">
            <div>
              <div className="forte">{a.nome}</div>
              <div className="suave pequeno">{ROTULO_PAPEL[a.papel]} · {a.documento ? formatarDocumento(a.documento) : 'sem documento'}</div>
            </div>
            <span className="pilha-p" style={{ alignItems: 'flex-end' }}>
              <span className="selo selo-verde"><Icone nome="caneta" tam={12} />Assinou em {dataHoraBr(a.aceite_em)}</span>
              {rc.hashLaudo && a.hash_snapshot && a.hash_snapshot !== rc.hashLaudo && (
                <span className="selo selo-aviso" title="O laudo mudou depois desta assinatura (correção feita com a revisão reaberta).">Assinou uma versão anterior</span>
              )}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}

function GerarLink({ vistoriaId, aoGerar }: { vistoriaId: string; aoGerar: (l: LinkExterno) => void }) {
  const aviso = useAviso();
  const [op, setOp] = useState(OPCOES[0].chave);
  const [dias, setDias] = useState(10);
  const [gerando, setGerando] = useState(false);
  const escolha = OPCOES.find((o) => o.chave === op)!;
  async function gerar() {
    setGerando(true);
    try {
      const l = await dados.criarLink({ vistoria_id: vistoriaId, tipo: escolha.tipo, papel: escolha.papel, dias });
      const ok = await copiar(urlDoLink(l.token));
      aviso(ok ? 'Link criado e copiado.' : 'Link criado.');
      aoGerar(l);
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setGerando(false);
    }
  }
  return (
    <section className="card pilha">
      <h2>Gerar link</h2>
      <div className="grade-opcoes">
        {OPCOES.map((o) => (
          <button key={o.chave} type="button" className="opcao-card" aria-pressed={op === o.chave} onClick={() => setOp(o.chave)}>
            <Icone nome={o.tipo === 'fotos' ? 'foto' : o.tipo === 'contestacao' ? 'contestacao' : 'caneta'} />
            <span><b>{o.titulo}</b><span className="suave mini">{o.texto}</span></span>
          </button>
        ))}
      </div>
      <div className="linha" style={{ gap: 14 }}>
        <label className="campo" style={{ flex: '1 1 220px' }}>
          <span>Validade: {dias} {dias === 1 ? 'dia' : 'dias'}</span>
          <input type="range" min={1} max={10} value={dias} onChange={(e) => setDias(Number(e.target.value))} style={{ minHeight: 0, padding: 0, border: 0, accentColor: 'var(--laranja)' }} />
          <span className="ajuda">De 1 a 10 dias. Depois disso o link para de abrir.</span>
        </label>
        <button className="btn btn-primario" disabled={gerando} onClick={gerar}><Icone nome="link" />{gerando ? 'Gerando…' : 'Gerar e copiar'}</button>
      </div>
    </section>
  );
}

function UrlLink({ l, destaque }: { l: LinkExterno; destaque?: boolean }) {
  const aviso = useAviso();
  const url = urlDoLink(l.token);
  const msg = encodeURIComponent(`Renova Vistoria · ${ROTULO_LINK[l.tipo]} da vistoria: ${url}`);
  return (
    <div className="link-url" style={destaque ? { background: '#fff', border: '1.5px solid var(--azul)' } : undefined}>
      <code>{url}</code>
      <button className="btn btn-p" onClick={async () => aviso((await copiar(url)) ? 'Link copiado.' : 'Não foi possível copiar.')}><Icone nome="copiar" tam={16} />Copiar</button>
      {destaque && <a className="btn btn-p so-cel" href={`https://wa.me/?text=${msg}`} target="_blank" rel="noreferrer"><Icone nome="whats" tam={16} />Enviar</a>}
    </div>
  );
}

function LinhaLink({ l, recarregar }: { l: LinkExterno; recarregar: () => void }) {
  const conta = useConta();
  const aviso = useAviso();
  const [refazer, setRefazer] = useState(false);
  const [dias, setDias] = useState(10);
  const [ocupado, setOcupado] = useState(false);
  const [reiniciar, setReiniciar] = useState(false);
  const [diasR, setDiasR] = useState(10);
  const [motivo, setMotivo] = useState('');
  const [confirma, setConfirma] = useState('');
  const [prazo, setPrazo] = useState<'prorrogar' | 'reabrir' | null>(null);
  const sit = situacaoLink(l);
  async function confirmarReinicio() {
    if (ocupado || confirma.trim().toUpperCase() !== 'REINICIAR') return;
    setOcupado(true);
    try {
      const r = await dados.reiniciarContestacao(l.id, diasR, motivo.trim());
      aviso(`Contestação reiniciada (${r.reinicios}ª vez). O mesmo link vale até ${dataHoraBr(r.expira_em)}.`);
      setReiniciar(false); setMotivo(''); setConfirma('');
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  const [rot, cor] = SITUACAO_LINK[sit];
  async function cancelar() {
    if (ocupado || !confirm('Cancelar este link? Quem tiver o endereço não vai mais conseguir abrir.')) return;
    setOcupado(true);
    try {
      await dados.cancelarLink(l.id);
      aviso('Link cancelado.');
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  async function confirmarRefazer() {
    if (ocupado) return; // segundo clique criaria mais um link (e cancelaria o recém-criado)
    setOcupado(true);
    try {
      const n = await dados.refazerLink(l.id, dias);
      const copiado = await copiar(urlDoLink(n.token));
      aviso(copiado ? 'Link antigo cancelado. O novo já foi copiado.' : 'Link antigo cancelado e o novo criado. Não deu para copiar: use o botão de copiar do link novo.', !copiado);
      setRefazer(false);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="link-linha pilha-p">
      <div className="linha-entre">
        <div className="linha" style={{ gap: 8 }}>
          <Icone nome={l.tipo === 'fotos' ? 'foto' : l.tipo === 'contestacao' ? 'contestacao' : 'caneta'} />
          <b>{ROTULO_LINK[l.tipo]} · {ROTULO_PAPEL[l.papel]}</b>
          <span className={`selo ${cor}`}>{rot}</span>
        </div>
        <span className="suave pequeno">
          {sit === 'ativo' ? `vale até ${dataHoraBr(l.expira_em)} (${prazoRestante(l.expira_em)})` : sit === 'cancelado' ? `cancelado em ${dataHoraBr(l.cancelado_em)}` : `expirou em ${dataHoraBr(l.expira_em)}`}
        </span>
      </div>
      <div className="suave pequeno">
        <Icone nome="olho" tam={14} /> {l.acessos} {l.acessos === 1 ? 'acesso' : 'acessos'}{l.ultimo_acesso ? ` · último em ${dataHoraBr(l.ultimo_acesso)}` : ''} · criado em {dataHoraBr(l.criado_em)}
      </div>
      {conta.gestor && (
        <div className="linha" style={{ gap: 6 }}>
          {sit === 'ativo' && <div className="cresce" style={{ minWidth: 200 }}><UrlLink l={l} /></div>}
          {sit === 'ativo' && <button className="btn btn-perigo btn-p" onClick={cancelar} disabled={ocupado}><Icone nome="cancelar" tam={16} />Cancelar</button>}
          <button className="btn btn-p" onClick={() => setRefazer(true)}><Icone nome="refazer" tam={16} />Refazer</button>
          {l.tipo === 'contestacao' && sit !== 'cancelado' && <button className="btn btn-p" onClick={() => setPrazo('prorrogar')} title="Renova ADM: estende o prazo sem apagar nada"><Icone nome="relogio" tam={16} />Dar mais prazo</button>}
          {l.tipo === 'contestacao' && sit !== 'ativo' && <button className="btn btn-p" onClick={() => setPrazo('reabrir')} title="Renova ADM: reabre o mesmo link (venceu ou foi enviado errado), sem apagar nada"><Icone nome="link" tam={16} />Reabrir link</button>}
          {conta.master && l.tipo === 'contestacao' && <button className="btn btn-p" onClick={() => setReiniciar(true)} title="Só ADM master: limpa e reabre este mesmo link"><Icone nome="refazer" tam={16} />Reiniciar contestação</button>}
        </div>
      )}
      {!!l.reaberturas && <div className="suave pequeno">Reiniciada pelo ADM master {l.reaberturas} {l.reaberturas === 1 ? 'vez' : 'vezes'}{l.reaberto_em ? ` · última em ${dataHoraBr(l.reaberto_em)}` : ''}</div>}
      {prazo && <ModalPrazo l={l} modo={prazo} aoFechar={() => setPrazo(null)} aoSalvar={() => { setPrazo(null); recarregar(); }} />}
      {reiniciar && (
        <Modal titulo="Reiniciar contestação" aoFechar={() => !ocupado && setReiniciar(false)}
          rodape={<><button className="btn" onClick={() => setReiniciar(false)} disabled={ocupado}>Voltar</button><button className="btn btn-perigo" onClick={confirmarReinicio} disabled={ocupado || confirma.trim().toUpperCase() !== 'REINICIAR'}>{ocupado ? 'Reiniciando…' : 'Limpar e reabrir'}</button></>}>
          <p style={{ margin: 0 }}>Só o ADM master faz isto, quantas vezes precisar. {ROTULO_PAPEL[l.papel]} volta a contestar do zero <b>pelo mesmo link</b> (o QR do laudo continua valendo):</p>
          <ul style={{ margin: '8px 0', paddingLeft: 18 }}>
            <li>os itens contestados e as respostas saem da tela; uma cópia fica guardada no histórico;</li>
            <li>o link reabre com o prazo abaixo, mesmo se estava vencido ou cancelado;</li>
            <li>vistoria encerrada volta para “em contestação”. Nenhum aviso de “liberada” é reenviado.</li>
          </ul>
          <label className="campo">
            <span>Novo prazo: {diasR} {diasR === 1 ? 'dia' : 'dias'}</span>
            <input type="range" min={1} max={30} value={diasR} onChange={(e) => setDiasR(Number(e.target.value))} style={{ minHeight: 0, padding: 0, border: 0, accentColor: 'var(--laranja)' }} />
          </label>
          <label className="campo"><span>Motivo (fica no histórico)</span><input className="entrada" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: inquilino pediu para refazer" /></label>
          <label className="campo"><span>Digite REINICIAR para confirmar</span><input className="entrada" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="off" /></label>
        </Modal>
      )}
      {refazer && (
        <Modal titulo="Refazer link" aoFechar={() => !ocupado && setRefazer(false)}
          rodape={<><button className="btn" onClick={() => setRefazer(false)} disabled={ocupado}>Voltar</button><button className="btn btn-primario" onClick={confirmarRefazer} disabled={ocupado}>{ocupado ? 'Criando…' : 'Cancelar o antigo e criar novo'}</button></>}>
          <p style={{ margin: 0 }}>O link atual {sit === 'ativo' ? 'para de funcionar' : 'continua fechado'} e um novo é criado para {ROTULO_PAPEL[l.papel].toLowerCase()} ({ROTULO_LINK[l.tipo].toLowerCase()}).</p>
          <label className="campo">
            <span>Validade do novo link: {dias} {dias === 1 ? 'dia' : 'dias'}</span>
            <input type="range" min={1} max={10} value={dias} onChange={(e) => setDias(Number(e.target.value))} style={{ minHeight: 0, padding: 0, border: 0, accentColor: 'var(--laranja)' }} />
          </label>
        </Modal>
      )}
    </div>
  );
}


export function PainelContestacoes({ rc }: { rc: RevisaoCompleta }) {
  const conta = useConta();
  // laudo de contestação: dá para gerar quando alguma contestação enviada já tem todos os itens respondidos
  const enviadas = rc.contestacoes.filter((c) => c.enviada_em && c.total > 0);
  const prontas = enviadas.filter((c) => c.respondidos >= c.total).length;
  return (
    <section className="card" style={{ marginTop: conta.gestor ? 0 : 14 }}>
      <h2 style={{ marginBottom: 6 }}>Contestações</h2>
      {rc.contestacoes.length > 0 && <LaudoContestacao vistoriaId={rc.resumo.id} gestor={conta.gestor} podeGerar={conta.gestor && prontas > 0} pendentes={enviadas.length - prontas} />}
      {!rc.contestacoes.length ? <div className="suave">Nenhuma contestação recebida.</div> : rc.contestacoes.map((c) => {
        const [rot, cor] = SIT_CONTESTACAO[c.situacao] ?? [c.situacao, ''];
        const corpo = (
          <>
            <div className="cresce">
              <div className="forte">{c.nome || 'Sem nome'} · {ROTULO_PAPEL[c.papel]}</div>
              <div className="suave pequeno">{c.enviada_em ? `Enviada em ${dataHoraBr(c.enviada_em)}` : 'Aberta · aguardando envio'}{c.total ? ` · ${c.respondidos} de ${c.total} itens respondidos` : ''}</div>
            </div>
            <span className={`selo ${cor}`}>{rot}</span>
            {conta.gestor && <Icone nome="avancar" />}
          </>
        );
        return conta.gestor
          ? <Link key={c.id} to={`/contestacoes/${c.id}`} className="link-linha linha" style={{ color: 'inherit', textDecoration: 'none' }}>{corpo}</Link>
          : <div key={c.id} className="link-linha linha">{corpo}</div>;
      })}
    </section>
  );
}

/** Prazo de contestação (Tiago, 04/11/2026): só Renova ADM (Master ou Administrativo) dá mais prazo ou reabre o link.
 *  Nada é apagado; quem fez e o motivo ficam no histórico (rv_master_acoes). */
function ModalPrazo({ l, modo, aoFechar, aoSalvar }: { l: LinkExterno; modo: 'prorrogar' | 'reabrir'; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [dias, setDias] = useState(5);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const base = modo === 'prorrogar' ? Math.max(Date.now(), +new Date(l.expira_em)) : Date.now();
  const nova = new Date(base + dias * 864e5).toISOString();
  async function salvar() {
    setOcupado(true);
    try {
      const { error } = await sb().rpc(modo === 'prorrogar' ? 'rv_link_prorrogar' : 'rv_link_reabrir', { p_link: l.id, p_dias: dias, p_motivo: motivo.trim() });
      if (error) throw new Error(/could not find the function|PGRST202/i.test(`${error.message} ${error.code}`) ? 'Falta rodar o SQL do prazo de contestação no banco.' : error.message);
      aviso(modo === 'prorrogar' ? `Prazo estendido até ${dataHoraBr(nova)}.` : `Link reaberto até ${dataHoraBr(nova)}.`);
      aoSalvar();
    } catch (e) { aviso(mensagemErro(e), true); } finally { setOcupado(false); }
  }
  return (
    <Modal titulo={modo === 'prorrogar' ? 'Dar mais prazo para contestar' : 'Reabrir o link de contestação'} aoFechar={() => !ocupado && aoFechar()} sujo={!!motivo}
      rodape={<><button className="btn" onClick={aoFechar} disabled={ocupado}>Voltar</button><button className="btn btn-primario" onClick={salvar} disabled={ocupado || motivo.trim().length < 3}>{ocupado ? 'Salvando…' : modo === 'prorrogar' ? 'Dar mais prazo' : 'Reabrir'}</button></>}>
      <p style={{ margin: 0 }}>{modo === 'prorrogar'
        ? <>Só a Renova ADM (Master ou Administrativo). O mesmo link continua valendo; nada do que já foi enviado é apagado.</>
        : <>Só a Renova ADM (Master ou Administrativo). Use quando o prazo venceu ou o link foi cancelado/enviado errado. O <b>mesmo</b> link volta a abrir; nada do que já foi enviado é apagado.</>}</p>
      <div className="linha" style={{ gap: 8, margin: '10px 0' }}>
        {[5, 10, 15].map((d) => <button key={d} type="button" className={`btn ${dias === d ? 'btn-primario' : ''}`} onClick={() => setDias(d)}>{modo === 'prorrogar' ? '+' : ''}{d} dias</button>)}
      </div>
      <p className="suave pequeno" style={{ margin: 0 }}>{sitTexto(l)} · passa a valer até <b>{dataHoraBr(nova)}</b></p>
      <label className="campo"><span>Motivo (fica no histórico)</span><input className="entrada" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} placeholder={modo === 'prorrogar' ? 'Ex.: inquilino viajando, pediu mais tempo' : 'Ex.: link foi enviado para o contato errado'} /></label>
    </Modal>
  );
}
const sitTexto = (l: LinkExterno) => { const s = situacaoLink(l); return s === 'ativo' ? `Hoje vale até ${dataHoraBr(l.expira_em)}` : s === 'cancelado' ? `Cancelado em ${dataHoraBr(l.cancelado_em)}` : `Venceu em ${dataHoraBr(l.expira_em)}`; };
