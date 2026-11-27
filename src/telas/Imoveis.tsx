import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { FormImovel, ResumoImovel } from '../ui/Imovel';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useCarregar } from '../ui/comum';
import { ROTULO_MOBILIA, enderecoLinha, formatarCep, rotuloTipo } from '../util';
import type { Imovel } from '../dados/tipos';

export default function Imoveis() {
  const conta = useConta();
  const navegar = useNavigate();
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [novo, setNovo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca), 300);
    return () => clearTimeout(t);
  }, [busca]);
  // Cada imobiliária tem a sua base de imóveis (Tiago 16/11/2026): a equipe Renova filtra por imobiliária e, em
  // "Todas", vê a lista separada em um bloco por imobiliária. A imobiliária continua vendo só a dela.
  const [filtro, setFiltro] = useState('');
  const escopo = conta.gestor && filtro ? { ...conta.escopo, imobId: filtro } : conta.escopo;
  const { dados: lista, erro, carregando, recarregar } = useCarregar(() => dados.buscarImoveis(termo, escopo), [termo, escopo.imobId]);
  const imobs = useCarregar(() => (conta.gestor ? dados.imobiliarias() : Promise.resolve([])), [conta.gestor]);
  const nomeImob = (id: string | null) => imobs.dados?.find((i) => i.id === id)?.nome ?? '';
  const rotuloImob = (i: Imovel) => nomeImob(i.imob_id) || (i as { imobiliaria?: string }).imobiliaria || 'Sem imobiliária';
  // total por imobiliária: da lista completa (sem busca e sem filtro); a busca do servidor devolve no máximo 50
  const [totais, setTotais] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!conta.gestor || termo || filtro || !lista) return;
    if (lista.length >= 50) return setTotais(null);
    const t: Record<string, number> = {};
    for (const i of lista) t[i.imob_id ?? ''] = (t[i.imob_id ?? ''] ?? 0) + 1;
    setTotais(t);
  }, [lista, termo, filtro, conta.gestor]);
  const grupos = useMemo(() => {
    if (!lista) return [];
    if (!conta.gestor || filtro) return [{ nome: '', itens: lista }];
    const m = new Map<string, Imovel[]>();
    for (const i of lista) { const n = rotuloImob(i); m.set(n, [...(m.get(n) ?? []), i]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([nome, itens]) => ({ nome, itens }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, filtro, conta.gestor, imobs.dados]);
  const opcoesImob = [...(imobs.dados ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  // Última vistoria de cada imóvel e "Agendar" já preenchido (pedido do ADM, Tiago 26/11/2026: como na Guess).
  const idsLista = (lista ?? []).map((i) => i.id).join(',');
  const ultimas = useCarregar(async () => {
    if (DEMO || !idsLista) return {} as Record<string, { tipo: string; data: string; codigo_rv: string | null; liberada: boolean }>;
    const r = await sb().rpc('rv_imoveis_ultima_vistoria', { p_ids: idsLista.split(',') });
    return r.error ? {} : (r.data as Record<string, { tipo: string; data: string; codigo_rv: string | null; liberada: boolean }>);
  }, [idsLista]);
  const ultima = (i: Imovel) => ultimas.dados?.[i.id];
  const textoUltima = (i: Imovel) => { const u = ultima(i); return u ? `${rotuloTipo(u.tipo.toUpperCase())} em ${u.data.split('-').reverse().join('/')}${u.codigo_rv ? ` · ${u.codigo_rv}` : ''}` : '—'; };
  const sugerido = (i: Imovel) => { const t = (ultima(i)?.tipo ?? '').toLowerCase(); return t.startsWith('entr') ? 'SAIDA' : t.startsWith('said') ? 'REVISTORIA' : 'ENTRADA'; };
  const agendar = (i: Imovel) => navegar(`/agenda/novo?imovel=${encodeURIComponent(i.id)}&tipo=${sugerido(i)}`);

  return (
    <>
      <Topo titulo="Imóveis" sub={conta.gestor ? 'Cada imobiliária tem a sua base de imóveis' : 'Os imóveis da sua imobiliária'}>
        {conta.gestor && <button className="btn btn-primario" onClick={() => setNovo(true)}><Icone nome="mais_" />Novo imóvel</button>}
      </Topo>
      <div className="linha" style={{ marginBottom: 14, gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {conta.gestor && (
          <select className="entrada" style={{ maxWidth: 320 }} value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Imobiliária">
            <option value="">Todas as imobiliárias</option>
            {opcoesImob.map((i) => <option key={i.id} value={i.id}>{i.nome}{totais ? ` (${totais[i.id] ?? 0})` : ''}</option>)}
          </select>
        )}
        <div className="busca cresce" style={{ maxWidth: 520, minWidth: 240 }}>
          <Icone nome="busca" />
          <input className="entrada" placeholder={filtro ? `Buscar em ${nomeImob(filtro) || 'imobiliária'} (código do contrato, endereço…)` : 'Buscar por código do contrato, endereço, CEP ou bairro'} value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <FalhaAtualizar erro={erro} dados={lista} tentar={recarregar} />
      {erro && !lista ? <Erro erro={erro} tentar={recarregar} /> : carregando && !lista ? <Carregando /> : !lista?.length ? (
        <div className="card"><Vazio texto={termo ? 'Nenhum imóvel encontrado.' : filtro ? 'Esta imobiliária ainda não tem imóvel cadastrado.' : 'Nenhum imóvel cadastrado ainda.'} icone="imovel" /></div>
      ) : (
        <>
          {grupos.map((g) => (
            <section key={g.nome || 'unico'} style={{ marginBottom: 18 }}>
              {g.nome && (
                <div className="linha-entre" style={{ margin: '0 2px 8px' }}>
                  <h2 style={{ margin: 0, fontSize: 16 }}>{g.nome}</h2>
                  <span className="selo selo-azul">{g.itens.length} {g.itens.length === 1 ? 'imóvel' : 'imóveis'}</span>
                </div>
              )}
              <div className="card card-tabela tabela-desk">
                <table className="tabela" style={{ tableLayout: 'fixed' }}>
                  <thead><tr><th style={{ width: '30%' }}>Endereço</th><th style={{ width: '11%' }}>Contrato</th><th style={{ width: '17%' }}>Bairro / cidade</th><th style={{ width: '12%' }}>Tipo</th><th style={{ width: '17%' }}>Última vistoria</th><th style={{ width: 120 }}></th></tr></thead>
                  <tbody>
                    {g.itens.map((i) => (
                      <tr key={i.id} className="clicavel" onClick={() => navegar(`/imoveis/${i.id}`)}>
                        <td><Link to={`/imoveis/${i.id}`} className="forte" style={{ color: 'var(--texto)' }}>{enderecoLinha(i)}</Link>{i.cep && <div className="suave mini">CEP {formatarCep(i.cep)}</div>}</td>
                        <td className="forte">{i.codigo_imobiliaria || <span className="suave">—</span>}</td>
                        <td>{[i.bairro, i.cidade].filter(Boolean).join(' · ')}</td>
                        <td style={{ textTransform: 'capitalize' }}>{i.tipo ?? '—'}{i.m2 ? ` · ${i.m2} m²` : ''}<div className="suave mini" style={{ textTransform: 'none' }}>{i.mobilia ? ROTULO_MOBILIA[i.mobilia] : ''}{i.planejados ? ' + planejados' : ''}</div></td>
                        <td>{textoUltima(i)}</td>
                        <td onClick={(e) => e.stopPropagation()}><button className="btn btn-p btn-primario" onClick={() => agendar(i)} title={`Agendar vistoria para este imóvel (sugestão: ${rotuloTipo(sugerido(i))})`}><Icone nome="agenda" tam={14} />Agendar</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="lista-cards">
                {g.itens.map((i) => (
                  <div key={i.id} className="item-lista"><Link to={`/imoveis/${i.id}`} className="cresce" style={{ color: 'inherit', textDecoration: 'none', minWidth: 0 }}><ResumoImovel i={i} /><div className="suave mini">Última vistoria: {textoUltima(i)}</div></Link>
                    <button className="btn btn-p btn-primario" onClick={() => agendar(i)}><Icone nome="agenda" tam={14} />Agendar</button></div>
                ))}
              </div>
            </section>
          ))}
          {lista.length >= 50 && <p className="suave pequeno">Mostrando os 50 primeiros. Escolha uma imobiliária ou use a busca para ver os demais.</p>}
        </>
      )}
      {novo && (
        <Modal titulo="Novo imóvel" aoFechar={() => setNovo(false)} largura={760} sujo>
          <FormImovel inicial={filtro ? { imob_id: filtro } : undefined} textoSalvar="Cadastrar imóvel" aoCancelar={() => setNovo(false)} aoSalvar={(i) => navegar(`/imoveis/${i.id}`)} />
        </Modal>
      )}
    </>
  );
}
