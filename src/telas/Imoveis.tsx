import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { FormImovel, ResumoImovel } from '../ui/Imovel';
import { Carregando, Erro, FalhaAtualizar, Modal, Vazio, useCarregar } from '../ui/comum';
import { ROTULO_MOBILIA, enderecoLinha, formatarCep } from '../util';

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
  const { dados: lista, erro, carregando, recarregar } = useCarregar(() => dados.buscarImoveis(termo, conta.escopo), [termo, conta.escopo.imobId]);
  const imobs = useCarregar(() => (conta.gestor ? dados.imobiliarias() : Promise.resolve([])), [conta.gestor]);
  const nomeImob = (id: string | null) => imobs.dados?.find((i) => i.id === id)?.nome ?? '';

  return (
    <>
      <Topo titulo="Imóveis" sub="Cadastro único: cada endereço aparece uma vez só">
        {conta.gestor && <button className="btn btn-primario" onClick={() => setNovo(true)}><Icone nome="mais_" />Novo imóvel</button>}
      </Topo>
      <div className="busca" style={{ marginBottom: 14, maxWidth: 520 }}>
        <Icone nome="busca" />
        <input className="entrada" placeholder="Buscar por endereço, CEP, bairro ou código" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <FalhaAtualizar erro={erro} dados={lista} tentar={recarregar} />
      {erro && !lista ? <Erro erro={erro} tentar={recarregar} /> : carregando && !lista ? <Carregando /> : !lista?.length ? (
        <div className="card"><Vazio texto={termo ? 'Nenhum imóvel encontrado.' : 'Nenhum imóvel cadastrado ainda.'} icone="imovel" /></div>
      ) : (
        <>
          <div className="card card-tabela tabela-desk">
            <table className="tabela">
              <thead><tr><th>Endereço</th><th>Bairro / cidade</th><th>Tipo</th><th>Mobília</th>{conta.gestor && <th>Imobiliária</th>}</tr></thead>
              <tbody>
                {lista.map((i) => (
                  <tr key={i.id} className="clicavel" onClick={() => navegar(`/imoveis/${i.id}`)}>
                    <td><Link to={`/imoveis/${i.id}`} className="forte" style={{ color: 'var(--texto)' }}>{enderecoLinha(i)}</Link>{i.cep && <div className="suave mini">CEP {formatarCep(i.cep)}</div>}</td>
                    <td>{[i.bairro, i.cidade].filter(Boolean).join(' · ')}</td>
                    <td style={{ textTransform: 'capitalize' }}>{i.tipo ?? '—'}{i.m2 ? ` · ${i.m2} m²` : ''}</td>
                    <td>{i.mobilia ? ROTULO_MOBILIA[i.mobilia] : '—'}{i.planejados ? ' + planejados' : ''}</td>
                    {conta.gestor && <td>{nomeImob(i.imob_id) || (i as { imobiliaria?: string }).imobiliaria || '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lista-cards">
            {lista.map((i) => (
              <Link key={i.id} to={`/imoveis/${i.id}`} className="item-lista"><div className="cresce"><ResumoImovel i={i} /></div><Icone nome="avancar" /></Link>
            ))}
          </div>
        </>
      )}
      {novo && (
        <Modal titulo="Novo imóvel" aoFechar={() => setNovo(false)} largura={760} sujo>
          <FormImovel textoSalvar="Cadastrar imóvel" aoCancelar={() => setNovo(false)} aoSalvar={(i) => navegar(`/imoveis/${i.id}`)} />
        </Modal>
      )}
    </>
  );
}
