// Correção completa pelas fotos (Tiago, 07/12/2026). Só o ADM master pede (o banco confere: rv_completar_pedir).
// Roda INTEIRA NO SERVIDOR: esta janela só pede e acompanha; pode fechar a aba que o trabalho continua.
// A NOVA olha as fotos de cada item, parte do que o vistoriador já escreveu (ou escreve do zero, se estava vazio) e o
// texto entra como correção da IA "a conferir": quem revisa aceita ou desfaz item por item.
import { useEffect, useState } from 'react';
import { sb } from '../../dados/supabase';
import { DEMO } from '../../config';
import { Icone } from '../../ui/Icone';
import { Modal, useAviso } from '../../ui/comum';
import { mensagemErro } from '../../util';

interface Sit { vistoria_id: string; total: number; fila: number; fazendo: number; ok: number; igual: number; falhou: number; sem_foto: number }

async function situacao(ids: string[]): Promise<Sit[]> {
  if (DEMO) return ids.map((id) => ({ vistoria_id: id, total: 40, fila: 12, fazendo: 6, ok: 20, igual: 2, falhou: 0, sem_foto: 0 }));
  const r = await sb().rpc('rv_completar_situacao', { p_vistorias: ids });
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as Sit[];
}

export function ModalDescreverLote({ vistorias, aoFechar }: { vistorias: { id: string; codigo: string }[]; aoFechar: (mudou: boolean) => void }) {
  const aviso = useAviso();
  const ids = vistorias.map((v) => v.id);
  const [sits, setSits] = useState<Sit[] | null>(null);
  const [pedindo, setPedindo] = useState(false); const [pedido, setPedido] = useState(false);
  const [fora, setFora] = useState<{ codigo: string; motivo: string }[]>([]);
  const [erro, setErro] = useState('');

  // acompanha de 4 em 4 segundos (a fila é do servidor; já pode haver um pedido anterior andando)
  useEffect(() => {
    let vivo = true;
    const ler = () => situacao(ids).then((x) => { if (vivo) setSits(x); }).catch((e) => { if (vivo) setErro(mensagemErro(e)); });
    ler(); const iv = setInterval(ler, 4000);
    return () => { vivo = false; clearInterval(iv); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(',')]);

  async function pedir(refazer: boolean) {
    setPedindo(true); setErro('');
    try {
      if (!DEMO) {
        const r = await sb().rpc('rv_completar_pedir', { p_vistorias: ids, p_refazer: refazer });
        if (r.error) throw new Error(r.error.message);
        const j = (r.data ?? {}) as { na_fila?: number; fora?: { codigo: string; motivo: string }[] };
        setFora(j.fora ?? []);
        aviso(`${j.na_fila ?? 0} itens na fila da NOVA. Pode fechar esta janela: roda no servidor.`);
      }
      setPedido(true);
    } catch (e) { setErro(mensagemErro(e)); }
    setPedindo(false);
  }

  const de = (id: string) => sits?.find((s) => s.vistoria_id === id);
  const soma = (k: keyof Sit) => (sits ?? []).reduce((n, s) => n + (Number(s[k]) || 0), 0);
  const total = soma('total'); const prontos = soma('ok') + soma('igual') + soma('falhou') + soma('sem_foto'); const andando = soma('fila') + soma('fazendo');
  const jaRodou = total > 0 && andando === 0;
  return (
    <Modal titulo="Correção completa pelas fotos" largura={640} aoFechar={() => aoFechar(pedido || total > 0)}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={() => aoFechar(pedido || total > 0)}>Fechar</button>
          {andando === 0 && <button className="btn btn-primario" disabled={pedindo || !ids.length} onClick={() => pedir(jaRodou)}><Icone nome="ia" tam={16} />{pedindo ? 'Pedindo…' : jaRodou ? 'Refazer tudo' : `Corrigir ${ids.length} ${ids.length === 1 ? 'vistoria' : 'vistorias'}`}</button>}
        </>
      )}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ margin: 0 }}>A NOVA olha as fotos de <b>todos os itens com foto</b>: continua o que o vistoriador escreveu e escreve do zero o que ficou em branco. Cada texto entra como <b>"a conferir"</b>, para a revisão aceitar ou desfazer item por item.</p>
        <p className="suave pequeno" style={{ margin: 0 }}>Roda no servidor: pode fechar esta janela ou a aba. Vale para entrada e constatação ainda não liberadas.</p>
        {erro && <div className="aviso aviso-erro">{erro}</div>}
        {fora.length > 0 && <div className="aviso">Ficaram de fora: {fora.map((f) => `${f.codigo} (${f.motivo})`).join('; ')}.</div>}
        {total > 0 && (
          <>
            <div><b>{prontos} de {total}</b> itens prontos{andando ? ` · ${soma('fazendo')} em andamento, ${soma('fila')} na fila` : ' · terminou'}{soma('falhou') ? ` · ${soma('falhou')} com falha` : ''}</div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--line)', overflow: 'hidden' }}><div style={{ width: `${(100 * prontos) / total}%`, height: '100%', background: 'var(--brand)', transition: 'width .4s' }} /></div>
          </>
        )}
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {vistorias.map((v) => { const s = de(v.id); return (
            <li key={v.id}><b>{v.codigo}</b>{s ? `: ${s.ok} reescritos, ${s.igual} sem mudança${s.fila + s.fazendo ? `, ${s.fila + s.fazendo} faltando` : ''}${s.falhou ? `, ${s.falhou} com falha` : ''}${s.sem_foto ? `, ${s.sem_foto} sem foto no servidor` : ''}` : sits ? ': ainda não pedida' : ''}</li>
          ); })}
        </ul>
      </div>
    </Modal>
  );
}
