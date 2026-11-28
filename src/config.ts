// Configuração lida das variáveis de build (Vercel / arquivo .env local).
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
/** Endereço público do painel (igual a rv_ajustes.painel_url), para mensagens enviadas às imobiliárias. */
export const URL_PAINEL = 'https://portal.renovavistoria.com.br/painel/';
export const URL_FUNCAO_PUBLICA = `${SUPABASE_URL}/functions/v1/painel-publico`;

/** Modo demonstração: dados fictícios, sem login. VITE_DEMO=1 ou ?demo=1 (vale até fechar a aba; ?demo=0 desliga). */
function lerDemo(): boolean {
  if (import.meta.env.VITE_DEMO === '1') return true;
  try {
    const p = new URLSearchParams(window.location.search).get('demo');
    if (p === '1') sessionStorage.setItem('rv_demo', '1');
    if (p === '0') sessionStorage.removeItem('rv_demo');
    return sessionStorage.getItem('rv_demo') === '1';
  } catch {
    return false;
  }
}
export const DEMO = lerDemo();

/**
 * Painel aberto dentro do portal Gestão Renova (tela "Operação vistorias", num iframe do próprio portal).
 * Nesse caso o portal desenha a barra e o menu; o painel mostra só o conteúdo.
 */
function lerEmbutido(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true; // acesso ao topo negado = está dentro de outra página
  }
}
export const EMBUTIDO = lerEmbutido();

/** Endereços do portal (mesmo site): as quatro entradas do menu único. */
export const PORTAL = {
  inicio: '/',
  painel: (rota: string) => `/#painelv=${encodeURIComponent(rota)}`,
  comparativo: '/#comparativo',
  sistema: '/#sistema',
  universidade: '/universidade/',
  logo: `${import.meta.env.BASE_URL}img/logo-dark-sm.png`,
  logoClaro: `${import.meta.env.BASE_URL}img/logo-sm.png`,
};

/** Tela simplificada (Tiago, 27/11/2026): só Agenda, Vistorias, Correções, Contestações e Cadastros, sem gráficos e
 *  com poucos filtros — cadastrar, imprimir, salvar e procurar. Por enquanto só o Luiz; para dar a outra pessoa, ponha
 *  o e-mail aqui e em gestao/app.js (MODO_SIMPLES) no portal. Na demonstração: ?simples=1. */
export const MODO_SIMPLES = ['contato@renovavistoria.com.br'];
/** Quem pode alternar entre a tela completa e a simplificada para testar (botão "Tela simples / Tela completa" na barra
 *  do portal; a escolha fica neste navegador, em localStorage 'rv.telaSimples'). Mesma lista em gestao/app.js. */
export const TESTE_SIMPLES = ['tiago@renovavistoria.com.br'];
export function telaSimplesLigada(): boolean {
  try { return localStorage.getItem('rv.telaSimples') === '1'; } catch { return false; }
}
