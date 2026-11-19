// Imobiliária pede uma vistoria (a única coisa que ela cria no painel).
import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import type { Agendado } from '../dados';
import { EscolhaHorario, horarioParaSalvar, type ValorHorario } from '../ui/Horario';
import { Confirmacao } from './Agendamento';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { ChavesLocal, Garantia, Imovel, Mobilia, Parte, TipoAgenda } from '../dados/tipos';
import { Topo } from '../ui/Layout';
import { useVoltar } from '../ui/navegacao';
import { Icone } from '../ui/Icone';
import { EscolhaMobilia, EscolherImovel, FormImovel, ResumoImovel, faltasImovel, textoFaltas } from '../ui/Imovel';
import { EscolhaGarantia } from '../ui/Garantia';
import { EditorPartes, erroPartes, partesParaSalvar } from '../ui/Partes';
import { useAviso } from '../ui/comum';
import { ROTULO_CHAVES, hojeIso, mensagemErro, quandoTexto, rotuloTipo, somarDias } from '../util';

const TIPOS: TipoAgenda[] = ['ENTRADA', 'SAIDA', 'REVISTORIA', 'CONSTATACAO'];

export default function PedidoImob() {
  const loc = useLocation();
  return <Pedido key={loc.key} />;
}

function Pedido() {
  const conta = useConta();
  const voltar = useVoltar('/agenda');
  const aviso = useAviso();
  const [qs] = useSearchParams();
  const [imovel, setImovel] = useState<Imovel | null>(null);
  const [novoEndereco, setNovoEndereco] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoAgenda>(() => TIPOS.find((t) => t === (qs.get('tipo') ?? '').toUpperCase()) ?? 'ENTRADA');
  const [dia, setDia] = useState(somarDias(hojeIso(), 1));
  const [horario, setHorario] = useState<ValorHorario>({ acompanhada: true, hora: null, periodo: null });
  const [feito, setFeito] = useState<(Agendado & { dia: string; quando: string }) | null>(null);
  const [m2, setM2] = useState<number | null>(null);
  const [mobilia, setMobilia] = useState<Mobilia | null>(null);
  const [planejados, setPlanejados] = useState<boolean | null>(null);
  const [completando, setCompletando] = useState(false);
  const [chaves, setChaves] = useState<ChavesLocal | null>('imobiliaria');
  const [chavesContato, setChavesContato] = useState('');
  const [partes, setPartes] = useState<Parte[]>([]);
  const [garantia, setGarantia] = useState<Garantia | null>(null);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  function usar(i: Imovel) {
    setImovel(i);
    setNovoEndereco(null);
    setCompletando(false);
    if (i.m2) setM2(i.m2);
    if (i.mobilia) setMobilia(i.mobilia);
    if (i.planejados != null) setPlanejados(!!i.planejados);
  }

  // Veio da ficha do imóvel (?imovel=<id>): já abre com ele escolhido.
  const imovelPedido = qs.get('imovel');
  useEffect(() => {
    if (!imovelPedido) return;
    let vivo = true;
    dados.imovel(imovelPedido).then((i) => vivo && i && usar(i), () => {});
    return () => {
      vivo = false;
    };
  }, [imovelPedido]);

  async function enviar() {
    setErro('');
    if (!conta.imob) return;
    if (!imovel) return setErro('Escolha o imóvel ou informe o endereço.');
    const faltas = faltasImovel({ ...imovel, m2, mobilia, planejados });
    if (faltas.length) return setErro(`Complete o cadastro do imóvel antes de pedir a vistoria. ${textoFaltas(faltas)}`);
    if (dia < hojeIso()) return setErro('Escolha uma data a partir de hoje.');
    const h = horarioParaSalvar(tipo, horario);
    if (h.erro) return setErro(h.erro);
    const ep = erroPartes(partes, garantia);
    if (ep) return setErro(ep);
    setEnviando(true);
    try {
      const r = await dados.imobAgendar({
        imob_id: conta.imob.id, tipo, dia, hora: h.hora, acompanhada: h.acompanhada, imovel_id: imovel.id || null, imovel, // com imóvel já cadastrado, o banco só preenche o que estava vazio
        m2, mobilia, planejados, chaves_local: chaves, chaves_contato: chavesContato, garantia, obs, partes: partesParaSalvar(partes),
      });
      aviso('Pedido enviado.');
      setFeito({ ...r, dia, quando: quandoTexto({ inicio: h.periodo ? h.hora : `${dia}T${h.hora}` }) });
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }

  if (feito) return <Confirmacao f={feito} endereco={imovel?.logradouro} texto="A Renova vai definir o vistoriador." />;

  return (
    <>
      <Topo titulo="Pedir vistoria" sub={`Pela ${conta.imob?.nome}`} voltar={{ para: '/agenda', texto: 'Agenda' }} />
      <div className="pilha" style={{ maxWidth: 880 }}>
        <section className="card pilha">
          <h2>1. Imóvel</h2>
          {imovel && completando ? (
            <FormImovel salvarLocal inicial={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} textoSalvar="Usar estes dados" aoCancelar={() => setCompletando(false)} aoSalvar={usar} />
          ) : imovel ? (
            <>
              <div className="linha-entre" style={{ alignItems: 'flex-start' }}>
                <ResumoImovel i={{ ...imovel, m2: m2 ?? imovel.m2, mobilia: mobilia ?? imovel.mobilia, planejados: planejados ?? imovel.planejados }} />
                <div className="linha" style={{ gap: 6 }}>
                  <button className="btn btn-p" onClick={() => setCompletando(true)}>Completar cadastro</button>
                  <button className="btn btn-p" onClick={() => setImovel(null)}>Trocar</button>
                </div>
              </div>
              {(() => {
                const f = faltasImovel({ ...imovel, m2, mobilia, planejados });
                return f.length ? <div className="aviso aviso-info pequeno"><Icone nome="alerta" />Cadastro do imóvel incompleto. {textoFaltas(f)}</div> : null;
              })()}
            </>
          ) : novoEndereco != null ? (
            <FormImovel salvarLocal inicial={{ logradouro: novoEndereco }} textoSalvar="Usar este endereço" aoCancelar={() => setNovoEndereco(null)} aoSalvar={usar} />
          ) : (
            <EscolherImovel escopo={conta.escopo} aoEscolher={usar} aoPedirNovo={(b) => setNovoEndereco(b)} />
          )}
        </section>

        <section className="card pilha">
          <h2>2. Vistoria</h2>
          <div className="opcoes">
            {TIPOS.map((t) => <button key={t} type="button" className="opcao" aria-pressed={tipo === t} onClick={() => setTipo(t)}>{rotuloTipo(t)}</button>)}
          </div>
          <div className="grade-form">
            <label className="campo"><span>Data desejada</span><input type="date" min={hojeIso()} value={dia} onChange={(e) => { setDia(e.target.value); setHorario((x) => ({ ...x, hora: null })); }} /></label>
            <label className="campo"><span>Área (m²) *</span><input inputMode="decimal" value={m2 ?? ''} onChange={(e) => setM2(e.target.value ? Number(e.target.value.replace(',', '.')) || null : null)} /></label>
          </div>
          <EscolhaHorario tipo={tipo} dia={dia} regiao={conta.imob?.regiao ?? null} valor={horario} aoMudar={setHorario} />
          <EscolhaMobilia mobilia={mobilia} planejados={planejados} aoMudar={(m, p) => { setMobilia(m); setPlanejados(p); }} />
        </section>

        <section className="card pilha">
          <h2>3. Chaves e contrato</h2>
          <div className="opcoes">
            {(Object.keys(ROTULO_CHAVES) as ChavesLocal[]).map((c) => (
              <button key={c} type="button" className="opcao" aria-pressed={chaves === c} onClick={() => setChaves(c)}><Icone nome="chave" tam={16} />{ROTULO_CHAVES[c]}</button>
            ))}
          </div>
          <label className="campo"><span>Contato para pegar as chaves</span><input value={chavesContato} onChange={(e) => setChavesContato(e.target.value)} placeholder="Nome e telefone" /></label>
          <EscolhaGarantia valor={garantia} aoMudar={setGarantia} />
          <label className="campo"><span>Observações</span><textarea value={obs} onChange={(e) => setObs(e.target.value)} /></label>
        </section>

        <section className="card pilha">
          <div>
            <h2>4. Partes do contrato <span className="suave" style={{ fontWeight: 500 }}>(opcional)</span></h2>
            <p className="suave pequeno" style={{ margin: '4px 0 0' }}>Locadores, locatários, fiador, procurador… Só o nome é obrigatório. Os dados ficam só neste pedido e no laudo (não há cadastro de pessoas) e saem na folha de assinaturas. Dá para informar depois, na hora de imprimir.</p>
          </div>
          <EditorPartes valor={partes} aoMudar={setPartes} garantia={garantia} />
        </section>

        {erro && <div className="aviso aviso-erro" role="alert"><Icone nome="alerta" />{erro}</div>}
        <div className="linha">
          <button className="btn btn-primario btn-g" onClick={enviar} disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar pedido'}</button>
          <button className="btn btn-g" onClick={voltar.voltar}>Cancelar</button>
        </div>
      </div>
    </>
  );
}
