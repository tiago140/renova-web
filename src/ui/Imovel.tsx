// Escolher imóvel do cadastro único (busca por endereço/CEP) ou cadastrar um novo.
import { useEffect, useState } from 'react';
import { useConta } from '../conta';
import { dados } from '../dados';
import type { Escopo } from '../dados/api';
import type { Imobiliaria, Imovel, Mobilia } from '../dados/tipos';
import { Icone } from './Icone';
import { useCarregar } from './comum';
import { ROTULO_MOBILIA, enderecoLinha, formatarCep, mensagemErro, soDigitos } from '../util';

export const TIPOS_IMOVEL = ['apartamento', 'casa', 'sobrado', 'comercial', 'terreno', 'outro'];
/** Área em m²: guarda o que a pessoa digita. Antes o campo convertia a cada tecla e engolia a vírgula
 *  ("137,50" virava 13750). Avisa quando a metragem parece errada, sem travar (02/12/2026). */
export function EntradaM2({ valor, aoMudar }: { valor: number | null; aoMudar: (n: number | null) => void }) {
  const txt = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));
  const ler = (t: string) => {
    const n = Number(t.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return t.trim() && Number.isFinite(n) && n > 0 ? n : null;
  };
  const [texto, setTexto] = useState(txt(valor));
  useEffect(() => {
    if (ler(texto) !== valor) setTexto(txt(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  const n = ler(texto);
  return (
    <>
      <input inputMode="decimal" value={texto} onChange={(e) => { const t = e.target.value.replace(/[^\d.,]/g, ''); setTexto(t); aoMudar(ler(t)); }} onBlur={() => setTexto(txt(ler(texto)))} />
      {n != null && (n < 10 || n > 1000) && <span className="pequeno" style={{ color: '#B42318' }}>Confira: {txt(n)} m² parece {n < 10 ? 'pouco' : 'muito'} para um imóvel.</span>}
    </>
  );
}

const rotuloTipoImovel = (t: string) => t[0].toUpperCase() + t.slice(1);

/** O que falta para o cadastro do imóvel valer (Tiago, 18/11/2026): sem endereço completo, tipo, m², mobília e
 *  planejados não se cadastra nem se agenda. A mesma lista é conferida no banco (rv_imovel_faltas). */
export function faltasImovel(i: Partial<Imovel> | null | undefined): string[] {
  const f: string[] = [];
  const t = (x: unknown) => String(x ?? '').trim();
  if (!i) return ['imóvel'];
  if (soDigitos(i.cep ?? '').length !== 8) f.push('CEP');
  if (!t(i.logradouro)) f.push('rua');
  if (!t(i.numero)) f.push('número');
  if (!t(i.bairro)) f.push('bairro');
  if (!t(i.cidade)) f.push('cidade');
  if (t(i.uf).length !== 2) f.push('UF');
  if (!t(i.tipo)) f.push('tipo do imóvel');
  if (!(Number(i.m2) > 0)) f.push('área (m²)');
  if (!i.mobilia) f.push('mobília');
  if (i.planejados == null) f.push('planejados (tem ou não)');
  return f;
}
export const textoFaltas = (f: string[]) => `Falta ${f.length > 1 ? `${f.slice(0, -1).join(', ')} e ${f[f.length - 1]}` : f[0]}.`;

export function ResumoImovel({ i }: { i: Imovel }) {
  return (
    <div>
      <div className="forte" style={{ fontFamily: 'var(--titulo)' }}>{enderecoLinha(i)}</div>
      <div className="suave pequeno">
        {[i.bairro, i.cidade && `${i.cidade}${i.uf ? `/${i.uf}` : ''}`, i.cep && `CEP ${formatarCep(i.cep)}`].filter(Boolean).join(' · ')}
      </div>
      <div className="linha" style={{ gap: 6, marginTop: 6 }}>
        {i.tipo && <span className="selo">{rotuloTipoImovel(i.tipo)}</span>}
        {i.m2 ? <span className="selo">{i.m2} m²</span> : null}
        {i.mobilia && <span className="selo selo-azul">{ROTULO_MOBILIA[i.mobilia]}</span>}
        {i.planejados && <span className="selo selo-azul">Planejados</span>}
        {i.codigo_imobiliaria && <span className="selo">Cód. {i.codigo_imobiliaria}</span>}
        {faltasImovel(i).length > 0 && <span className="selo selo-laranja" title={textoFaltas(faltasImovel(i))}>Cadastro incompleto</span>}
      </div>
    </div>
  );
}

/** Busca no cadastro único; ao escolher chama aoEscolher. Permite cadastrar novo (se permitirNovo). */
export function EscolherImovel({ aoEscolher, escopo, permitirNovo = true, aoPedirNovo }: {
  aoEscolher: (i: Imovel) => void; escopo?: Escopo; permitirNovo?: boolean; aoPedirNovo?: (busca: string) => void;
}) {
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [novo, setNovo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca), 300);
    return () => clearTimeout(t);
  }, [busca]);
  const r = useCarregar(() => dados.buscarImoveis(termo, escopo), [termo, escopo?.imobId]);

  if (novo) {
    return (
      <div className="pilha">
        <div className="linha-entre">
          <h3>Novo imóvel</h3>
          <button type="button" className="btn btn-fantasma btn-p" onClick={() => setNovo(false)}>Voltar para a busca</button>
        </div>
        <FormImovel inicial={valoresDaBusca(busca)} textoSalvar="Cadastrar e usar este imóvel" aoSalvar={(i) => { setNovo(false); aoEscolher(i); }} />
      </div>
    );
  }
  return (
    <div className="pilha">
      <div className="busca">
        <Icone nome="busca" />
        <input className="entrada" placeholder="Buscar por endereço, CEP ou código" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
      </div>
      <div style={{ maxHeight: 320, overflow: 'auto' }}>
        {r.carregando && !r.dados ? <div className="suave pequeno">Buscando…</div> : r.erro ? <div className="aviso aviso-erro">{mensagemErro(r.erro)}</div> : (
          (r.dados ?? []).length === 0 ? <div className="suave pequeno" style={{ padding: '8px 0' }}>Nenhum imóvel encontrado{busca ? ` para “${busca}”` : ''}.</div> :
          (r.dados ?? []).map((i) => (
            <button type="button" key={i.id} className="item-lista" style={{ width: '100%', textAlign: 'left', border: '1.5px solid var(--borda)', boxShadow: 'none', cursor: 'pointer', marginTop: 8 }} onClick={() => aoEscolher(i)}>
              <Icone nome="imovel" />
              <div className="cresce"><ResumoImovel i={i} /></div>
              <span className="btn btn-p">Usar</span>
            </button>
          ))
        )}
      </div>
      {permitirNovo && (
        <button type="button" className="btn" onClick={() => (aoPedirNovo ? aoPedirNovo(busca) : setNovo(true))}>
          <Icone nome="mais_" /> Não achei: cadastrar novo imóvel
        </button>
      )}
    </div>
  );
}

function valoresDaBusca(b: string): Partial<Imovel> {
  const d = soDigitos(b);
  if (d.length === 8 && /^[\d\s.-]+$/.test(b)) return { cep: d };
  const m = b.match(/^(.*?)[\s,]+(\d+)\s*$/);
  return m ? { logradouro: m[1].trim(), numero: m[2] } : { logradouro: b.trim() };
}

/** Campos do imóvel. Usado no cadastro, na ficha e no pedido da imobiliária (salvarLocal = não grava no banco). */
export function FormImovel({ inicial, aoSalvar, textoSalvar = 'Salvar', aoCancelar, salvarLocal }: {
  inicial?: Partial<Imovel>; aoSalvar: (i: Imovel) => void; textoSalvar?: string; aoCancelar?: () => void; salvarLocal?: boolean;
}) {
  const conta = useConta();
  const [v, setV] = useState<Partial<Imovel>>({ ...inicial }); // nada pré-marcado: tipo, mobília e planejados são escolhidos por quem cadastra
  const [erro, setErro] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const imobs = useCarregar<Imobiliaria[]>(() => (salvarLocal ? Promise.resolve([]) : dados.imobiliarias()), [salvarLocal]);
  const muda = <K extends keyof Imovel>(k: K, x: Imovel[K]) => setV((o) => ({ ...o, [k]: x }));

  async function buscarCep() {
    const cep = soDigitos(v.cep);
    if (cep.length !== 8) return setErro('CEP precisa ter 8 números.');
    setErro('');
    setBuscandoCep(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (j.erro) throw new Error('CEP não encontrado.');
      setV((o) => ({ ...o, logradouro: j.logradouro || o.logradouro, bairro: j.bairro || o.bairro, cidade: j.localidade || o.cidade, uf: j.uf || o.uf }));
    } catch (e) {
      setErro(e instanceof Error && e.message.includes('CEP') ? e.message : 'Não foi possível consultar o CEP agora. Preencha à mão.');
    } finally {
      setBuscandoCep(false);
    }
  }

  async function salvar() {
    setErro('');
    const faltas = faltasImovel(v);
    if (faltas.length) return setErro(`${textoFaltas(faltas)} Sem isso o imóvel não é cadastrado${faltas.includes('número') ? ' (sem número, use "s/n")' : ''}.`);
    if (salvarLocal) return aoSalvar({ id: '', ...v } as Imovel);
    setSalvando(true);
    try {
      aoSalvar(await dados.salvarImovel({ ...v, logradouro: v.logradouro! }, conta.escopo));
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="pilha">
      {/* Código na imobiliária em cima (Tiago, 27/11/2026); igual para a Renova e para a imobiliária. */}
      <div className="grade-form" style={salvarLocal ? { gridTemplateColumns: 'minmax(0, 260px)' } : undefined}>
        <label className="campo"><span>Código na imobiliária</span><input value={v.codigo_imobiliaria ?? ''} onChange={(e) => muda('codigo_imobiliaria', e.target.value.toUpperCase())} placeholder="Ex.: CA0028" maxLength={30} /></label>
        {!salvarLocal && conta.gestor && (
          <label className="campo" style={{ gridColumn: 'span 2' }}>
            <span>Imobiliária</span>
            <select value={v.imob_id ?? ''} onChange={(e) => muda('imob_id', e.target.value || null)}>
              <option value="">—</option>
              {(imobs.dados ?? []).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="grade-form">
        <label className="campo">
          <span>CEP *</span>
          <div className="linha" style={{ flexWrap: 'nowrap', gap: 6 }}>
            <input inputMode="numeric" value={formatarCep(v.cep ?? '')} onChange={(e) => muda('cep', soDigitos(e.target.value))} placeholder="00000-000" />
            <button type="button" className="btn btn-p" onClick={buscarCep} disabled={buscandoCep}>{buscandoCep ? '…' : 'Buscar'}</button>
          </div>
        </label>
        <label className="campo" style={{ gridColumn: 'span 2' }}>
          <span>Rua / avenida *</span>
          <input value={v.logradouro ?? ''} onChange={(e) => muda('logradouro', e.target.value)} />
        </label>
        <label className="campo"><span>Número *</span><input value={v.numero ?? ''} onChange={(e) => muda('numero', e.target.value)} onBlur={(e) => muda('numero', e.target.value.replace(/^[\s,.;]+|[\s,.;]+$/g, ''))} /></label>
        <label className="campo"><span>Complemento</span><input value={v.complemento ?? ''} onChange={(e) => muda('complemento', e.target.value)} placeholder="Ap 32, Bloco B" /></label>
        <label className="campo"><span>Bairro *</span><input value={v.bairro ?? ''} onChange={(e) => muda('bairro', e.target.value)} /></label>
        <label className="campo"><span>Cidade *</span><input value={v.cidade ?? ''} onChange={(e) => muda('cidade', e.target.value)} /></label>
        <label className="campo"><span>UF *</span><input maxLength={2} value={v.uf ?? ''} onChange={(e) => muda('uf', e.target.value.toUpperCase())} /></label>
        <label className="campo">
          <span>Tipo *</span>
          <select value={v.tipo ?? ''} onChange={(e) => muda('tipo', e.target.value || null)}>
            <option value="">Escolha…</option>
            {TIPOS_IMOVEL.map((t) => <option key={t} value={t}>{rotuloTipoImovel(t)}</option>)}
          </select>
        </label>
        <label className="campo"><span>Área (m²) *</span><EntradaM2 valor={v.m2 ?? null} aoMudar={(n) => muda('m2', n)} /></label>
      </div>
      <EscolhaMobilia mobilia={(v.mobilia as Mobilia) ?? null} planejados={v.planejados ?? null} aoMudar={(m, p) => setV((o) => ({ ...o, mobilia: m, planejados: p }))} />
      <label className="campo"><span>Observações do imóvel</span><textarea value={v.obs ?? ''} onChange={(e) => muda('obs', e.target.value)} placeholder="Portaria, acesso, vaga…" style={{ minHeight: 64 }} /></label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" />{erro}</div>}
      <div className="linha">
        <button type="button" className="btn btn-marinho" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : textoSalvar}</button>
        {aoCancelar && <button type="button" className="btn" onClick={aoCancelar}>Cancelar</button>}
      </div>
    </div>
  );
}

export function EscolhaMobilia({ mobilia, planejados, aoMudar }: { mobilia: Mobilia | null; planejados: boolean | null; aoMudar: (m: Mobilia | null, p: boolean | null) => void }) {
  return (
    <div className="grade-2">
      <div className="campo">
        <span>Mobília *</span>
        <div className="opcoes">
          {(['sem', 'semi', 'mobiliado'] as Mobilia[]).map((m) => (
            <button type="button" key={m} className="opcao" aria-pressed={mobilia === m} onClick={() => aoMudar(m, planejados)}>{ROTULO_MOBILIA[m]}</button>
          ))}
        </div>
      </div>
      <div className="campo">
        <span>Móveis planejados *</span>
        <div className="opcoes">
          <button type="button" className="opcao" aria-pressed={planejados === true} onClick={() => aoMudar(mobilia, true)}>Tem planejados</button>
          <button type="button" className="opcao" aria-pressed={planejados === false} onClick={() => aoMudar(mobilia, false)}>Não tem</button>
        </div>
      </div>
    </div>
  );
}

/** Área, mobília e planejados na vistoria (Tiago, 27/11/2026: "sem perguntar de novo"): com o cadastro do imóvel
 *  completo, mostra o que já está cadastrado; só abre os campos se faltar algo ou se pedirem para mudar nesta vistoria. */
export function DadosImovelNaVistoria({ m2, mobilia, planejados, aoMudar }: {
  m2: number | null; mobilia: Mobilia | null; planejados: boolean | null;
  aoMudar: (x: { m2?: number | null; mobilia?: Mobilia | null; planejados?: boolean | null }) => void;
}) {
  const completo = !!m2 && !!mobilia && planejados != null;
  // aberto só quando a pessoa pede ("Mudar nesta vistoria") ou quando falta algo no cadastro
  const [abrir, setAbrir] = useState(false);
  if (completo && !abrir) {
    return (
      <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="suave pequeno">Do cadastro do imóvel:</span>
        <span className="selo">{String(m2).replace('.', ',')} m²</span>
        <span className="selo">{ROTULO_MOBILIA[mobilia!]}</span>
        <span className="selo">{planejados ? 'Tem planejados' : 'Sem planejados'}</span>
        <button type="button" className="btn btn-fantasma btn-p" onClick={() => setAbrir(true)}>Mudar nesta vistoria</button>
      </div>
    );
  }
  return (
    <div className="pilha" style={{ gap: 10 }}>
      <label className="campo" style={{ maxWidth: 220 }}><span>Área (m²) *</span>
        <EntradaM2 valor={m2} aoMudar={(n) => aoMudar({ m2: n })} />
      </label>
      <EscolhaMobilia mobilia={mobilia} planejados={planejados} aoMudar={(m, p) => aoMudar({ mobilia: m, planejados: p })} />
    </div>
  );
}
