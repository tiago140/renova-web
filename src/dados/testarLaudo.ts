// Vistorias › Testar leitura de laudo (Tiago, 23/11/2026). Usa a mesma leitura da saída (função ler-laudo, NOVA):
// manda o PDF, recebe ambientes, itens (texto fiel), medidores, chaves, avisos e confiança. A leitura fica gravada em
// app_laudos_lidos (o gestor vê todas), para conferir depois. O PDF não é guardado.
import { DEMO } from '../config';
import { sb } from './supabase';

export interface ItemLido { numero: string; nome: string; texto: string; subitem: boolean; pai: string }
export interface AmbienteLido { numero: string; nome: string; itens: ItemLido[] }
export interface LaudoLido {
  tipo: string; data: string; empresa: string; codigoImovel: string; endereco: string; tipoImovel: string; vistoriador: string;
  ambientes: AmbienteLido[];
  medidores: { tipo: string; ligado: boolean | null; numero: string; leitura: string; naoPossui: boolean }[];
  chaves: { quantidade: number | null; descricao: string };
  consideracoes: string; avisos: string[]; confianca: string;
}
export interface LeituraFeita { id: string | null; salvo: boolean; laudo: LaudoLido; modelo: string }
export interface LeituraAntiga { id: string; nome_arquivo: string | null; tipo: string | null; endereco: string | null; confianca: string | null; criado_em: string; ambientes: number; itens: number }

function paraBase64(f: File): Promise<string> {
  return new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => falha(new Error('Não deu para abrir o arquivo.'));
    r.readAsDataURL(f);
  });
}

export async function lerLaudo(f: File): Promise<LeituraFeita> {
  if (f.size > 15 * 1024 * 1024) throw new Error('PDF grande demais (máx. ~15 MB).');
  if (DEMO) {
    await new Promise((r) => setTimeout(r, 1200));
    return { id: null, salvo: false, modelo: 'demo', laudo: demoLaudo(f.name) };
  }
  const pdfBase64 = await paraBase64(f);
  const { data, error } = await sb().functions.invoke('ler-laudo', { body: { pdfBase64, nomeArquivo: f.name } });
  if (error) {
    let msg = error.message;
    try {
      const corpo = await (error as { context?: Response }).context?.json();
      if (corpo?.erro) msg = corpo.erro;
    } catch { /* mantém a mensagem */ }
    if (/timeout|time.?out|504|546/i.test(msg)) msg = 'A leitura demorou demais (laudo muito grande). Tente de novo; se repetir, divida o PDF.';
    throw new Error(msg);
  }
  if ((data as { erro?: string })?.erro) throw new Error((data as { erro: string }).erro);
  return data as LeituraFeita;
}

export async function leiturasAntigas(): Promise<LeituraAntiga[]> {
  if (DEMO) return [];
  const { data, error } = await sb().from('app_laudos_lidos').select('id, nome_arquivo, tipo, endereco, confianca, criado_em, dados')
    .order('criado_em', { ascending: false }).limit(30);
  if (error) throw new Error(`Não foi possível ler as leituras: ${error.message}`);
  return (data ?? []).map((l: { id: string; nome_arquivo: string | null; tipo: string | null; endereco: string | null; confianca: string | null; criado_em: string; dados: LaudoLido | null }) => ({
    id: l.id, nome_arquivo: l.nome_arquivo, tipo: l.tipo, endereco: l.endereco, confianca: l.confianca, criado_em: l.criado_em,
    ambientes: l.dados?.ambientes?.length ?? 0, itens: (l.dados?.ambientes ?? []).reduce((n, a) => n + (a.itens?.length ?? 0), 0),
  }));
}

export async function leituraCompleta(id: string): Promise<LaudoLido | null> {
  if (DEMO) return null;
  const { data, error } = await sb().from('app_laudos_lidos').select('dados').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.dados ?? null) as LaudoLido | null;
}

function demoLaudo(nome: string): LaudoLido {
  return {
    tipo: 'entrada', data: '2023-09-13', empresa: 'Rede Vistorias Sorocaba', codigoImovel: 'Ap0969', endereco: 'Rua Professor Armando Rizzo, 440, bloco 1 ap 34 - Vila Almeida - Sorocaba/SP',
    tipoImovel: 'Apartamento', vistoriador: 'Vistoriador da empresa',
    ambientes: [
      { numero: '1', nome: 'Cozinha / Área de serviço', itens: [
        { numero: '1.1', nome: 'Piso', texto: 'Estado: Bom / Cor: Bege / Material: Cerâmica. Apresenta manchas e peças lascadas.', subitem: false, pai: '' },
        { numero: '1.2', nome: 'Parede', texto: 'Estado: Bom / Acabamento: Acetinado / Cor: Branco / Material: Alvenaria', subitem: false, pai: '' },
        { numero: '1.3', nome: 'Teto', texto: 'Estado: Novo / Acabamento: Fosco / Cor: Branco / Pintura: Nova', subitem: false, pai: '' },
      ] },
      { numero: '2', nome: 'Sala', itens: [
        { numero: '2.1', nome: 'Piso', texto: 'Estado: Bom / Cor: Marrom / Material: Cerâmica', subitem: false, pai: '' },
        { numero: '2.2', nome: 'Parede', texto: 'Estado: Novo / Cor: Amarelo. Apresenta irregularidades no acabamento da pintura.', subitem: false, pai: '' },
      ] },
    ],
    medidores: [{ tipo: 'energia', ligado: true, numero: '', leitura: '', naoPossui: false }],
    chaves: { quantidade: 2, descricao: '2 chaves simples' }, consideracoes: '',
    avisos: nome.includes('termo') ? ['PDF escaneado: algumas palavras podem ter sido lidas errado.'] : [], confianca: nome.includes('termo') ? 'media' : 'alta',
  };
}
