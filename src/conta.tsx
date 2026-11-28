import { createContext, useContext } from 'react';
import type { Escopo } from './dados/api';
import type { ImobDoUsuario, Perfil } from './dados/tipos';

export interface Conta {
  perfil: Perfil;
  gestor: boolean;
  /** ADM master: libera a vistoria concluída mesmo com pendências, corrige laudo assinado e imprime em qualquer situação. */
  master: boolean;
  /** Tela simplificada (MODO_SIMPLES): sem gráficos e com poucos filtros. */
  simples: boolean;
  imob: ImobDoUsuario | null; // imobiliária escolhida (perfil imobiliária)
  trocarImob: (id: string) => void;
  escopo: Escopo; // {} para gestor; {imobId} para imobiliária
  sair: () => void;
}

export const ContaCtx = createContext<Conta | null>(null);
export function useConta(): Conta {
  const c = useContext(ContaCtx);
  if (!c) throw new Error('Conta fora do contexto');
  return c;
}
