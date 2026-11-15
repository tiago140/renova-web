// Padrão de escrita da imobiliária (Tiago 15/11/2026): algumas imobiliárias têm um jeito próprio de escrever os itens
// do laudo. O texto daqui vai para a IA (botão Corrigir do app e revisão do painel) e vale mais que a forma do padrão
// Renova; a IA continua sem inventar nem tirar informação. Um texto por tipo de vistoria; vazio = padrão Renova.
import { useEffect, useState } from 'react';
import { dados } from '../dados';
import { mensagemErro } from '../util';
import { Carregando, Erro, useAviso, useCarregar } from './comum';

const TIPOS: [string, string][] = [['entrada', 'Entrada'], ['saida', 'Saída'], ['constatacao', 'Constatação'], ['revistoria', 'Revistoria']];
const MAX = 6000;

export function PadraoEscrita({ imobId }: { imobId: string }) {
  const aviso = useAviso();
  const carga = useCarregar(() => dados.padraoEscrita(imobId), [imobId]);
  const [salvos, setSalvos] = useState<Record<string, string | null> | null>(null);
  const [tipo, setTipo] = useState('entrada');
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (carga.dados) setSalvos(carga.dados); }, [carga.dados]);
  useEffect(() => { setTexto(salvos?.[tipo] ?? ''); }, [salvos, tipo]);

  if (carga.erro) return <section className="card"><h2>Padrão de escrita</h2><Erro erro={carga.erro} tentar={carga.recarregar} /></section>;
  if (!salvos) return <section className="card"><Carregando texto="Carregando o padrão de escrita…" /></section>;
  const original = salvos[tipo] ?? '';
  const mudou = texto.trim() !== original.trim();

  async function salvar(valor: string) {
    setSalvando(true);
    try {
      setSalvos(await dados.salvarPadraoEscrita(imobId, tipo, valor));
      aviso(valor.trim() ? 'Padrão de escrita salvo. Vale para as próximas correções da IA.' : 'Voltou ao padrão Renova neste tipo.');
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="card pilha">
      <div>
        <h2>Padrão de escrita</h2>
        <div className="suave pequeno">Jeito próprio desta imobiliária de escrever os itens do laudo. A IA segue estas regras ao corrigir (no app e na revisão do painel), sem inventar nem tirar informação. Em branco, vale o padrão Renova.</div>
      </div>
      <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
        {TIPOS.map(([k, rot]) => (
          <button key={k} className={`btn btn-p${tipo === k ? ' btn-primario' : ''}`} onClick={() => setTipo(k)} disabled={salvando}>
            {rot}{salvos[k] ? ' · próprio' : ''}
          </button>
        ))}
      </div>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, MAX))} rows={14} style={{ width: '100%', fontFamily: 'inherit' }}
        placeholder={'Regras e exemplos, em texto simples. Ex.:\n- Teto e paredes começam com "com pintura nova/usada na cor …".\n- Defeito entre parênteses junto do elemento: "maçaneta (com folga)".\n- Fecho: "em bom estado", "em bom estado de uso", "em bom estado de funcionamento".'} />
      <div className="linha-entre">
        <span className="suave pequeno">{texto.length} de {MAX} caracteres{original ? '' : ' · hoje no padrão Renova'}</span>
        <div className="linha" style={{ gap: 8 }}>
          {mudou && <button className="btn btn-p" onClick={() => setTexto(original)} disabled={salvando}>Desfazer</button>}
          <button className="btn btn-primario" onClick={() => salvar(texto)} disabled={salvando || !mudou}>{salvando ? 'Salvando…' : texto.trim() ? 'Salvar' : 'Salvar (volta ao padrão Renova)'}</button>
        </div>
      </div>
    </section>
  );
}
