// Cálculo da rescisão no papel timbrado da imobiliária (Tiago, 05/12/2026): logo e cores da personalização do laudo
// (white label), dados da imobiliária no cabeçalho, extrato e saldo. Página solta para imprimir ou salvar em PDF.
import { useParams } from 'react-router-dom';
import { Carregando, Erro, useCarregar } from '../../ui/comum';
import { carregarPersonalizacao } from '../../dados/personalizacao';
import { brl, carregarFicha, totalCalculo } from './dados';
import './rescisoes.css';

export default function CalculoTimbrado() {
  const { id = '' } = useParams();
  const f = useCarregar(async () => {
    const d = await carregarFicha(id);
    const p = d.imob ? await carregarPersonalizacao(d.imob.id, d.imob.nome).catch(() => null) : null;
    return { d, p };
  }, [id]);
  if (f.erro && !f.dados) return <Erro erro={f.erro} tentar={f.recarregar} />;
  if (!f.dados) return <Carregando />;
  const { d, p } = f.dados;
  const r = d.r;
  const itens = r.calculo?.itens ?? [];
  const t = totalCalculo(itens);
  const cor = d.imob?.cor_marca || p?.cor_primaria || '#182F50';
  const nome = p?.nome_exibicao || d.imob?.nome || 'Imobiliária';
  const hoje = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  return (
    <div className="rs-timbrado-fundo">
      <div className="rs-timbrado-barra nao-imprimir">
        <span>Cálculo no papel timbrado da {nome}. {r.calculo?.publicado ? '' : 'Rascunho: ainda não publicado no link.'}</span>
        <button className="btn btn-primario" onClick={() => window.print()}>Imprimir ou salvar em PDF</button>
      </div>
      <article className="rs-folha" style={{ ['--marca' as string]: cor }}>
        <header className="rs-folha-cab">
          {d.imob?.logo_url || p?.logo_url ? <img src={(d.imob?.logo_url || p?.logo_url) as string} alt={nome} /> : <div className="rs-folha-nome">{nome}</div>}
          <div className="rs-folha-dados">
            <b>{d.imob?.nome ?? nome}</b>
            {d.imob?.cnpj && <span>CNPJ {d.imob.cnpj}</span>}
            {d.imob?.creci && <span>CRECI {d.imob.creci}</span>}
            {d.imob?.endereco && <span>{d.imob.endereco}</span>}
            {[d.imob?.resc_tel, d.imob?.resc_email].filter(Boolean).length > 0 && <span>{[d.imob?.resc_tel, d.imob?.resc_email].filter(Boolean).join(' · ')}</span>}
          </div>
        </header>
        <h1>Demonstrativo de rescisão</h1>
        <div className="rs-folha-sub">Rescisão nº {r.numero}{r.contrato ? ` · contrato ${r.contrato}` : ''}</div>
        <dl className="rs-folha-info">
          <dt>Imóvel</dt><dd>{r.imovel}</dd>
          <dt>Locatário</dt><dd>{r.inq_nome ?? '—'}</dd>
          <dt>Proprietário</dt><dd>{r.loc_nome ?? '—'}</dd>
          {r.chaves_em && <><dt>Entrega das chaves</dt><dd>{new Date(r.chaves_em).toLocaleDateString('pt-BR')}</dd></>}
          {r.aluguel != null && <><dt>Aluguel</dt><dd>{brl(r.aluguel)}</dd></>}
        </dl>
        <table className="rs-folha-tab">
          <thead><tr><th>Descrição</th><th>Locatário paga</th><th>Locatário recebe</th></tr></thead>
          <tbody>
            {itens.map((i, k) => <tr key={k}><td>{i.desc}</td><td>{i.tipo !== 'credito' ? brl(i.valor) : ''}</td><td>{i.tipo === 'credito' ? brl(i.valor) : ''}</td></tr>)}
            {!itens.length && <tr><td colSpan={3} style={{ textAlign: 'center', color: '#666' }}>Sem lançamentos.</td></tr>}
          </tbody>
          <tfoot>
            <tr><td>Totais</td><td>{brl(t.deb)}</td><td>{brl(t.cre)}</td></tr>
          </tfoot>
        </table>
        <div className="rs-folha-saldo"><span>{t.saldo >= 0 ? 'Saldo a pagar pelo locatário' : 'Saldo a devolver ao locatário'}</span><b>{brl(Math.abs(t.saldo))}</b></div>
        {r.calculo?.obs && <p className="rs-folha-obs">{r.calculo.obs}</p>}
        <p className="rs-folha-nota">Valores calculados com base no contrato de locação e na vistoria de saída. Dúvidas ou contestação pelo link de acompanhamento da rescisão.</p>
        <footer className="rs-folha-pe"><span>{hoje}</span><span>{nome}</span></footer>
      </article>
    </div>
  );
}
