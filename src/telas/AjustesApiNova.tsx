// Ajustes → API da Nova: chaves de API para sistemas de terceiros (CRM, ERP da imobiliária…), com
// limite por dia e permissões por rota, e o uso dos últimos 30 dias (só metadados). Docs: docs/API_NOVA.md.
import { useState } from 'react';
import {
  type ChaveApi, type ChaveCriada, criarChave, type Escopo, ESCOPOS, LIMITE_PADRAO, listarChaves, revogarChave, ROTULO_ESCOPO, ROTULO_ROTA,
  URL_BASE_API, usoApi, type UsoApi,
} from '../dados/apiNova';
import { Icone } from '../ui/Icone';
import { Carregando, copiar, Erro, Modal, useAviso, useCarregar } from '../ui/comum';
import { dataBr, dataHoraBr, mensagemErro } from '../util';

const numero = (n: number) => n.toLocaleString('pt-BR');
const segundos = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`);

export default function AjustesApiNova() {
  const aviso = useAviso();
  const chaves = useCarregar(() => listarChaves(), []);
  const uso = useCarregar(() => usoApi(30), []);
  const [criando, setCriando] = useState(false);
  const [criada, setCriada] = useState<ChaveCriada | null>(null);
  const [revogando, setRevogando] = useState<ChaveApi | null>(null);

  function recarregar() {
    chaves.recarregar();
    uso.recarregar();
  }

  async function confirmarRevogar(c: ChaveApi) {
    try {
      await revogarChave(c.id);
      aviso(`Chave “${c.nome}” revogada. Ela para de funcionar na hora.`);
      setRevogando(null);
      recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    }
  }

  return (
    <section className="card pilha" style={{ maxWidth: 980 }}>
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="chave" /></span>
        <div className="cresce">
          <h2>API da Nova</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Deixa o sistema de um parceiro usar a Nova — corrigir e descrever itens, comparar saída × entrada e ler laudos no
            padrão Renova. Cada parceiro recebe a sua chave, com limite de chamadas por dia e só as permissões de que precisa.
            A chave é usada <b>só no servidor do parceiro</b>, nunca em site ou aplicativo.
          </p>
        </div>
        <button className="btn btn-primario" onClick={() => setCriando(true)}><Icone nome="mais_" />Nova chave</button>
      </div>

      <div className="aviso aviso-info">
        <Icone nome="info" />
        <span>
          Endereço da API: <code style={{ wordBreak: 'break-all' }}>{URL_BASE_API}</code>{' '}
          <button className="btn btn-p btn-fantasma" onClick={async () => aviso((await copiar(URL_BASE_API)) ? 'Endereço copiado.' : 'Não deu para copiar.', false)}>
            <Icone nome="copiar" tam={14} />Copiar
          </button>
          <br />Guarde só o que precisa: a API não grava textos, fotos nem PDFs — apenas rota, horário, tempo e tokens de cada chamada.
        </span>
      </div>

      <h3 style={{ margin: '6px 0 0' }}>Chaves</h3>
      {chaves.erro ? <Erro erro={chaves.erro} tentar={chaves.recarregar} /> : !chaves.dados ? <Carregando /> : chaves.dados.length === 0 ? (
        <p className="suave" style={{ margin: 0 }}>Nenhuma chave ainda. Crie uma para cada sistema que vai usar a API.</p>
      ) : (
        <div className="card-tabela" style={{ padding: 0 }}>
          <table className="tabela">
            <thead>
              <tr><th>Nome</th><th>Chave</th><th>Permissões</th><th>Hoje</th><th>30 dias</th><th>Último uso</th><th /></tr>
            </thead>
            <tbody>
              {chaves.dados.map((c) => (
                <tr key={c.id} style={c.ativa ? undefined : { opacity: 0.6 }}>
                  <td>
                    <b>{c.nome}</b>
                    <div className="suave" style={{ fontSize: '0.8rem' }}>Criada em {dataBr(c.criada_em)}{c.criada_por ? ` por ${c.criada_por}` : ''}</div>
                  </td>
                  <td>
                    <code>{c.prefixo}…</code>
                    <div style={{ marginTop: 4 }}>
                      {c.ativa ? <span className="selo selo-verde">Ativa</span> : <span className="selo selo-vermelho">Revogada {c.revogada_em ? dataBr(c.revogada_em) : ''}</span>}
                    </div>
                  </td>
                  <td style={{ fontSize: '0.84rem' }}>{c.escopos.map((e) => ROTULO_ESCOPO[e] ?? e).join(', ')}</td>
                  <td>{numero(c.usos_hoje)} <span className="suave">/ {numero(c.limite_dia)}</span></td>
                  <td>{numero(c.usos_30d)}</td>
                  <td style={{ fontSize: '0.84rem' }}>{c.ultimo_uso ? dataHoraBr(c.ultimo_uso) : '—'}</td>
                  <td>{c.ativa && <button className="btn btn-p btn-perigo" onClick={() => setRevogando(c)}><Icone nome="cancelar" tam={14} />Revogar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 style={{ margin: '6px 0 0' }}>Uso nos últimos 30 dias</h3>
      {uso.erro ? <Erro erro={uso.erro} tentar={uso.recarregar} /> : !uso.dados ? <Carregando /> : <PainelUso uso={uso.dados} />}

      {criando && <ModalCriar aoFechar={() => setCriando(false)} aoCriar={(c) => { setCriando(false); setCriada(c); recarregar(); }} />}
      {criada && <ModalChaveCriada chave={criada} aoFechar={() => setCriada(null)} />}
      {revogando && (
        <Modal
          titulo="Revogar chave"
          aoFechar={() => setRevogando(null)}
          rodape={<>
            <button className="btn" onClick={() => setRevogando(null)}>Cancelar</button>
            <button className="btn btn-perigo" onClick={() => confirmarRevogar(revogando)}><Icone nome="cancelar" />Revogar agora</button>
          </>}
        >
          <p style={{ margin: 0 }}>
            A chave <b>{revogando.nome}</b> (<code>{revogando.prefixo}…</code>) para de funcionar na hora e não pode ser reativada.
            O sistema que usa essa chave vai receber erro 401 até receber uma chave nova. O histórico de uso continua guardado.
          </p>
        </Modal>
      )}
    </section>
  );
}

function PainelUso({ uso }: { uso: UsoApi }) {
  const total = uso.por_dia.reduce((s, d) => s + d.chamadas, 0);
  const erros = uso.por_dia.reduce((s, d) => s + d.erros, 0);
  const tokens = uso.por_dia.reduce((s, d) => s + d.tokens_entrada + d.tokens_saida, 0);
  const maior = Math.max(1, ...uso.por_dia.map((d) => d.chamadas));
  if (!total) return <p className="suave" style={{ margin: 0 }}>Nenhuma chamada nos últimos 30 dias.</p>;
  return (
    <div className="pilha">
      <div className="linha" style={{ gap: 18 }}>
        <span><b style={{ fontSize: '1.3rem' }}>{numero(total)}</b> <span className="suave">chamadas</span></span>
        <span><b style={{ fontSize: '1.3rem' }}>{numero(erros)}</b> <span className="suave">com erro</span></span>
        <span><b style={{ fontSize: '1.3rem' }}>{numero(Math.round(tokens / 1000))} mil</b> <span className="suave">tokens de IA</span></span>
      </div>
      <div role="img" aria-label={`Chamadas por dia nos últimos ${uso.dias} dias`} style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 90, padding: '4px 0', borderBottom: '1px solid var(--borda)' }}>
        {uso.por_dia.map((d) => (
          <div
            key={d.dia}
            title={`${dataBr(d.dia)}: ${numero(d.chamadas)} chamadas${d.erros ? `, ${d.erros} com erro` : ''}`}
            style={{ flex: 1, minWidth: 3, height: `${Math.max(d.chamadas ? 4 : 0, (d.chamadas / maior) * 100)}%`, background: d.erros ? 'var(--laranja)' : 'var(--azul)', borderRadius: '3px 3px 0 0' }}
          />
        ))}
      </div>
      <div className="linha-entre suave" style={{ fontSize: '0.78rem', marginTop: -6 }}><span>{dataBr(uso.desde)}</span><span>hoje</span></div>
      {uso.por_rota.length > 0 && (
        <div className="card-tabela" style={{ padding: 0 }}>
          <table className="tabela">
            <thead><tr><th>Rota</th><th>Chamadas</th><th>Erros</th><th>Tempo médio</th><th>Tokens (entrada / saída)</th></tr></thead>
            <tbody>
              {uso.por_rota.map((r) => (
                <tr key={r.rota}>
                  <td>{ROTULO_ROTA[r.rota] ?? r.rota}</td>
                  <td>{numero(r.chamadas)}</td>
                  <td>{numero(r.erros)}</td>
                  <td>{segundos(r.ms_medio)}</td>
                  <td>{numero(r.tokens_entrada)} / {numero(r.tokens_saida)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ModalCriar({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (c: ChaveCriada) => void }) {
  const [nome, setNome] = useState('');
  const [limite, setLimite] = useState(String(LIMITE_PADRAO));
  const [escopos, setEscopos] = useState<Escopo[]>(['corrigir', 'descrever', 'comparar', 'conhecimento']);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  function alternar(e: Escopo, ligado: boolean) {
    setEscopos((atual) => (ligado ? [...new Set([...atual, e])] : atual.filter((x) => x !== e)));
  }

  async function criar() {
    setEnviando(true);
    setErro('');
    try {
      aoCriar(await criarChave(nome, Number(limite), escopos));
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo="Nova chave da API"
      aoFechar={aoFechar}
      sujo={!!nome.trim()}
      largura={560}
      rodape={<>
        <button className="btn" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-primario" disabled={enviando || !nome.trim() || !escopos.length} onClick={criar}><Icone nome="chave" />{enviando ? 'Criando…' : 'Criar chave'}</button>
      </>}
    >
      <div className="pilha">
        <label className="campo">
          <span>Nome (quem vai usar)</span>
          <input className="entrada" value={nome} maxLength={80} placeholder="Ex.: CRM da Imobiliária Exemplo" onChange={(e) => setNome(e.target.value)} autoFocus />
        </label>
        <label className="campo">
          <span>Limite de chamadas de IA por dia</span>
          <input className="entrada" type="number" min={1} max={100000} value={limite} onChange={(e) => setLimite(e.target.value)} />
          <span className="ajuda">Conta só as rotas que usam a IA; renova à meia-noite (Brasília). Também há um teto de 30 por minuto.</span>
        </label>
        <div className="campo">
          <span>Permissões</span>
          {ESCOPOS.map((e) => (
            <label key={e.id} className="linha" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <input type="checkbox" checked={escopos.includes(e.id)} onChange={(ev) => alternar(e.id, ev.target.checked)} style={{ marginTop: 3 }} />
              <span><b>{e.rotulo}</b> <span className="suave">— {e.ajuda}</span></span>
            </label>
          ))}
        </div>
        {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
      </div>
    </Modal>
  );
}

function ModalChaveCriada({ chave, aoFechar }: { chave: ChaveCriada; aoFechar: () => void }) {
  const aviso = useAviso();
  const [copiada, setCopiada] = useState(false);
  return (
    <Modal
      titulo="Chave criada"
      aoFechar={aoFechar}
      fixo
      largura={600}
      rodape={<button className="btn btn-primario" onClick={aoFechar}><Icone nome="ok" />{copiada ? 'Já guardei a chave' : 'Fechar'}</button>}
    >
      <div className="pilha">
        <div className="aviso">
          <Icone nome="alerta" />
          <span><b>Copie agora: esta é a única vez que a chave aparece.</b> A Renova guarda só uma impressão digital dela; se perder, revogue e crie outra.</span>
        </div>
        <div className="campo">
          <span>Chave de “{chave.nome}”</span>
          <div className="linha" style={{ flexWrap: 'nowrap' }}>
            <input className="entrada cresce" readOnly value={chave.chave} onFocus={(e) => e.target.select()} style={{ fontFamily: 'ui-monospace, monospace' }} />
            <button
              className="btn btn-marinho"
              onClick={async () => {
                const ok = await copiar(chave.chave);
                setCopiada(ok);
                aviso(ok ? 'Chave copiada.' : 'Não deu para copiar: selecione e copie à mão.', !ok);
              }}
            >
              <Icone nome="copiar" />Copiar
            </button>
          </div>
        </div>
        <p className="suave" style={{ margin: 0, fontSize: '0.88rem' }}>
          Mande ao programador por um canal seguro. Ela vai no cabeçalho <code>Authorization: Bearer {chave.prefixo}…</code> e deve ficar
          só no servidor do parceiro (variável de ambiente), nunca no código de um site ou aplicativo.
          Limite: {numero(chave.limite_dia)} chamadas de IA por dia · Permissões: {chave.escopos.map((e) => ROTULO_ESCOPO[e] ?? e).join(', ')}.
        </p>
      </div>
    </Modal>
  );
}
