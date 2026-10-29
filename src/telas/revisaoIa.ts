// Orquestra a revisão da IA no navegador: uma chamada por item (limite de tempo da
// Edge Function), 3 em paralelo, com progresso. Retoma de onde parou porque a lista
// do que falta vem das execuções já gravadas (rv_ia_execucoes).
import { useCallback, useEffect, useRef, useState } from 'react';
import { dados } from '../dados';
import { mensagemErro } from '../util';

const PARALELO = 3;
const JA_EM_ANDAMENTO = /em[_ ]andamento|já está revisando/i;
/** A revisão fechou no meio (alguém liberou): o resto da fila para, sem virar uma lista de erros. */
const FORA_DE_REVISAO = /não está aberta|fora_de_revisao/i;
export const MSG_LIBERADA_NO_MEIO = 'A vistoria foi liberada enquanto a IA revisava; os itens que faltavam não foram revisados.';

export interface ProgressoIa {
  rodando: boolean;
  feitos: number;
  total: number;
  erros: { item_id: string | null; erro: string }[];
  terminouAgora: boolean;
}

export function useRevisaoIa(vistoriaId: string, aoAvancar: () => void) {
  const [p, setP] = useState<ProgressoIa>({ rodando: false, feitos: 0, total: 0, erros: [], terminouAgora: false });
  const parar = useRef(false);
  const rodando = useRef(false);
  const avancar = useRef(aoAvancar);
  avancar.current = aoAvancar;

  useEffect(() => () => {
    parar.current = true;
  }, []);

  /** forcar: refaz itens já revisados ("Revisar de novo"). */
  const rodar = useCallback(async (pendentes: (string | null)[], forcar = false) => {
    if (rodando.current || !pendentes.length) return;
    rodando.current = true;
    parar.current = false;
    const fila = [...pendentes];
    // A passada geral (regras + texto inteiro) vai primeiro.
    fila.sort((a, b) => (a === null ? -1 : b === null ? 1 : 0));
    const erros: ProgressoIa['erros'] = [];
    let feitos = 0;
    let desdeRecarga = 0;
    setP({ rodando: true, feitos: 0, total: fila.length, erros: [], terminouAgora: false });

    const um = async (item: string | null) => {
      try {
        if (item === null) await dados.iaRevisarGeral(vistoriaId);
        else await dados.iaRevisarItem(vistoriaId, item, forcar);
      } catch (e) {
        const msg = mensagemErro(e);
        if (FORA_DE_REVISAO.test(msg)) {
          // liberada no meio da revisão: para tudo e avisa uma vez
          parar.current = true;
          if (!erros.some((x) => x.erro === MSG_LIBERADA_NO_MEIO)) erros.push({ item_id: item, erro: MSG_LIBERADA_NO_MEIO });
        } else if (!JA_EM_ANDAMENTO.test(msg)) {
          // Mesmo item já em revisão por outra pessoa/aba (o servidor recusa a duplicata): pula sem aviso de erro.
          erros.push({ item_id: item, erro: msg });
        }
      }
      feitos++;
      desdeRecarga++;
      setP((x) => ({ ...x, feitos, erros: [...erros] }));
      // Mostra os resultados aos poucos sem recarregar a cada item.
      if (desdeRecarga >= 6) {
        desdeRecarga = 0;
        avancar.current();
      }
    };

    if (fila[0] === null) await um(fila.shift()!);
    const trabalhadores = Array.from({ length: PARALELO }, async () => {
      while (fila.length && !parar.current) await um(fila.shift()!);
    });
    await Promise.all(trabalhadores);
    rodando.current = false;
    setP((x) => ({ ...x, rodando: false, terminouAgora: !parar.current }));
    avancar.current();
  }, [vistoriaId]);

  const pausar = useCallback(() => {
    parar.current = true;
  }, []);

  return { progresso: p, rodar, pausar };
}
