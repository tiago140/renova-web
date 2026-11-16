// Reordenar os ambientes da vistoria (Tiago 16/11/2026), principalmente em equipe: cada vistoriador cria os seus e a
// ordem final sai misturada. A ordem vale para o laudo (PDF e web), o link público e a contestação. Só a equipe Renova.
import { useState } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso } from './comum';

export function ReordenarAmbientes({ vistoriaId, ambientes, liberada, aoMudar }: {
  vistoriaId: string; ambientes: { id: string; nome: string; numero: number }[]; liberada?: boolean; aoMudar: () => void;
}) {
  const aviso = useAviso();
  const [aberto, setAberto] = useState(false);
  const [ordem, setOrdem] = useState(ambientes);
  const [salvando, setSalvando] = useState(false);
  const [arrastando, setArrastando] = useState<number | null>(null);
  const mudou = ordem.some((a, i) => a.id !== ambientes[i]?.id);

  function mover(de: number, para: number) {
    if (para < 0 || para >= ordem.length || de === para) return;
    const nova = ordem.slice();
    const [x] = nova.splice(de, 1);
    nova.splice(para, 0, x);
    setOrdem(nova);
  }
  async function salvar() {
    setSalvando(true);
    try {
      if (!DEMO) {
        const { error } = await sb().rpc('rv_reordenar_ambientes', { p_vistoria: vistoriaId, p_ids: ordem.map((a) => a.id) });
        if (error) throw new Error(error.message);
      }
      aviso('Ordem dos ambientes salva. O laudo passa a sair nesta ordem.');
      setAberto(false);
      aoMudar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  if (ambientes.length < 2) return null;
  return (
    <>
      <button type="button" className="btn btn-p btn-fantasma" title="Mudar a ordem dos ambientes no laudo" onClick={() => { setOrdem(ambientes); setAberto(true); }}>
        <Icone nome="lapis" tam={14} />Reordenar
      </button>
      {aberto && (
        <Modal titulo="Reordenar ambientes" aoFechar={() => setAberto(false)} largura={520} sujo={mudou}
          rodape={<>
            <button className="btn" disabled={salvando} onClick={() => setAberto(false)}>Cancelar</button>
            <button className="btn btn-primario" disabled={salvando || !mudou} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar ordem'}</button>
          </>}>
          <p className="suave pequeno" style={{ marginTop: 0 }}>Arraste, ou use as setas. A numeração dos ambientes e dos itens (1.1, 2.1…) acompanha a ordem nova.</p>
          {liberada && <div className="aviso aviso-erro pequeno" style={{ marginBottom: 10 }}><Icone nome="alerta" /><span>Este laudo já foi liberado: quem recebeu o PDF antigo tem os itens com outra numeração.</span></div>}
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {ordem.map((a, i) => (
              <li key={a.id} draggable onDragStart={() => setArrastando(i)} onDragEnd={() => setArrastando(null)}
                onDragOver={(e) => { e.preventDefault(); if (arrastando !== null && arrastando !== i) { mover(arrastando, i); setArrastando(i); } }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--line)', borderRadius: 8, padding: '7px 10px', background: arrastando === i ? 'var(--azul-claro)' : '#fff', cursor: 'grab' }}>
                <span className="forte" style={{ width: 26, textAlign: 'right', color: 'var(--azul)' }}>{i + 1}</span>
                <span className="cresce cortar">{a.nome}</span>
                {a.numero !== i + 1 && <span className="suave mini">era {a.numero}</span>}
                <button type="button" className="btn btn-icone btn-fantasma" aria-label={`Subir ${a.nome}`} disabled={i === 0} onClick={() => mover(i, i - 1)}>▲</button>
                <button type="button" className="btn btn-icone btn-fantasma" aria-label={`Descer ${a.nome}`} disabled={i === ordem.length - 1} onClick={() => mover(i, i + 1)}>▼</button>
              </li>
            ))}
          </ol>
        </Modal>
      )}
    </>
  );
}
