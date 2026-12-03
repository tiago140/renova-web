// Painel aberto dentro do portal Gestão Renova (iframe da mesma origem): algumas telas são do portal
// (agenda do dia, PDFs das rescisões, Configurações e Cadastros, check-ins, indicadores financeiros).
// Estes atalhos pedem ao portal para abri-las. O portal informa quais telas a pessoa pode abrir
// (mensagem "portal-telas"); atalho para tela fora do acesso dela não aparece.
import { useSyncExternalStore } from 'react';

export const noPortal = typeof window !== 'undefined' && window.parent !== window;

export type TelaPortal = 'agenda' | 'vpdfs' | 'config' | 'cadastros' | 'localizacao' | 'painel' | 'equipe' | 'imobiliarias' | 'avulsas';

let telas: Set<string> | null = null; // null = o portal ainda não informou
const ouvintes = new Set<() => void>();

if (noPortal) {
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || e.source !== window.parent) return;
    const d = e.data as { rv?: string; telas?: unknown };
    if (d?.rv !== 'portal-telas' || !Array.isArray(d.telas)) return;
    telas = new Set(d.telas.map(String));
    ouvintes.forEach((f) => f());
  });
}

export function irNoPortal(tab: TelaPortal, extra: Record<string, string> = {}) {
  window.parent.postMessage({ rv: 'portal-ir', tab, ...extra }, window.location.origin);
}

/** Dentro do portal e com acesso a esta tela dele (até o portal informar, mostra). */
export function usePodeNoPortal(tab: TelaPortal): boolean {
  const t = useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => telas);
  return noPortal && (t === null || t.has(tab));
}
