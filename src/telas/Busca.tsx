import { Link, useSearchParams } from 'react-router-dom';
import { useConta } from '../conta';
import { dados } from '../dados';
import { Topo } from '../ui/Layout';
import { Icone, type NomeIcone } from '../ui/Icone';
import { Carregando, Erro, Vazio, useCarregar } from '../ui/comum';

const ICONE: Record<string, NomeIcone> = { agendamento: 'agenda', vistoria: 'vistoria', imovel: 'imovel', rescisao: 'chave' };
const ROTULO: Record<string, string> = { agendamento: 'Agendamento', vistoria: 'Vistoria', imovel: 'Imóvel', rescisao: 'Rescisão' };

export default function Busca() {
  const conta = useConta();
  const [qs] = useSearchParams();
  const q = qs.get('q') ?? '';
  const r = useCarregar(() => dados.buscar(q, conta.escopo), [q, conta.escopo.imobId], [q, conta.escopo.imobId], { aoVivo: 30000 });
  return (
    <>
      <Topo titulo="Busca" sub={q ? `Resultados para “${q}”` : 'Digite o código (ex.: REVIST-2026-00042) ou parte do endereço'} />
      {r.erro ? <Erro erro={r.erro} tentar={r.recarregar} /> : r.carregando && !r.dados ? <Carregando /> : !r.dados?.length ? (
        <div className="card"><Vazio texto={q ? 'Nada encontrado.' : 'Use a busca no topo da tela.'} icone="busca" /></div>
      ) : (
        <div>
          {r.dados.map((x, k) => (
            <Link key={k} to={x.link} className="item-lista">
              <Icone nome={ICONE[x.tipo] ?? 'info'} />
              <div className="cresce">
                <div className="linha" style={{ gap: 6 }}>
                  <span className="selo">{ROTULO[x.tipo] ?? x.tipo}</span>
                  {x.codigo_rv && <span className="codigo-mini">{x.codigo_rv}</span>}
                </div>
                <div className="forte" style={{ marginTop: 4 }}>{x.titulo}</div>
                <div className="suave pequeno">{x.detalhe}</div>
              </div>
              <Icone nome="avancar" />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
