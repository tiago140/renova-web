// Ponto único de acesso a dados do painel interno: escolhe Supabase ou demonstração.
import { DEMO } from '../config';
import type { Dados } from './api';

let atual: Dados | null = null;

export async function iniciarDados(): Promise<Dados> {
  atual ??= DEMO ? (await import('./demo')).dadosDemo : (await import('./real')).real;
  return atual;
}

/** Use depois de iniciarDados() (o App interno espera por ela antes de desenhar). */
export const dados: Dados = new Proxy({} as Dados, {
  get(_alvo, chave) {
    if (!atual) throw new Error('Dados ainda não iniciados.');
    const v = (atual as unknown as Record<string | symbol, unknown>)[chave];
    return typeof v === 'function' ? v.bind(atual) : v;
  },
});

export type { Agendado, AgendamentoDaRescisao, Dados, NovoLink, RespostaExtra, Sessao } from './api';
