import { rotuloSituacao } from '../util';

export const corSituacao = (s: string | null, revisor?: string | null) =>
  !s ? 'selo-aviso' : s === 'em_revisao' ? 'selo-laranja' : s === 'liberada' ? (revisor === 'IA' ? 'selo-azul' : 'selo-verde') : s === 'em_contestacao' ? 'selo-vermelho' : '';

/** s = null: vistoria ainda não concluída no app (sem revisão). */
export function SeloSituacao({ s, revisor }: { s: string | null; revisor?: string | null }) {
  return <span className={`selo ${corSituacao(s, revisor)}`}>{s ? rotuloSituacao(s, revisor) : 'Em andamento no app'}</span>;
}

export const ROTULO_GRAVIDADE: Record<string, string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
export const corGravidade = (g: string) => (g === 'alta' ? 'selo-vermelho' : g === 'media' ? 'selo-laranja' : 'selo-aviso');

export const ROTULO_ACHADO: Record<string, string> = {
  foto_sem_texto: 'Foto mostra algo fora do texto',
  texto_sem_foto: 'Texto sem foto que comprove',
  divergencia: 'Texto e foto não batem',
  faltou_descrever: 'Faltou descrever',
  estado: 'Estado de conservação',
  quantidade: 'Quantidade',
  padrao: 'Fora do padrão Renova',
  mudanca_nao_descrita: 'Mudança desde a entrada não descrita',
  reparo_ausente: 'Apontamento sem reparo',
  item_faltando: 'Item da entrada faltando',
  ambiente_vazio: 'Ambiente sem itens',
  nao_verificado: 'Item não verificado',
  sem_texto: 'Item sem texto',
  sem_foto: 'Item sem foto',
  fotos_em_x: 'Fotos em X',
  medidor: 'Medidores',
  chaves: 'Chaves',
  contradicao: 'Contradição no texto',
  outro: 'Outro',
};

/** Situação da contestação → [rótulo, cor do selo] (ficha da contestação e lista dentro da vistoria). */
export const SIT_CONTESTACAO: Record<string, [string, string]> = {
  aberta: ['Aberta', 'selo-vermelho'], respondida: ['Respondida', 'selo-verde'], encerrada: ['Encerrada', ''],
};
