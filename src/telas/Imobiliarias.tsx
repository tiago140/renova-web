import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { dados } from '../dados';
import { Topo } from '../ui/Layout';
import { Icone } from '../ui/Icone';
import { Carregando, Erro, FalhaAtualizar, Vazio, useCarregar } from '../ui/comum';
import { semAcento } from '../util';

export default function Imobiliarias() {
  const navegar = useNavigate();
  const { dados: lista, erro, carregando, recarregar } = useCarregar(() => dados.imobiliarias(), []);
  const [busca, setBusca] = useState('');
  const filtradas = useMemo(() => {
    const b = semAcento(busca.trim());
    return (lista ?? []).filter((i) => !b || semAcento(`${i.nome} ${i.cidade ?? ''} ${i.regiao ?? ''}`).includes(b));
  }, [lista, busca]);

  return (
    <>
      <Topo titulo="Imobiliárias" sub="Parceiras cadastradas no painel atual. Aqui você cria o acesso de cada uma." />
      <div className="busca" style={{ marginBottom: 14, maxWidth: 520 }}>
        <Icone nome="busca" />
        <input className="entrada" placeholder="Buscar por nome ou cidade" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <FalhaAtualizar erro={erro} dados={lista} tentar={recarregar} />
      {erro && !lista ? <Erro erro={erro} tentar={recarregar} /> : carregando && !lista ? <Carregando /> : !filtradas.length ? (
        <div className="card"><Vazio texto="Nenhuma imobiliária encontrada." icone="predio" /></div>
      ) : (
        <>
          <div className="card card-tabela tabela-desk">
            <table className="tabela">
              <thead><tr><th>Nome</th><th>Cidade</th><th>Região</th><th /></tr></thead>
              <tbody>
                {filtradas.map((i) => (
                  <tr key={i.id} className="clicavel" onClick={() => navegar(`/imobiliarias/${encodeURIComponent(i.id)}`)}>
                    <td><Link to={`/imobiliarias/${encodeURIComponent(i.id)}`} className="forte" style={{ color: 'var(--texto)' }}>{i.nome}</Link></td>
                    <td>{i.cidade ?? '—'}</td>
                    <td>{i.regiao ?? '—'}</td>
                    <td style={{ textAlign: 'right' }}><span className="btn btn-fantasma btn-p"><Icone nome="chave" tam={16} />Acessos</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lista-cards">
            {filtradas.map((i) => (
              <Link key={i.id} to={`/imobiliarias/${encodeURIComponent(i.id)}`} className="item-lista">
                <div className="cresce"><div className="forte">{i.nome}</div><div className="suave pequeno">{[i.cidade, i.regiao].filter(Boolean).join(' · ')}</div></div>
                <Icone nome="avancar" />
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
