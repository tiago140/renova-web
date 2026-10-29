import { useEffect, useState } from 'react';
import { dados } from '../dados';
import type { Pessoa } from '../dados/tipos';
import { Icone } from './Icone';
import { Modal, useCarregar } from './comum';
import { cpfValido, formatarDocumento, mensagemErro, soDigitos } from '../util';

export function FormPessoa({ inicial, aoSalvar, aoCancelar }: { inicial?: Partial<Pessoa>; aoSalvar: (p: Pessoa) => void; aoCancelar: () => void }) {
  const [v, setV] = useState<Partial<Pessoa>>({ ...inicial });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setErro('');
    if (!v.nome?.trim()) return setErro('Informe o nome.');
    const doc = soDigitos(v.documento);
    if (doc && doc.length !== 11 && doc.length !== 14) return setErro('CPF tem 11 números e CNPJ tem 14.');
    if (doc.length === 11 && !cpfValido(doc)) return setErro('Este CPF não é válido. Confira os números.');
    setSalvando(true);
    try {
      aoSalvar(await dados.salvarPessoa({ ...v, nome: v.nome! }));
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal titulo={v.id ? 'Editar pessoa' : 'Nova pessoa'} aoFechar={aoCancelar} sujo={!v.id && !!(v.nome ?? '').trim()}
      rodape={<><button className="btn" onClick={aoCancelar}>Cancelar</button><button className="btn btn-marinho" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}>
      <label className="campo"><span>Nome completo</span><input value={v.nome ?? ''} onChange={(e) => setV({ ...v, nome: e.target.value })} autoFocus /></label>
      <div className="grade-2">
        <label className="campo"><span>CPF ou CNPJ</span><input inputMode="numeric" value={formatarDocumento(v.documento)} onChange={(e) => setV({ ...v, documento: soDigitos(e.target.value).slice(0, 14) })} /></label>
        <label className="campo"><span>WhatsApp</span><input inputMode="tel" value={v.whats ?? ''} onChange={(e) => setV({ ...v, whats: e.target.value })} placeholder="(19) 99999-0000" /></label>
      </div>
      <label className="campo"><span>E-mail</span><input type="email" value={v.email ?? ''} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
      {erro && <div className="aviso aviso-erro"><Icone nome="alerta" />{erro}</div>}
    </Modal>
  );
}

/** Campo para escolher uma pessoa (busca + cadastro rápido). */
export function EscolherPessoa({ rotulo, valor, aoMudar }: { rotulo: string; valor: Pessoa | null; aoMudar: (p: Pessoa | null) => void }) {
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(false);
  const [nova, setNova] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca), 250);
    return () => clearTimeout(t);
  }, [busca]);
  const r = useCarregar(() => (aberto ? dados.pessoas(termo) : Promise.resolve([] as Pessoa[])), [termo, aberto]);

  if (valor) {
    return (
      <div className="campo">
        <span>{rotulo}</span>
        <div className="linha" style={{ border: '1.5px solid var(--borda)', borderRadius: 12, padding: '6px 6px 6px 12px', background: '#fff', flexWrap: 'nowrap' }}>
          <Icone nome="pessoas" />
          <div className="cresce">
            <div className="forte cortar">{valor.nome}</div>
            <div className="suave mini">{[valor.documento && formatarDocumento(valor.documento), valor.whats].filter(Boolean).join(' · ') || 'sem documento'}</div>
          </div>
          <button type="button" className="btn btn-fantasma btn-p" onClick={() => aoMudar(null)}>Trocar</button>
        </div>
      </div>
    );
  }
  return (
    <div className="campo" style={{ position: 'relative' }}>
      <span>{rotulo}</span>
      <input value={busca} placeholder="Buscar por nome ou CPF" onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 200)} onChange={(e) => setBusca(e.target.value)} />
      {aberto && (
        <div className="card" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 10, padding: 6, marginTop: 4, maxHeight: 260, overflow: 'auto' }}>
          {(r.dados ?? []).slice(0, 8).map((p) => (
            <button type="button" key={p.id} className="btn btn-fantasma btn-bloco" style={{ justifyContent: 'flex-start', color: 'var(--texto)' }} onMouseDown={() => { aoMudar(p); setBusca(''); }}>
              {p.nome} <span className="suave mini">{p.documento ? formatarDocumento(p.documento) : ''}</span>
            </button>
          ))}
          <button type="button" className="btn btn-fantasma btn-bloco" style={{ justifyContent: 'flex-start' }} onMouseDown={() => setNova(true)}>
            <Icone nome="mais_" /> Cadastrar {busca ? `“${busca}”` : 'nova pessoa'}
          </button>
        </div>
      )}
      {nova && <FormPessoa inicial={{ nome: /\d/.test(busca) ? '' : busca, documento: /\d/.test(busca) ? soDigitos(busca) : null }} aoCancelar={() => setNova(false)} aoSalvar={(p) => { setNova(false); aoMudar(p); setBusca(''); }} />}
    </div>
  );
}
