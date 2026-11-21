// A vistoria aberta (Revisão) conversando com a área de Correção (Tiago, 21/11/2026):
//  - marca "estou nesta vistoria" (de 30 em 30 s; sai ao fechar a aba) e mostra quem mais está nela;
//  - recarrega sozinha quando a vistoria muda em outra aba ou com outra pessoa (sem perder o que está na tela);
//  - "Correção concluída": manda a vistoria para "Aguardando liberação" na área de Correção.
import { useCallback, useEffect, useRef, useState } from 'react';
import { concluirCorrecao, ha, idAba, marcarPresenca, ouvirCorrecao, type PresencaVistoria } from '../dados/correcao';
import { Icone } from './Icone';
import { useAviso } from './comum';
import { mensagemErro } from '../util';

export function useCorrecaoNaRevisao(id: string, ativo: boolean, recarregar: () => void) {
  const [estado, setEstado] = useState<PresencaVistoria | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null);
  const vivo = useRef(true);
  const lerPresenca = useCallback(() => {
    marcarPresenca(id, idAba()).then((r) => { if (vivo.current) setEstado(r); }, () => { /* sem a função no banco: segue sem presença */ });
  }, [id]);

  useEffect(() => {
    vivo.current = true;
    if (!ativo || !id) return;
    const aba = idAba();
    lerPresenca();
    const iv = setInterval(lerPresenca, 30000);
    const sair = () => { void marcarPresenca(id, aba, true).catch(() => undefined); };
    window.addEventListener('pagehide', sair);
    return () => { vivo.current = false; clearInterval(iv); window.removeEventListener('pagehide', sair); sair(); };
  }, [id, ativo, lerPresenca]);

  useEffect(() => {
    if (!ativo || !id) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    let ultimo = 0;
    const parar = ouvirCorrecao((_vid, oQue) => {
      if (oQue === 'rv_correcao_presenca') { lerPresenca(); return; } // alguém entrou ou saiu: só a faixa de presença
      if (t) return;
      // no máximo uma recarga a cada 4 s (a NOVA corrigindo gera muitas mudanças seguidas)
      t = setTimeout(() => {
        t = null; ultimo = Date.now();
        recarregar(); lerPresenca(); setAtualizadoEm(Date.now());
      }, Math.max(1200, 4000 - (Date.now() - ultimo)));
    }, { vistoriaId: id });
    return () => { parar(); if (t) clearTimeout(t); };
  }, [id, ativo, recarregar, lerPresenca]);

  const concluir = useCallback(async (ok: boolean) => {
    await concluirCorrecao(id, ok);
    lerPresenca();
  }, [id, lerPresenca]);

  return {
    outros: (estado?.presentes ?? []).filter((x) => !x.eu),
    concluidaEm: estado?.correcao_ok_em ?? null,
    concluidaPor: estado?.correcao_ok_por ?? null,
    disponivel: !!estado,
    concluir, atualizadoEm,
  };
}

/** Botão "Correção concluída" (vai para "Aguardando liberação" na área de Correção). */
export function BotaoConcluirCorrecao({ c }: { c: ReturnType<typeof useCorrecaoNaRevisao> }) {
  const aviso = useAviso();
  const [salvando, setSalvando] = useState(false);
  if (!c.disponivel) return null;
  const feita = !!c.concluidaEm;
  async function trocar() {
    setSalvando(true);
    try {
      await c.concluir(!feita);
      aviso(feita ? 'Correção reaberta.' : 'Correção concluída: a vistoria foi para “Aguardando liberação”.');
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  return (
    <button className={`btn${feita ? ' ativo' : ''}`} disabled={salvando} onClick={trocar} aria-pressed={feita}
      title={feita ? `Concluída por ${c.concluidaPor ?? '—'} ${ha(c.concluidaEm)} — clique para reabrir` : 'Marca que a correção acabou: na área de Correção ela passa para “Aguardando liberação”'}>
      <Icone nome={feita ? 'desfazer' : 'ok'} />{feita ? 'Correção concluída · reabrir' : 'Correção concluída'}
    </button>
  );
}

/** Faixa: quem mais está nesta vistoria agora, e o aviso de que ela foi atualizada por fora. */
export function FaixaCorrecao({ c }: { c: ReturnType<typeof useCorrecaoNaRevisao> }) {
  const [, setTick] = useState(0);
  useEffect(() => { const iv = setInterval(() => setTick((n) => n + 1), 5000); return () => clearInterval(iv); }, []);
  const recente = c.atualizadoEm && Date.now() - c.atualizadoEm < 8000;
  if (!c.outros.length && !recente) return null;
  return (
    <div className="linha" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
      {c.outros.length > 0 && (
        <div className="aviso" role="status" style={{ margin: 0 }}>
          <Icone nome="pessoas" />
          <span>
            <b>{c.outros.map((x) => x.nome ?? x.email).join(', ')}</b> {c.outros.length > 1 ? 'também estão' : 'também está'} nesta vistoria
            {' '}(aberta {ha(c.outros[0]!.desde)}). Combinem quem corrige o quê; o que um fizer aparece para o outro.
          </span>
        </div>
      )}
      {recente && <span className="selo selo-azul" role="status"><Icone nome="refazer" tam={14} />Atualizada agora com o que foi feito em outra aba</span>}
    </div>
  );
}
