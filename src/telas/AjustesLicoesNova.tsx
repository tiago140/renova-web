// Ajustes → Lições da NOVA: os achados que a equipe marcou como "Não é problema" e mandou ensinar.
// A painel-ia lê as ativas e manda junto ao revisar itens do mesmo tipo. Desligar não apaga.
import { useState } from 'react';
import { ligarLicao, listarLicoes, type Licao } from '../dados/licoesNova';
import { ROTULO_ACHADO } from '../ui/Selos';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { dataBr, mensagemErro } from '../util';

export default function AjustesLicoesNova() {
  const aviso = useAviso();
  const l = useCarregar(() => listarLicoes(), []);
  const [filtro, setFiltro] = useState('');
  const [mudando, setMudando] = useState<string | null>(null);

  async function trocar(x: Licao) {
    setMudando(x.id);
    try {
      await ligarLicao(x.id, !x.ativa);
      aviso(x.ativa ? 'Lição desligada: a NOVA deixa de usar.' : 'Lição ligada de novo.');
      l.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setMudando(null);
    }
  }

  const f = filtro.trim().toLowerCase();
  const lista = (l.dados ?? []).filter((x) => !f || `${x.item_nome ?? ''} ${x.achado} ${x.motivo}`.toLowerCase().includes(f));
  const ativas = (l.dados ?? []).filter((x) => x.ativa).length;

  return (
    <section className="card pilha" style={{ maxWidth: 980 }}>
      <div>
        <h2 style={{ margin: 0 }}>Lições da NOVA</h2>
        <div className="suave pequeno">
          Cada vez que alguém marca um achado da IA como <b>Não é problema</b> e deixa “Ensinar a NOVA” ligado, o caso entra aqui.
          Nas próximas revisões a NOVA recebe as lições do mesmo tipo de item (as 8 mais recentes) e não aponta de novo a mesma coisa.
          Se uma lição estiver errada, desligue.
        </div>
      </div>
      {l.erro ? <Erro erro={l.erro} tentar={l.recarregar} /> : !l.dados ? <Carregando /> : (
        <>
          <div className="linha" style={{ gap: 8 }}>
            <span className="pequeno"><b>{ativas}</b> ativa{ativas === 1 ? '' : 's'} de {l.dados.length}</span>
            <input className="cresce" placeholder="Buscar por item, achado ou motivo" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          </div>
          {!lista.length ? (
            <div className="suave pequeno">{l.dados.length ? 'Nada com essa busca.' : 'Nenhuma lição ainda.'}</div>
          ) : lista.map((x) => (
            <div key={x.id} className="linha" style={{ gap: 10, alignItems: 'flex-start', opacity: x.ativa ? 1 : 0.55, borderTop: '1px solid var(--borda)', paddingTop: 8 }}>
              <div className="cresce pequeno">
                <div><b>{x.item_nome || 'Laudo inteiro'}</b> · {ROTULO_ACHADO[x.tipo] ?? x.tipo.replace(/_/g, ' ')} <span className="suave mini">· {dataBr(x.criado_em)} · {x.por}</span></div>
                <div className="suave">Achado: {x.achado}</div>
                <div>Não é problema porque: <b>{x.motivo}</b></div>
              </div>
              <button className="btn btn-p" disabled={mudando === x.id} onClick={() => trocar(x)}>{x.ativa ? 'Desligar' : 'Ligar'}</button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
