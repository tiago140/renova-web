import { useState } from 'react';
import { dados } from '../dados';
import { Topo } from '../ui/Layout';
import { irNoPortal, noPortal, usePodeNoPortal } from '../ui/portal';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, useAviso, useCarregar } from '../ui/comum';
import { mensagemErro, semAcento } from '../util';
import type { AtribuicaoCfg, EquipeRegioes, ModoAtribuicao } from '../dados/tipos';
import AjustesApiNova from './AjustesApiNova';
import AjustesAssinaturas from './AjustesAssinaturas';
import AjustesSeguranca from './Seguranca';
import AjustesCustoIa from './AjustesCustoIa';
import AjustesLicoesNova from './AjustesLicoesNova';
import AjustesAutonomiaNova from './AjustesAutonomiaNova';
import AjustesSombraNova from './AjustesSombraNova';
import { RelatorioDatasLaudo } from './DataLaudo';
import { RegistroAlteracoes } from './RegistroAlteracoes';
import { useConta } from '../conta';

export default function Ajustes() {
  const aviso = useAviso();
  const conta = useConta();
  const cfgPortal = usePodeNoPortal('config');
  const cadPortal = usePodeNoPortal('cadastros');
  const a = useCarregar(() => dados.ajustes(), []);
  const [salvando, setSalvando] = useState(false);

  async function trocar(v: boolean) {
    setSalvando(true);
    try {
      await dados.salvarAjustes({ liberacao_automatica: v });
      aviso(v ? 'Liberação automática ligada.' : 'Liberação automática desligada.');
      a.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <Topo titulo={noPortal ? 'Configurações' : 'Ajustes'} sub="Vistorias e IA: regras que valem para todas as vistorias" />
      {noPortal && (
        // Configurações única do portal: as outras duas seções são telas do portal.
        <div className="segmento" role="group" aria-label="Seção" style={{ marginBottom: 12 }}>
          {cfgPortal && <button aria-pressed={false} onClick={() => irNoPortal('config')}>Financeiro e integrações</button>}
          <button aria-pressed>Vistorias e IA</button>
          {cadPortal && <button aria-pressed={false} onClick={() => irNoPortal('cadastros')}>Cadastros e acessos</button>}
        </div>
      )}
      <FalhaAtualizar erro={a.erro} dados={a.dados} tentar={a.recarregar} />
      {a.erro && !a.dados ? <Erro erro={a.erro} tentar={a.recarregar} /> : !a.dados ? <Carregando /> : (
        a.dados.liberacao_imobs ? (
          <LiberacaoPorImob ligadas={a.dados.liberacao_imobs} todas={a.dados.liberacao_automatica} trocarTodas={trocar} salvandoTodas={salvando} aoSalvar={a.recarregar} />
        ) : (
          <section className="card pilha" style={{ maxWidth: 720 }}>
            <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
              <span className="icone-ia"><Icone nome="ia" /></span>
              <div className="cresce">
                <h2>Liberação automática pela IA</h2>
                <p className="suave" style={{ margin: '6px 0 0' }}>
                  Quando a IA termina de revisar uma vistoria e não sobra apontamento <b>alto</b> em aberto, sugestão de texto
                  esperando decisão nem pedido para refazer, a vistoria é liberada sozinha e aparece como
                  <b> “Liberada pela IA”</b>. Apontamentos baixos e médios não seguram mais (25/11/2026). Com apontamento
                  alto, ela continua esperando um revisor.
                </p>
              </div>
              <label className="chave-liga" aria-label="Liberação automática pela IA">
                <input type="checkbox" checked={a.dados.liberacao_automatica} disabled={salvando} onChange={(e) => trocar(e.target.checked)} />
                <span />
              </label>
            </div>
            <div className={`aviso ${a.dados.liberacao_automatica ? 'aviso-ok' : ''}`}>
              <Icone nome={a.dados.liberacao_automatica ? 'ok' : 'info'} />
              <span>{a.dados.liberacao_automatica ? 'Ligada: vistorias sem pendência são liberadas pela IA.' : 'Desligada: toda vistoria espera um revisor tocar em Liberar.'}</span>
            </div>
          </section>
        )
      )}
      {a.dados && (
        <>
          <div style={{ height: 16 }} />
          <div id="medidores" style={{ scrollMarginTop: 12 }}>
            <MedidoresNoInicio ligado={a.dados.medidores_no_inicio !== false} aoSalvar={a.recarregar} />
          </div>
        </>
      )}
      {conta.master && (
        <>
          <div style={{ height: 16 }} />
          {/* âncora para /ajustes?secao=datas-laudo */}
          <div id="datas-laudo" style={{ scrollMarginTop: 12 }}><RelatorioDatasLaudo /></div>
          <div style={{ height: 16 }} />
          <div id="registro-alteracoes" style={{ scrollMarginTop: 12 }}><RegistroAlteracoes /></div>
        </>
      )}
      <div style={{ height: 16 }} />
      {/* âncora do menu "Relatórios › Custo da IA" (/ajustes?secao=custo-ia) */}
      <div id="seguranca" style={{ scrollMarginTop: 12 }}><AjustesSeguranca /></div>
      <div id="assinaturas" style={{ scrollMarginTop: 12 }}><AjustesAssinaturas /></div>
      <div id="custo-ia" style={{ scrollMarginTop: 12 }}><AjustesCustoIa /></div>
      <div style={{ height: 16 }} />
      <div id="autonomia-nova" style={{ scrollMarginTop: 12 }}><AjustesAutonomiaNova /></div>
      <div style={{ height: 16 }} />
      <div id="sombra-nova" style={{ scrollMarginTop: 12 }}><AjustesSombraNova /></div>
      <div style={{ height: 16 }} />
      <div id="licoes-nova" style={{ scrollMarginTop: 12 }}><AjustesLicoesNova /></div>
      <div style={{ height: 16 }} />
      <div id="regioes" style={{ scrollMarginTop: 12 }}><AjustesRegioes /></div>
      <div style={{ height: 16 }} />
      <AjustesAtribuicao />
      <div style={{ height: 16 }} />
      <AjustesApiNova />
    </>
  );
}

/** App: medidores antes dos ambientes (opção; padrão ligado). O app lê em rv_app_perfil quando abre a agenda. */
function MedidoresNoInicio({ ligado, aoSalvar }: { ligado: boolean; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [salvando, setSalvando] = useState(false);
  async function trocar(v: boolean) {
    setSalvando(true);
    try {
      await dados.salvarAjustes({ medidores_no_inicio: v });
      aviso(v ? 'Medidores no início: ligado.' : 'Medidores no início: desligado. Os ambientes abrem logo.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <section className="card pilha" style={{ maxWidth: 720 }}>
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="camera" /></span>
        <div className="cresce">
          <h2>Medidores no início da vistoria</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            No app, o vistoriador começa pelos medidores (2 fotos, o nº e a leitura de cada, ou “Não possui” / “Sem
            acesso” com o motivo) e só depois os ambientes abrem. Desligado, os ambientes abrem logo; os medidores
            continuam obrigatórios para enviar a vistoria.
          </p>
        </div>
        <label className="chave-liga" aria-label="Medidores no início da vistoria">
          <input type="checkbox" checked={ligado} disabled={salvando} onChange={(e) => trocar(e.target.checked)} />
          <span />
        </label>
      </div>
      <div className={`aviso ${ligado ? 'aviso-ok' : ''}`}>
        <Icone nome={ligado ? 'ok' : 'info'} />
        <span>{ligado ? 'Ligado: os ambientes abrem depois dos medidores.' : 'Desligado: os medidores ficam para o fim (antes de enviar).'}
          {' '}Vale no celular na próxima vez que o vistoriador abrir a agenda com internet.</span>
      </div>
    </section>
  );
}

/**
 * Liberação automática pela IA, desligada por padrão e ligada por imobiliária (rv_liberacao_auto_imobs_definir).
 * "Todas as imobiliárias" é o interruptor geral antigo (rv_ajustes.liberacao_automatica).
 */
function LiberacaoPorImob({ ligadas, todas, trocarTodas, salvandoTodas, aoSalvar }: { ligadas: { id: string; nome: string }[]; todas: boolean; trocarTodas: (v: boolean) => void; salvandoTodas: boolean; aoSalvar: () => void }) {
  const aviso = useAviso();
  const imobs = useCarregar(() => dados.imobiliarias(), []);
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState('');
  const marcadas = new Set(ligadas.map((i) => i.id));
  async function trocar(id: string, liga: boolean) {
    const n = new Set(marcadas);
    if (liga) n.add(id); else n.delete(id);
    setSalvando(true);
    try {
      await dados.definirLiberacaoImobs([...n]);
      const nome = imobs.dados?.find((i) => i.id === id)?.nome ?? 'a imobiliária';
      aviso(liga ? `Liberação pela IA ligada para ${nome}.` : `Liberação pela IA desligada para ${nome}.`);
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  const t = semAcento(filtro.trim());
  const lista = (imobs.dados ?? []).filter((i) => !t || semAcento(i.nome).includes(t))
    .sort((x, y) => Number(marcadas.has(y.id)) - Number(marcadas.has(x.id)) || x.nome.localeCompare(y.nome));
  return (
    <section className="card pilha" style={{ maxWidth: 720 }}>
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="ia" /></span>
        <div className="cresce">
          <h2>Liberação automática pela IA</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Nas imobiliárias ligadas, quando a IA termina de revisar e não sobra apontamento <b>alto</b> em aberto, sugestão de
            texto esperando decisão nem pedido para refazer, a vistoria é liberada sozinha e aparece como
            <b> “Liberada pela IA”</b>. Apontamentos baixos e médios não seguram mais (25/11/2026). Nas outras, toda vistoria
            espera um revisor tocar em Liberar.
          </p>
        </div>
      </div>
      <div className={`aviso ${todas || marcadas.size ? 'aviso-ok' : ''}`}>
        <Icone nome={todas || marcadas.size ? 'ok' : 'info'} />
        <span>{todas ? 'Ligada para todas as imobiliárias.' : marcadas.size ? `Ligada para ${marcadas.size} ${marcadas.size === 1 ? 'imobiliária' : 'imobiliárias'}.` : 'Desligada para todas: toda vistoria espera um revisor.'}</span>
      </div>
      {todas && (
        <label className="linha pequeno" style={{ gap: 8 }}>
          <input type="checkbox" checked disabled={salvandoTodas} onChange={(e) => trocarTodas(e.target.checked)} />
          Todas as imobiliárias (desmarque para escolher uma a uma)
        </label>
      )}
      {!todas && (
        imobs.erro && !imobs.dados ? <Erro erro={imobs.erro} tentar={imobs.recarregar} /> : !imobs.dados ? <Carregando /> : (
          <>
            {imobs.dados.length > 8 && (
              <div className="busca" style={{ maxWidth: 360 }}>
                <Icone nome="busca" />
                <input className="entrada" placeholder="Filtrar imobiliárias" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar imobiliárias" />
              </div>
            )}
            <div className="lib-imobs" role="group" aria-label="Imobiliárias com liberação automática">
              {lista.map((i) => (
                <label key={i.id} className="linha pequeno" style={{ gap: 8 }}>
                  <input type="checkbox" checked={marcadas.has(i.id)} disabled={salvando} onChange={(e) => trocar(i.id, e.target.checked)} />
                  <span className="cresce">{i.nome}</span>
                  {marcadas.has(i.id) && <span className="selo selo-verde">IA libera</span>}
                </label>
              ))}
              {!lista.length && <div className="suave pequeno">Nenhuma imobiliária com esse nome.</div>}
            </div>
          </>
        )
      )}
    </section>
  );
}

const MODOS: { v: ModoAtribuicao; titulo: string; texto: string }[] = [
  { v: 'automatica', titulo: 'Automática', texto: 'O sistema escolhe e já manda para o app do vistoriador.' },
  { v: 'sugerida', titulo: 'Sugerida', texto: 'O sistema sugere; a equipe aprova com um toque na Agenda.' },
  { v: 'manual', titulo: 'Manual', texto: 'Ninguém é escolhido sozinho; a equipe atribui na Agenda.' },
];
const CRITERIOS: { v: string; rotulo: string }[] = [
  { v: 'regiao', rotulo: 'Mesma região' },
  { v: 'carga', rotulo: 'Menos vistorias no dia/semana' },
  { v: 'horario', rotulo: 'Livre no horário' },
  { v: 'historico', rotulo: 'Já atendeu a imobiliária' },
  { v: 'qualidade', rotulo: 'Nota de qualidade' },
];

/**
 * Número inteiro entre min e max, salvo ao sair do campo. Vazio, fora da faixa ou quebrado volta ao valor salvo
 * com aviso (Number('') = 0 gravava "0 por dia" e parava a atribuição automática).
 */
function CampoNumero({ valor, min, max, rotulo, salvar, desligado, largura = 70 }: { valor: number; min: number; max: number; rotulo: string; salvar: (n: number) => void; desligado?: boolean; largura?: number }) {
  const aviso = useAviso();
  return (
    <input key={valor} className="entrada" type="number" inputMode="numeric" min={min} max={max} step={1} style={{ width: largura }} defaultValue={valor} disabled={desligado} aria-label={rotulo}
      onBlur={(e) => {
        const t = e.target.value.trim();
        const n = Number(t);
        if (t !== '' && Number.isInteger(n) && n >= min && n <= max) {
          if (n !== valor) salvar(n);
          return;
        }
        e.target.value = String(valor);
        aviso(`${rotulo}: use um número inteiro de ${min} a ${max}. Ficou o valor anterior (${valor}).`, true);
      }} />
  );
}

/** Atribuição automática de vistoriador (rv_ajustes 'atribuicao'). */
function AjustesAtribuicao() {
  const aviso = useAviso();
  const c = useCarregar(() => dados.atribuicaoConfig(), []);
  const [salvando, setSalvando] = useState(false);

  async function salvar(p: Partial<AtribuicaoCfg>, msg: string) {
    setSalvando(true);
    try {
      await dados.salvarAtribuicao(p);
      aviso(msg);
      c.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  if (c.erro && !c.dados) return <Erro erro={c.erro} tentar={c.recarregar} />;
  if (!c.dados) return <Carregando />;
  const cfg = c.dados;
  const crits = new Set(cfg.criterio.split('+').map((x) => x.trim()).filter(Boolean));
  const modo: ModoAtribuicao = cfg.ativa ? cfg.modo : 'manual';
  const trocarCriterio = (v: string, liga: boolean) => {
    const n = new Set(crits);
    if (liga) n.add(v); else n.delete(v);
    if (!n.size) return aviso('Deixe pelo menos um critério.', true);
    salvar({ criterio: CRITERIOS.map((x) => x.v).filter((x) => n.has(x)).join('+') }, 'Critérios salvos.');
  };
  return (
    <section className="card pilha" style={{ maxWidth: 720 }}>
      <FalhaAtualizar erro={c.erro} dados={c.dados} tentar={c.recarregar} />
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="pessoas" /></span>
        <div className="cresce">
          <h2>Atribuição de vistoriador</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Pedidos novos (painel, imobiliária, rescisão e API) recebem o vistoriador conforme o modo abaixo. A equipe é avisada
            no sino e em Operação; o vistoriador recebe a vistoria no app com o selo <b>“Novo”</b>.
          </p>
        </div>
      </div>
      <div className="segmento" role="group" aria-label="Modo da atribuição">
        {MODOS.map((m) => (
          <button key={m.v} aria-pressed={modo === m.v} disabled={salvando}
            onClick={() => salvar(m.v === 'manual' ? { ativa: false, modo: 'manual' } : { ativa: true, modo: m.v }, `Atribuição: ${m.titulo.toLowerCase()}.`)}>
            {m.titulo}
          </button>
        ))}
      </div>
      <div className="suave pequeno">{MODOS.find((m) => m.v === modo)?.texto}</div>
      {modo !== 'manual' && (
        <div className="pilha" style={{ gap: 6 }}>
          <div className="forte pequeno">Critérios</div>
          {CRITERIOS.map((x) => (
            <label key={x.v} className="linha pequeno" style={{ gap: 8 }}>
              <input type="checkbox" checked={crits.has(x.v)} disabled={salvando} onChange={(e) => trocarCriterio(x.v, e.target.checked)} />
              {x.rotulo}
            </label>
          ))}
          <label className="linha pequeno" style={{ gap: 8 }}>
            <input type="checkbox" checked={cfg.aceitar_sem_regiao} disabled={salvando}
              onChange={(e) => salvar({ aceitar_sem_regiao: e.target.checked }, 'Ajuste salvo.')} />
            Atribuir também a quem não tem região cadastrada (senão vira só sugestão)
          </label>
          <label className="linha pequeno" style={{ gap: 8 }}>
            <input type="checkbox" checked={cfg.aplicar_em_portal} disabled={salvando}
              onChange={(e) => salvar({ aplicar_em_portal: e.target.checked }, 'Ajuste salvo.')} />
            Aplicar também aos agendamentos do painel antigo
          </label>
          <div className="linha pequeno" style={{ gap: 8 }}>
            Máximo por vistoriador:
            <CampoNumero valor={cfg.max_por_dia} min={Math.max(1, cfg.max_por_periodo)} max={30} rotulo="Máximo por dia" desligado={salvando}
              salvar={(n) => salvar({ max_por_dia: n }, 'Limite salvo.')} /> por dia,
            <CampoNumero valor={cfg.max_por_periodo} min={1} max={Math.min(15, cfg.max_por_dia)} rotulo="Máximo por período" desligado={salvando}
              salvar={(n) => salvar({ max_por_periodo: n }, 'Limite salvo.')} /> por período
          </div>
        </div>
      )}
      <label className="linha pequeno" style={{ gap: 8 }}>
        <input type="checkbox" checked={cfg.notificar_equipe} disabled={salvando}
          onChange={(e) => salvar({ notificar_equipe: e.target.checked }, 'Ajuste salvo.')} />
        Avisar a equipe no sino do portal a cada pedido novo
      </label>
      <label className="linha pequeno" style={{ gap: 8 }}>
        <input type="checkbox" checked={cfg.notificar_imob} disabled={salvando}
          onChange={(e) => salvar({ notificar_imob: e.target.checked }, 'Ajuste salvo.')} />
        Confirmar para a imobiliária quando o vistoriador for definido
      </label>
      <label className="linha pequeno" style={{ gap: 8 }}>
        <input type="checkbox" checked={cfg.exigir_aceite} disabled={salvando}
          onChange={(e) => salvar({ exigir_aceite: e.target.checked }, e.target.checked ? 'O vistoriador precisa aceitar no app.' : 'Vistoria entra direto na agenda do vistoriador.')} />
        Exigir aceite do vistoriador (ele aceita ou recusa a vistoria no app; recusada volta para a Agenda com aviso)
      </label>
      {cfg.exigir_aceite && (
        <div className="linha pequeno" style={{ gap: 8, paddingLeft: 24 }}>
          Prazo para responder:
          <CampoNumero valor={cfg.prazo_aceite_min} min={10} max={2880} rotulo="Prazo para aceitar (minutos)" largura={80} desligado={salvando}
            salvar={(n) => salvar({ prazo_aceite_min: n }, 'Prazo salvo.')} /> min.
          <span className="suave">Vencido: a equipe é avisada{modo === 'automatica' ? ' e o sistema oferece ao próximo vistoriador' : ''}.</span>
        </div>
      )}
      {cfg.fila_email_ok === false && (
        <div className="aviso pequeno">
          <Icone nome="alerta" />
          <span>A fila de e-mails do portal está com erro (permissão de envio do Gmail). Enquanto isso a imobiliária acompanha
            o pedido pela própria Agenda do painel; nenhum e-mail é gerado.</span>
        </div>
      )}
    </section>
  );
}

/**
 * Vistoriadores por região (rv_equipe_regioes / rv_definir_regioes_vistoriador). O vistoriador pode atender mais de uma
 * região. A lotação de cada horário de vistoria acompanhada, por região da agenda, é vistoriadores − folga (padrão 1);
 * região sem vistoriador trava a agenda e pede para falar com o administrador da Renova.
 */
function AjustesRegioes() {
  const aviso = useAviso();
  const e = useCarregar(() => dados.equipeRegioes(), []);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string[]>>({});

  async function trocar(email: string, atuais: string[], r: string, liga: boolean) {
    const novas = liga ? [...atuais, r] : atuais.filter((x) => x !== r);
    setLocal((l) => ({ ...l, [email]: novas }));
    setSalvando(email);
    try {
      await dados.definirRegioesVistoriador(email, novas);
      e.recarregar();
    } catch (err) {
      setLocal((l) => { const n = { ...l }; delete n[email]; return n; });
      aviso(mensagemErro(err), true);
    } finally {
      setSalvando(null);
    }
  }

  if (e.erro && !e.dados) return <Erro erro={e.erro} tentar={e.recarregar} />;
  if (!e.dados) return <Carregando />;
  const d: EquipeRegioes = e.dados;
  const regioesDe = (v: EquipeRegioes['vistoriadores'][number]) => local[v.email] ?? v.regioes;
  const semRegiao = d.vistoriadores.filter((v) => !regioesDe(v).length);
  return (
    <section className="card pilha" style={{ maxWidth: 920 }}>
      <FalhaAtualizar erro={e.erro} dados={e.dados} tentar={e.recarregar} />
      <div className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="icone-ia"><Icone nome="mapa" /></span>
        <div className="cresce">
          <h2>Vistoriadores por região</h2>
          <p className="suave" style={{ margin: '6px 0 0' }}>
            Marque as regiões que cada vistoriador atende (pode ser mais de uma). A agenda aceita, em cada horário de vistoria
            acompanhada, o número de vistoriadores da região menos {d.folga} de folga: com 6 em Piracicaba, até 5 no mesmo horário.
            Quem atende duas regiões conta nas duas. Região sem vistoriador trava a agenda com o aviso para falar com o
            administrador da Renova. A atribuição automática usa as mesmas regiões.
          </p>
        </div>
      </div>

      <div className="reg-lotacao" role="list" aria-label="Lotação por região">
        {d.regioes.map((r) => (
          <div key={r.grupo} role="listitem" className={`reg-lot${r.limite === 0 ? ' trava' : ''}`}>
            <span className="reg-lot-nome">{r.rotulo}</span>
            <b>{r.limite === 0 ? 'Agenda travada' : `até ${r.limite} por horário`}</b>
            <span className="suave pequeno">{r.vistoriadores === 1 ? '1 vistoriador' : `${r.vistoriadores} vistoriadores`}{r.vistoriadores === 1 ? ' (sem folga)' : ''}</span>
          </div>
        ))}
      </div>

      {semRegiao.length > 0 && (
        <div className="aviso pequeno">
          <Icone nome="alerta" />
          <span><b>{semRegiao.length === 1 ? '1 vistoriador sem região' : `${semRegiao.length} vistoriadores sem região`}</b>: não contam na lotação da agenda. Marque a região de cada um abaixo.</span>
        </div>
      )}
      {!d.pode_editar && <div className="aviso aviso-info pequeno"><Icone nome="info" /><span>Só o administrador da Renova muda as regiões. Você vê como está.</span></div>}

      <div className="rolagem-x">
        <table className="tabela reg-tabela">
          <thead><tr><th>Vistoriador</th><th>Regiões que atende</th></tr></thead>
          <tbody>
            {d.vistoriadores.map((v) => {
              const atuais = regioesDe(v);
              return (
                <tr key={v.email} className={atuais.length ? '' : 'reg-sem'}>
                  <td>
                    <b>{v.nome}</b>
                    {!v.tem_login && <span className="selo selo-laranja" style={{ marginLeft: 6 }}>sem acesso ao app</span>}
                  </td>
                  <td>
                    <div className="reg-chips" role="group" aria-label={`Regiões de ${v.nome}`}>
                      {d.opcoes.map((r) => {
                        const on = atuais.includes(r);
                        return (
                          <button key={r} type="button" className="reg-chip" aria-pressed={on} disabled={!d.pode_editar || salvando === v.email}
                            onClick={() => trocar(v.email, atuais, r, !on)}>
                            {on && <Icone nome="ok" tam={13} />}{r}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
