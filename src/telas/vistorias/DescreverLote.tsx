// Descrever pelas fotos, em lote, os itens que ficaram SEM TEXTO (Tiago, 07/12/2026). Só o ADM master (o servidor confere:
// painel-ia, descrever_item). A NOVA escreve cada item do zero pelas fotos; o texto entra como correção da IA "a conferir"
// (origem ia, tipo fato, situação aplicada), então fica para a revisão humana aceitar ou desfazer item por item.
// Uma descrição por item, uma vez só (rv_ia_descricoes): repetir o lote não gasta de novo.
import { useEffect, useRef, useState } from 'react';
import { dados } from '../../dados';
import { sb } from '../../dados/supabase';
import { DEMO } from '../../config';
import { Icone } from '../../ui/Icone';
import { Modal, useAviso, useCarregar } from '../../ui/comum';
import { mensagemErro } from '../../util';

interface Alvo { vistoria_id: string; codigo: string; item_id: string; ambiente: string; item: string; estado: 'fila' | 'fazendo' | 'ok' | 'falhou'; msg?: string }
type Json = Record<string, unknown>;
const t = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

async function levantar(vistorias: { id: string; codigo: string }[]): Promise<Alvo[]> {
  if (DEMO) return vistorias.flatMap((v) => ['Teto', 'Paredes', 'Piso'].map((n, k) => ({ vistoria_id: v.id, codigo: v.codigo, item_id: `${v.id}-${k}`, ambiente: 'Sala', item: n, estado: 'fila' as const })));
  const saida: Alvo[] = [];
  for (const v of vistorias) {
    const [a, c] = await Promise.all([
      sb().from('app_vistorias').select('snapshot').eq('id', v.id).maybeSingle(),
      sb().from('rv_correcoes').select('item_id, situacao').eq('vistoria_id', v.id).in('situacao', ['aplicada', 'aceita']),
    ]);
    if (a.error) throw new Error(a.error.message);
    const s = (a.data?.snapshot ?? {}) as { ambientes?: Json[]; itens?: Json[]; fotos?: Json[] };
    const comCorrecao = new Set((c.data ?? []).map((x) => x.item_id as string));
    const comFoto = new Set((s.fotos ?? []).filter((f) => t(f.storage_path) && !f.oculta && f.midia !== 'video').map((f) => t(f.item_id)));
    const amb = new Map((s.ambientes ?? []).map((x) => [t(x.id), [t(x.nome), t(x.complemento)].filter(Boolean).join(' ')]));
    for (const i of s.itens ?? []) {
      const id = t(i.id);
      if (!id || t(i.descricao) || comCorrecao.has(id) || !comFoto.has(id)) continue;
      saida.push({ vistoria_id: v.id, codigo: v.codigo, item_id: id, ambiente: amb.get(t(i.ambiente_id)) ?? '', item: t(i.nome) || 'Item', estado: 'fila' });
    }
  }
  return saida;
}

async function descreverEGravar(a: Alvo): Promise<void> {
  if (DEMO) { await new Promise((r) => setTimeout(r, 300)); return; }
  const r = await dados.iaDescreverItem(a.vistoria_id, a.item_id);
  const g = await sb().from('rv_correcoes').insert({
    vistoria_id: a.vistoria_id, item_id: a.item_id, ambiente: a.ambiente, item: a.item, texto_original: '', texto_corrigido: r.texto,
    por: 'IA', origem: 'ia', situacao: 'aplicada', tipo: 'fato',
    alteracoes: [{ tipo: 'fato', de: '', para: r.texto, motivo: 'item sem texto: descrito pela NOVA pelas fotos' }], avisos: r.avisos,
  });
  if (g.error) throw new Error(g.error.message);
}

export function ModalDescreverLote({ vistorias, aoFechar }: { vistorias: { id: string; codigo: string }[]; aoFechar: (mudou: boolean) => void }) {
  const aviso = useAviso();
  const lev = useCarregar(() => levantar(vistorias), [vistorias.map((v) => v.id).join(',')]);
  const [linhas, setLinhas] = useState<Alvo[] | null>(null);
  const [fase, setFase] = useState<'conferir' | 'rodando' | 'fim'>('conferir');
  const parar = useRef(false);
  // Enquanto roda, o navegador pergunta antes de recarregar ou fechar a aba: em 07/12/2026 o lote parou no 3º item
  // porque a página foi recarregada logo depois de começar.
  useEffect(() => {
    if (fase !== 'rodando') return;
    const segurar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', segurar);
    return () => window.removeEventListener('beforeunload', segurar);
  }, [fase]);
  const alvos = linhas ?? lev.dados ?? [];
  const feitos = alvos.filter((a) => a.estado === 'ok').length; const falhas = alvos.filter((a) => a.estado === 'falhou');
  const porVistoria = vistorias.map((v) => ({ ...v, n: alvos.filter((a) => a.vistoria_id === v.id).length }));

  async function rodar() {
    const lista = (lev.dados ?? []).map((a) => ({ ...a }));
    setLinhas(lista); setFase('rodando'); parar.current = false;
    const fila = lista.filter((a) => a.estado !== 'ok');
    await Promise.all(Array.from({ length: Math.min(3, fila.length) }, async () => {
      for (let a = fila.shift(); a && !parar.current; a = fila.shift()) {
        a.estado = 'fazendo'; setLinhas([...lista]);
        try { await descreverEGravar(a); a.estado = 'ok'; } catch (e) { a.estado = 'falhou'; a.msg = mensagemErro(e); }
        setLinhas([...lista]);
      }
    }));
    const okN = lista.filter((a) => a.estado === 'ok').length;
    aviso(`${okN} de ${lista.length} itens descritos pela NOVA. Ficaram como "a conferir" em cada vistoria.`, okN < lista.length);
    setFase('fim');
  }

  const mudou = alvos.some((a) => a.estado === 'ok');
  return (
    <Modal titulo="Descrever itens sem texto pelas fotos" largura={640} aoFechar={() => { parar.current = true; aoFechar(mudou); }} fixo={fase === 'rodando'}
      rodape={(
        <>
          <span className="cresce" />
          {fase === 'rodando' ? <button className="btn" onClick={() => { parar.current = true; }}>Parar depois dos que estão em andamento</button>
            : <button className="btn" onClick={() => aoFechar(mudou)}>{fase === 'fim' ? 'Fechar' : 'Cancelar'}</button>}
          {fase === 'conferir' && <button className="btn btn-primario" disabled={!alvos.length} onClick={rodar}><Icone nome="ia" tam={16} />Descrever {alvos.length} {alvos.length === 1 ? 'item' : 'itens'}</button>}
        </>
      )}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {lev.carregando && !lev.dados && <p className="suave">Procurando os itens sem texto em {vistorias.length} {vistorias.length === 1 ? 'vistoria' : 'vistorias'}…</p>}
        {!!lev.erro && <div className="aviso aviso-erro">{mensagemErro(lev.erro)}</div>}
        {lev.dados && (
          <>
            <p style={{ margin: 0 }}>A NOVA escreve, pelas fotos, só os itens que estão <b>sem texto e têm foto</b>. O que já foi escrito não muda. Cada texto entra como <b>"a conferir"</b>: quem revisa aceita ou desfaz, item por item.</p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{porVistoria.map((v) => <li key={v.id}><b>{v.codigo}</b>: {v.n} {v.n === 1 ? 'item' : 'itens'} sem texto</li>)}</ul>
            {!alvos.length && <div className="aviso">Nenhum item sem texto com foto nessas vistorias.</div>}
            {fase !== 'conferir' && (
              <>
                <div><b>{feitos} de {alvos.length}</b> descritos{falhas.length ? ` · ${falhas.length} com falha` : ''}{fase === 'rodando' ? ' · não recarregue nem feche esta aba até terminar' : ''}</div>
                <div style={{ height: 8, borderRadius: 4, background: 'var(--line)', overflow: 'hidden' }}><div style={{ width: `${alvos.length ? (100 * (feitos + falhas.length)) / alvos.length : 0}%`, height: '100%', background: 'var(--brand)' }} /></div>
                {falhas.length > 0 && <div className="pequeno" style={{ maxHeight: 140, overflow: 'auto' }}>{falhas.map((a) => <div key={a.vistoria_id + a.item_id}>{a.codigo} · {a.ambiente} › {a.item}: {a.msg}</div>)}</div>}
              </>
            )}
            {fase === 'conferir' && alvos.length > 0 && <p className="suave pequeno" style={{ margin: 0 }}>Leva em torno de 15 segundos por item, três de cada vez. Cada item é descrito uma vez só: se parar no meio, é só rodar de novo que ele continua de onde parou sem gastar em dobro.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
