// Vistorias › Importar entrada da Guess (Tiago, 23/11/2026). Banco: backend/supabase/sql/guess_importar_zip.sql.
// Tudo acontece no navegador: abre o ZIP, monta o retrato (dados/guess.ts), sobe as fotos para o bucket 'vistorias'
// (<vistoria>/painel/<foto>.jpg, .mini.jpg e .ia.jpg, igual às fotos incluídas pelo painel) e grava com
// rv_guess_importar. A vistoria fica 'importada': serve só de entrada para a saída do mesmo imóvel no app.
import { DEMO } from '../config';
import { abrirZip, type ArquivoDoZip } from './unzip';
import { infoDoNome, montarSnapshot, planejar, type FotoSubida, type GuessJson, type ResumoGuess, type TipoGuess } from './guess';
import { sb } from './supabase';

export interface ZipLido {
  nomeArquivo: string;
  json: GuessJson;
  arquivos: Map<string, ArquivoDoZip>;
  plano: Awaited<ReturnType<typeof planejar>>;
  codigo: string | null;
  tipo: TipoGuess;
  resumo: ResumoGuess;
}

export interface ImovelAchado { empresa: string; imovel: string; ultima: string | null; fonte: string; vezes: number }
export interface Importada { id: string; endereco: string; imobiliaria: string; tipo: string; feita_em: string | null; fotos: number; importada_em: string }

const PARALELO = 6;

export async function lerZipGuess(f: File): Promise<ZipLido> {
  const lista = await abrirZip(f);
  const js = lista.filter((a) => /\.json$/i.test(a.nome)).sort((a, b) => b.tamanho - a.tamanho)[0];
  if (!js) throw new Error('Este ZIP não tem o JSON da Guess. Exporte a vistoria com "JSON" marcado.');
  let json: GuessJson;
  try {
    json = JSON.parse(new TextDecoder().decode(await js.ler()));
  } catch {
    throw new Error('Não deu para ler o JSON deste ZIP.');
  }
  if (!json?.idvistoria || !Array.isArray(json.vistoriaambientes) || !Array.isArray(json.vistoriafotos)) {
    throw new Error('O JSON deste ZIP não parece ser de uma vistoria da Guess.');
  }
  const arquivos = new Map(lista.map((a) => [a.nome, a]));
  const plano = await planejar(json, new Set(arquivos.keys()));
  const info = infoDoNome(f.name);
  return { nomeArquivo: f.name, json, arquivos, plano, codigo: info.codigo, tipo: info.tipo ?? 'entrada', resumo: plano.resumo };
}

export async function buscarImoveis(codigo: string): Promise<ImovelAchado[]> {
  if (DEMO) {
    await new Promise((r) => setTimeout(r, 300));
    return codigo === '02599'
      ? [{ empresa: 'AE PATRIMÔNIO', imovel: '02599 - ID 307836 RUA JOAO WAGNER WEY 1565', ultima: '2026-11-19', fonte: 'agenda, cobrança', vezes: 2 }]
      : [];
  }
  const { data, error } = await sb().rpc('rv_guess_imoveis', { p_codigo: codigo });
  if (error) throw new Error(`Não foi possível procurar o imóvel: ${error.message}`);
  return (data ?? []) as ImovelAchado[];
}

export async function importadas(): Promise<Importada[]> {
  if (DEMO) return demoImportadas;
  const { data, error } = await sb().rpc('rv_guess_importadas', { p_limite: 50 });
  if (error) throw new Error(`Não foi possível ler as importadas: ${error.message}`);
  return (data ?? []) as Importada[];
}

const demoImportadas: Importada[] = [
  { id: 'demo-1', endereco: '01246 - AP7305 RUA ANTONIO AUGUSTO DO AMARAL CUSSIOL 58', imobiliaria: 'VALORIZA ASSESSORIA IMOBILIÁRIA', tipo: 'entrada',
    feita_em: '2026-11-18T09:12:00-03:00', fotos: 187, importada_em: '2026-11-23T10:40:00-03:00' },
];

function erroAmigavel(m: string): string {
  if (m.includes('ja_existe_vistoria_do_app')) return 'Este imóvel já tem esta vistoria feita pelo app; não foi substituída.';
  if (m.includes('imovel_sem_codigo')) return 'Escolha o imóvel (código e imobiliária) antes de importar.';
  if (m.includes('sem_permissao')) return 'Só a equipe da Renova (gestor) pode importar vistorias.';
  if (m.includes('sem_fotos')) return 'Nenhuma foto subiu. Confira a internet e tente de novo.';
  return m;
}

/** Sobe as fotos e grava. [progresso] recebe (feitas, total). Foto que falhar duas vezes fica de fora (avisa no fim). */
export async function importarZip(z: ZipLido, tipo: TipoGuess, imovel: { endereco: string; empresa: string; imovelId?: string | null },
  progresso: (feitas: number, total: number) => void): Promise<{ id: string; fotos: number; falharam: number; regravada: boolean }> {
  const v = z.plano.vistoriaId;
  const total = z.plano.fotos.length;
  const subidas = new Map<string, FotoSubida>();
  let feitas = 0, falharam = 0;
  progresso(0, total);
  if (DEMO) {
    for (const f of z.plano.fotos) {
      subidas.set(f.id, { id: f.id, storage_path: `${v}/painel/${f.id}.jpg`, sha256: 'demo', bytes: 1 });
      if (++feitas % 12 === 0 || feitas === total) { progresso(feitas, total); await new Promise((r) => setTimeout(r, 40)); }
    }
    return { id: v, fotos: feitas, falharam: 0, regravada: false };
  }
  const { prepararMidia } = await import('./midiaPainel');
  const st = sb().storage.from('vistorias');
  const subir = async (caminho: string, blob: Blob) => {
    const r = await st.upload(caminho, blob, { contentType: 'image/jpeg', upsert: false });
    // Já está lá (importação repetida: mesmos ids) → serve.
    if (r.error && !/exists|duplicate|409/i.test(`${r.error.message} ${(r.error as { statusCode?: string }).statusCode ?? ''}`)) throw r.error;
  };
  const fila = [...z.plano.fotos];
  const trabalhar = async () => {
    for (let f = fila.shift(); f; f = fila.shift()) {
      const arq = z.arquivos.get(f.arquivo);
      for (let tentativa = 0; tentativa < 2; tentativa++) {
        try {
          if (!arq) throw new Error('foto não está no ZIP');
          const bytes = await arq.ler();
          const m = await prepararMidia(new File([bytes as BlobPart], 'foto.jpg', { type: 'image/jpeg' }));
          const caminho = `${v}/painel/${f.id}.jpg`;
          await subir(caminho, m.arquivo);
          if (m.mini) await subir(caminho.replace(/\.jpg$/, '.mini.jpg'), m.mini).catch(() => undefined);
          if (m.ia) await subir(caminho.replace(/\.jpg$/, '.ia.jpg'), m.ia).catch(() => undefined);
          subidas.set(f.id, { id: f.id, storage_path: caminho, sha256: m.sha256, bytes: m.arquivo.size });
          break;
        } catch (e) {
          if (tentativa === 1) { falharam++; console.error('importar Guess: foto', f.arquivo, e); }
        }
      }
      progresso(++feitas, total);
    }
  };
  await Promise.all(Array.from({ length: PARALELO }, trabalhar));
  if (subidas.size === 0) throw new Error(erroAmigavel('sem_fotos'));

  const snapshot = montarSnapshot(z.json, z.plano, tipo, imovel, subidas);
  const fotos = snapshot.fotos.map((f) => ({
    id: f.id, item_id: f.item_id, storage_path: f.storage_path, sha256: f.sha256, bytes: f.bytes, midia: 'foto', capturada_em: f.capturada_em,
  }));
  const { data, error } = await sb().rpc('rv_guess_importar', { p_snapshot: snapshot, p_fotos: fotos });
  if (error) throw new Error(erroAmigavel(error.message));
  const r = data as { id: string; fotos: number; regravada: boolean };
  return { id: r.id, fotos: r.fotos, falharam, regravada: r.regravada };
}

// ------------------------------------------------------------------ destino: saída agendada ou imóvel do cadastro
export interface SaidaAgendada {
  id: string; dia: string; inicio: string | null; empresa: string; imovel: string; bairro: string | null; cidade: string | null;
  vist_email: string | null; vist_nome: string | null; origem_id: string | null;
}

export async function saidasAgendadas(codigo: string): Promise<SaidaAgendada[]> {
  if (DEMO) {
    return codigo === '02599'
      ? [{ id: 'demo-saida', dia: '2026-11-25', inicio: '2026-11-25T14:00', empresa: 'AE PATRIMÔNIO', imovel: '02599 - ID 307836 RUA JOAO WAGNER WEY 1565',
          bairro: 'JARDIM SAO CARLOS', cidade: 'SOROCABA', vist_email: null, vist_nome: null, origem_id: null }]
      : [];
  }
  const { data, error } = await sb().rpc('rv_guess_saidas', { p_codigo: codigo });
  if (error) throw new Error(`Não foi possível procurar a saída: ${error.message}`);
  return (data ?? []) as SaidaAgendada[];
}

export async function ligarSaida(agendaId: string, vistoriaId: string, trocar = false) {
  if (DEMO) return;
  const { error } = await sb().rpc('rv_guess_ligar_saida', { p_agenda: agendaId, p_vistoria: vistoriaId, p_trocar: trocar });
  if (error) {
    if (error.message.includes('saida_ja_tem_inicial')) throw new Error('Esta saída já tem outra vistoria inicial escolhida (do sistema). Abra o agendamento para trocar.');
    throw new Error(`A entrada foi importada, mas não deu para ligar à saída: ${error.message}`);
  }
}

export async function definirImovel(vistoriaId: string, imovelId: string) {
  if (DEMO) return;
  const { error } = await sb().rpc('rv_guess_definir_imovel', { p_vistoria: vistoriaId, p_imovel: imovelId });
  if (error) throw new Error(`A entrada foi importada, mas não deu para ligar ao imóvel do cadastro: ${error.message}`);
}
