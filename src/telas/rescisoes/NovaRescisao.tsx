// Nova rescisão em 4 passos (Tiago, 06/12/2026): 1 imóvel e partes, 2 contrato, valores e garantia, 3 documentos,
// 4 conferir e enviar os links. A rescisão é criada ao sair do passo 2; documentos e links já usam o registro criado.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConta } from '../../conta';
import { dados } from '../../dados';
import { sb } from '../../dados/supabase';
import type { Imobiliaria, Imovel } from '../../dados/tipos';
import { Topo } from '../../ui/Layout';
import { Icone } from '../../ui/Icone';
import { EscolherImovel, ResumoImovel, faltasImovel, textoFaltas } from '../../ui/Imovel';
import { ROTULO_GARANTIA } from '../../ui/Garantia';
import { copiar, useAviso, useCarregar } from '../../ui/comum';
import { cpfValido, enderecoLinha, mensagemErro, soDigitos } from '../../util';
import { brl, ddmm } from './dados';
import { CATEGORIAS_DOC, enviarDocumento } from './Operacao';
import './rescisoes.css';

const PASSOS = [
  ['Imóvel e partes', 'imóvel do cadastro, locatário, proprietário e fiador'],
  ['Contrato, valores e garantia', 'datas do aviso, valores do contrato e garantia'],
  ['Documentos', 'entrada, contrato e apólice'],
  ['Conferir e enviar links', 'um link para cada parte'],
] as const;

interface Parte { nome: string; cpf: string; whats: string; email: string }
const PARTE0: Parte = { nome: '', cpf: '', whats: '', email: '' };
const CONTAS0 = [['agua', 'Água'], ['energia', 'Energia elétrica'], ['gas', 'Gás'], ['condominio', 'Condomínio'], ['iptu', 'IPTU'], ['internet', 'Internet / TV']]
  .map(([id, nome]) => ({ id, nome, status: 'pendente' }));
const hojeISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const somaDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const mesesEntre = (a: string, b: string) => { const x = new Date(`${a}T12:00:00`), y = new Date(`${b}T12:00:00`); return (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth()) - (y.getDate() < x.getDate() ? 1 : 0); };
const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(/\./g, '').replace(',', '.')));

export default function NovaRescisao() {
  const conta = useConta();
  const navegar = useNavigate();
  const aviso = useAviso();
  const imobs = useCarregar<Imobiliaria[]>(() => (conta.gestor ? dados.imobiliarias() : Promise.resolve([])), [conta.gestor]);
  const [passo, setPasso] = useState(0);
  const [imobId, setImobId] = useState(conta.escopo.imobId ?? '');
  const [imovel, setImovel] = useState<Imovel | null>(null);
  const [inq, setInq] = useState<Parte>(PARTE0);
  const [loc, setLoc] = useState<Parte>(PARTE0);
  const [temFiador, setTemFiador] = useState(false);
  const [fia, setFia] = useState<Parte>(PARTE0);
  const [c, setC] = useState({ data_aviso: hojeISO(), prazo_dias: '30', contrato: '', contrato_inicio: '', contrato_meses: '', aluguel: '', condominio: '', iptu_anual: '', vencimento_dia: '', multa_alugueis: '3', garantia: '' });
  const [gd, setGd] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [rid, setRid] = useState<string | null>(null);
  const [docs, setDocs] = useState<{ nome: string; cat: string }[]>([]);
  const [links, setLinks] = useState<Record<string, string> | null>(null);

  const faltasImv = imovel ? faltasImovel(imovel) : [];
  const limite = c.data_aviso ? somaDias(c.data_aviso, Number(c.prazo_dias) || 30) : null;
  const cumpridos = c.contrato_inicio && c.data_aviso ? mesesEntre(c.contrato_inicio, c.data_aviso) : null;
  const custoDia = num(c.aluguel) != null ? ((num(c.aluguel) ?? 0) + (num(c.condominio) ?? 0) + (num(c.iptu_anual) ?? 0) / 12) / 30 : null;
  const prontos = [c.contrato_inicio, c.contrato_meses, c.aluguel, c.garantia, c.multa_alugueis].filter(Boolean).length;

  function validar1() {
    if (!imobId) return 'Escolha a imobiliária.';
    if (!imovel) return 'Escolha o imóvel da rescisão.';
    if (faltasImv.length) return `${textoFaltas(faltasImv)} Complete o cadastro do imóvel.`;
    if (!inq.nome.trim()) return 'Informe o nome do locatário.';
    for (const [p, n] of [[inq, 'locatário'], [loc, 'proprietário'], ...(temFiador ? [[fia, 'fiador'] as const] : [])] as const) {
      if (p.cpf && !cpfValido(p.cpf)) return `CPF do ${n} inválido.`;
      if (p.email && !/^\S+@\S+\.\S+$/.test(p.email.trim())) return `E-mail do ${n} inválido.`;
    }
    if (temFiador && !fia.nome.trim()) return 'Informe o nome do fiador ou desmarque o fiador.';
    if (!inq.cpf) return 'Informe o CPF do locatário: ele entra no link com o próprio CPF.';
    return '';
  }

  async function criar() {
    if (!c.data_aviso) return setErro('Informe a data do aviso.');
    setSalvando(true); setErro('');
    try {
      const eu = (await sb().auth.getUser()).data.user?.email ?? null;
      const agora = new Date().toISOString();
      const ins = await sb().from('portal_rescisoes').insert({
        imob_id: imobId, imovel: [imovel!.codigo_imobiliaria, enderecoLinha(imovel!), imovel!.bairro, imovel!.cidade].filter(Boolean).join(' - '),
        cidade: imovel!.cidade, imovel_id: imovel!.id, m2: imovel!.m2, mobilia: imovel!.mobilia, planejados: imovel!.planejados,
        inq_nome: inq.nome.trim(), loc_nome: loc.nome.trim() || null, contrato: c.contrato.trim() || null,
        data_aviso: c.data_aviso, prazo_dias: Number(c.prazo_dias) || 30, data_limite: limite,
        etapa: 'agendamento', etapas: { aviso: { feito_em: agora, por: eu } }, contas: CONTAS0, criado_por: eu,
        contrato_inicio: c.contrato_inicio || null, contrato_meses: num(c.contrato_meses), aluguel: num(c.aluguel), condominio: num(c.condominio),
        iptu_anual: num(c.iptu_anual), vencimento_dia: num(c.vencimento_dia), multa_alugueis: num(c.multa_alugueis), garantia: c.garantia || null, garantia_dados: gd,
      }).select('id, numero, tok_inq, tok_loc, tok_fia').single();
      if (ins.error) throw ins.error;
      const r = ins.data as { id: string; numero: number; tok_inq: string; tok_loc: string; tok_fia: string };
      const pii: Record<string, string> = {};
      if (inq.cpf) pii.inq_cpf = soDigitos(inq.cpf); if (inq.whats) pii.inq_whats = soDigitos(inq.whats); if (inq.email) pii.inq_email = inq.email.trim();
      if (loc.cpf) pii.loc_cpf = soDigitos(loc.cpf); if (loc.whats) pii.loc_whats = soDigitos(loc.whats); if (loc.email) pii.loc_email = loc.email.trim();
      if (Object.keys(pii).length) { const x = await sb().rpc('portal_pii_salvar', { p_rid: r.id, p_dados: pii }); if (x.error) throw x.error; }
      if (temFiador) {
        const x = await sb().rpc('rv_resc_fiador_salvar', { p_rid: r.id, p_nome: fia.nome.trim(), p_cpf: soDigitos(fia.cpf) || null, p_whats: soDigitos(fia.whats) || null, p_email: fia.email.trim() || null });
        if (x.error) throw x.error;
      }
      const gestor = await sb().rpc('app_eh_gestor');
      await sb().from('portal_rescisao_eventos').insert({ rescisao_id: r.id, tipo: 'aviso', autor_tipo: gestor.data ? 'renova' : 'imobiliaria', autor_nome: eu,
        texto: `Aviso prévio registrado em ${ddmm(c.data_aviso)}/${c.data_aviso.slice(0, 4)}. Data final para entregar tudo sem prejuízo: ${ddmm(limite)}/${(limite ?? '').slice(0, 4)}.`, interno: false });
      const base = 'https://portal.renovavistoria.com.br/rescisao?t=';
      setLinks({ inquilino: base + r.tok_inq, locador: base + r.tok_loc, ...(temFiador ? { fiador: base + r.tok_fia } : {}) });
      setRid(r.id);
      aviso(`Rescisão nº ${r.numero} criada.`);
      setPasso(2);
    } catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }

  async function anexar(fs: FileList | null, cat: string) {
    if (!fs?.length || !rid) return;
    setSalvando(true); setErro('');
    try { for (const f of Array.from(fs)) { await enviarDocumento(rid, f, cat, true); setDocs((d) => [...d, { nome: f.name, cat }]); } }
    catch (e) { setErro(mensagemErro(e)); } finally { setSalvando(false); }
  }

  const imobNome = useMemo(() => (conta.gestor ? imobs.dados?.find((i) => i.id === imobId)?.nome : conta.imob?.nome) ?? '', [imobs.dados, imobId, conta]);

  return (
    <>
      <Topo titulo="Nova rescisão" voltar={{ para: '/rescisoes', texto: 'Rescisões' }} sub="4 passos · cerca de 3 minutos" />
      <div className="rs rs-novo">
        <ol className="rs-passos">
          {PASSOS.map(([n, d], i) => (
            <li key={n} className={i < passo ? 'feito' : i === passo ? 'atual' : ''}>
              <span className="rs-et-bola">{i < passo ? '✓' : i + 1}</span><div><b>{n}</b><span>{d}</span></div>
            </li>
          ))}
          <li className="rs-pronto"><b>Pronto para o cálculo</b><span>{prontos} de 5 dados do contrato</span><div className="rs-medidor"><span style={{ width: `${prontos * 20}%` }} /></div></li>
        </ol>

        <div className="pilha">
          {passo === 0 && (
            <>
              {conta.gestor && (
                <section className="card"><h2>Imobiliária</h2>
                  <select className="entrada" value={imobId} onChange={(e) => { setImobId(e.target.value); setImovel(null); }}>
                    <option value="">Escolha…</option>{(imobs.dados ?? []).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                  </select></section>
              )}
              <section className="card pilha"><h2>Imóvel</h2>
                {!imobId ? <p className="suave" style={{ margin: 0 }}>Escolha a imobiliária primeiro.</p> : imovel ? (
                  <div className="linha-entre"><ResumoImovel i={imovel} /><button className="btn btn-p" onClick={() => setImovel(null)}>Trocar</button></div>
                ) : <EscolherImovel escopo={{ imobId }} aoEscolher={setImovel} />}
                {imovel && faltasImv.length > 0 && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{textoFaltas(faltasImv)} <Link to={`/imoveis/${imovel.id}`} target="_blank">Completar o cadastro do imóvel</Link> e escolha de novo.</span></div>}
              </section>
              <CartaoParte titulo="Locatário" p={inq} set={setInq} obrig />
              <CartaoParte titulo="Proprietário" p={loc} set={setLoc} />
              <section className="card pilha">
                <label className="linha" style={{ gap: 8 }}><input type="checkbox" checked={temFiador} onChange={(e) => setTemFiador(e.target.checked)} /> <b>Tem fiador</b> <span className="suave pequeno">(vê o mesmo link do locatário)</span></label>
                {temFiador && <CamposParte p={fia} set={setFia} />}
              </section>
            </>
          )}

          {passo === 1 && (
            <>
              <section className="card pilha"><h2>Aviso prévio</h2>
                <div className="rs-grade">
                  <Campo rot="Data do aviso *" tipo="date" v={c.data_aviso} set={(v) => setC({ ...c, data_aviso: v })} />
                  <Campo rot="Prazo do aviso (dias)" tipo="number" v={c.prazo_dias} set={(v) => setC({ ...c, prazo_dias: v })} />
                </div></section>
              <section className="card pilha"><h2>Contrato e valores</h2>
                <div className="rs-grade">
                  <Campo rot="Número do contrato" v={c.contrato} set={(v) => setC({ ...c, contrato: v })} />
                  <Campo rot="Início do contrato" tipo="date" v={c.contrato_inicio} set={(v) => setC({ ...c, contrato_inicio: v })} />
                  <Campo rot="Prazo (meses)" tipo="number" v={c.contrato_meses} set={(v) => setC({ ...c, contrato_meses: v })} />
                  <Campo rot="Aluguel mensal (R$)" tipo="number" v={c.aluguel} set={(v) => setC({ ...c, aluguel: v })} />
                  <Campo rot="Condomínio mensal (R$)" tipo="number" v={c.condominio} set={(v) => setC({ ...c, condominio: v })} />
                  <Campo rot="IPTU anual (R$)" tipo="number" v={c.iptu_anual} set={(v) => setC({ ...c, iptu_anual: v })} />
                  <Campo rot="Dia do vencimento" tipo="number" v={c.vencimento_dia} set={(v) => setC({ ...c, vencimento_dia: v })} />
                  <Campo rot="Multa contratual (aluguéis)" tipo="number" v={c.multa_alugueis} set={(v) => setC({ ...c, multa_alugueis: v })} />
                </div></section>
              <section className="card pilha"><h2>Garantia</h2>
                <div className="rs-garantias">{Object.entries(ROTULO_GARANTIA).map(([k, t]) => <button key={k} className="btn btn-p" aria-pressed={c.garantia === k} onClick={() => setC({ ...c, garantia: k })}>{t}</button>)}</div>
                {c.garantia === 'fianca' && <div className="rs-grade">
                  <Campo rot="Seguradora" v={gd.seguradora ?? ''} set={(v) => setGd({ ...gd, seguradora: v })} />
                  <Campo rot="Nº da apólice" v={gd.apolice ?? ''} set={(v) => setGd({ ...gd, apolice: v })} />
                  <Campo rot="Corretora" v={gd.corretora ?? ''} set={(v) => setGd({ ...gd, corretora: v })} /></div>}
                {c.garantia === 'caucao' && <div className="rs-grade"><Campo rot="Valor da caução (R$)" tipo="number" v={gd.valor ?? ''} set={(v) => setGd({ ...gd, valor: v })} /></div>}
                {['titulo', 'garantidora', 'credaluga', 'loft', 'credpago'].includes(c.garantia) && <div className="rs-grade"><Campo rot="Empresa / nº do título" v={gd.empresa ?? ''} set={(v) => setGd({ ...gd, empresa: v })} /></div>}
                {c.garantia === 'fianca' && !gd.apolice && <p className="ajuda" style={{ margin: 0 }}>Sem a apólice não dá para conferir o limite de cobertura dos reparos.</p>}
              </section>
              <section className="card rs-calculado"><h2>O sistema já calculou</h2>
                <dl className="rs-dl">
                  <dt>Data limite de entrega</dt><dd>{limite ? `${ddmm(limite)}/${limite.slice(0, 4)} (aviso + ${Number(c.prazo_dias) || 30} dias)` : '—'}</dd>
                  <dt>Prazo do contrato cumprido</dt><dd>{cumpridos != null && c.contrato_meses ? `${Math.max(0, cumpridos)} de ${c.contrato_meses} meses` : 'preencha início e prazo'}</dd>
                  <dt>Multa rescisória</dt><dd>{cumpridos != null && c.contrato_meses ? (cumpridos >= Number(c.contrato_meses) ? 'não se aplica (prazo cumprido)' : 'se aplica, proporcional (vai para o cálculo)') : '—'}</dd>
                  <dt>Custo de cada dia depois do limite</dt><dd>{custoDia != null ? `${brl(Math.round(custoDia))} (aluguel + encargos)` : '—'}</dd>
                </dl></section>
            </>
          )}

          {passo === 2 && rid && (
            <section className="card pilha"><h2>Documentos</h2>
              <p className="suave" style={{ margin: 0 }}>Opcional agora, mas a vistoria de entrada e o contrato são a base do cálculo; a apólice é a base do sinistro.</p>
              {CATEGORIAS_DOC.filter(([k]) => ['vist_entrada', 'contrato', 'apolice'].includes(k) && (k !== 'apolice' || c.garantia === 'fianca')).map(([k, t]) => {
                const tem = docs.filter((d) => d.cat === k);
                return (
                  <div key={k} className="rs-doc-linha">
                    <span className={`rs-doc-st ${tem.length ? 'ok' : ''}`}>{tem.length ? '✓' : '!'}</span>
                    <div className="cresce"><b>{t}</b><div className="suave mini">{tem.map((d) => d.nome).join(', ') || 'não anexado'}</div></div>
                    <label className="btn btn-p">{tem.length ? 'Anexar outro' : 'Anexar'}<input type="file" hidden accept=".pdf,image/*" multiple onChange={(e) => anexar(e.target.files, k)} /></label>
                  </div>
                );
              })}
            </section>
          )}

          {passo === 3 && links && (
            <section className="card pilha"><h2>Links das partes</h2>
              <p className="suave" style={{ margin: 0 }}>Cada parte entra com o próprio CPF. Os avisos de cada etapa saem sozinhos por e-mail para quem tem e-mail cadastrado.</p>
              {Object.entries(links).map(([k, u]) => (
                <div key={k} className="rs-doc-linha">
                  <b className="cresce">{k === 'inquilino' ? `Locatário · ${inq.nome}` : k === 'locador' ? `Proprietário${loc.nome ? ' · ' + loc.nome : ''}` : `Fiador · ${fia.nome}`}</b>
                  <button className="btn btn-p" onClick={async () => { await copiar(u); aviso('Link copiado.'); }}><Icone nome="copiar" tam={14} />Copiar link</button>
                </div>
              ))}
              <div className="aviso aviso-info"><Icone nome="info" /><span>Rescisão de <b>{imobNome}</b> pronta. Próximo passo: agendar a vistoria de saída.</span></div>
            </section>
          )}

          {erro && <div className="aviso aviso-erro"><Icone nome="alerta" /><span>{erro}</span></div>}
          <div className="linha-entre rs-novo-pe">
            {passo === 1 ? <button className="btn" onClick={() => setPasso(0)}>‹ Voltar ao imóvel e às partes</button> : <span />}
            {passo === 0 && <button className="btn btn-primario" onClick={() => { const e = validar1(); setErro(e); if (!e) setPasso(1); }}>Continuar: contrato e garantia</button>}
            {passo === 1 && <button className="btn btn-primario" disabled={salvando} onClick={criar}>{salvando ? 'Criando…' : 'Criar rescisão e seguir para documentos'}</button>}
            {passo === 2 && <button className="btn btn-primario" disabled={salvando} onClick={() => setPasso(3)}>{salvando ? 'Enviando…' : 'Continuar: links das partes'}</button>}
            {passo === 3 && rid && (
              <div className="linha" style={{ gap: 8 }}>
                <button className="btn" onClick={() => navegar(`/rescisoes/${rid}`)}>Abrir a ficha</button>
                <button className="btn btn-primario" onClick={() => navegar(`/rescisoes/${rid}/agendar`)}><Icone nome="agenda" tam={16} />Agendar vistoria de saída</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function Campo({ rot, v, set, tipo = 'text' }: { rot: string; v: string; set: (v: string) => void; tipo?: string }) {
  return <label className="campo"><span>{rot}</span><input type={tipo} value={v} onChange={(e) => set(e.target.value)} step={tipo === 'number' ? 'any' : undefined} /></label>;
}
function CamposParte({ p, set, obrig }: { p: Parte; set: (p: Parte) => void; obrig?: boolean }) {
  return (
    <div className="rs-grade">
      <Campo rot={`Nome${obrig ? ' *' : ''}`} v={p.nome} set={(v) => set({ ...p, nome: v })} />
      <Campo rot={`CPF${obrig ? ' *' : ''}`} v={p.cpf} set={(v) => set({ ...p, cpf: v })} />
      <Campo rot="WhatsApp" tipo="tel" v={p.whats} set={(v) => set({ ...p, whats: v })} />
      <Campo rot="E-mail" tipo="email" v={p.email} set={(v) => set({ ...p, email: v })} />
    </div>
  );
}
function CartaoParte({ titulo, p, set, obrig }: { titulo: string; p: Parte; set: (p: Parte) => void; obrig?: boolean }) {
  return <section className="card pilha"><h2>{titulo}</h2><CamposParte p={p} set={set} obrig={obrig} /><p className="ajuda" style={{ margin: 0 }}>CPF, WhatsApp e e-mail ficam guardados à parte e não aparecem nas telas nem nos e-mails.</p></section>;
}
