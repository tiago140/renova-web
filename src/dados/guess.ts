// Entrada da Guess pelo ZIP (Tiago, 23/11/2026). A Guess exporta cada vistoria num ZIP com:
//   - JSON-API-Agendamento-<n>-Vistoria-<uuid>-Empresa-<cnpj>.json  (ambientes, itens, texto, medidores, fotos)
//   - as fotos em pastas por ambiente: "01_SALA_HALL/01-02-PAREDES_07.JPEG"
// O JSON liga cada foto ao item (vistoriafotos[].codigo = idambienteitem; arquivoZip = caminho no ZIP), mas traz
// ambientes e itens só como números: o nome vem do dicionário abaixo e, se faltar, da pasta e do arquivo.
// Aqui se monta o "retrato" (snapshot v1), o mesmo formato das vistorias do app e da integração por API
// (backend/supabase/functions/integracao-parceiros/conversor.ts). Os ids são estáveis (SHA-256 → UUID):
// importar o mesmo ZIP de novo regrava a mesma vistoria, sem duplicar.

export interface GuessItem {
  idambienteitem: string; iditem: number; idseqitem: number; iditemsuperior: string; quantidade: number;
  observacao: string; observacaoitem?: string;
}
export interface GuessAmbiente {
  idvistoriaambiente: string; idambiente: number; idseqambiente: number; complemento: string; observacao: string;
  vistoriaambienteitens: GuessItem[];
}
export interface GuessFoto {
  idFoto: string; idvistoriaambiente: string; tipoCodigo: string; codigo: string; arquivoZip: string; dataCriacao?: string;
}
export interface GuessJson {
  idvistoria: string; idagendamento: number; idempresa: string; datahorainicio: string; datahorafim: string;
  medidorenergia: string; leituraenergia: string; medidoragua: string; leituraagua: string; medidorgas: string; leituragas: string;
  observacao: string; vistoriaambientes: GuessAmbiente[]; vistoriafotos: GuessFoto[];
}

export type TipoGuess = 'entrada' | 'saida' | 'constatacao';

/** Nomes da Guess conhecidos (conferidos no laudo PDF dela). O que faltar vem da pasta e do arquivo. */
const AMBIENTES: Record<number, string> = { 2: 'Banheiro Social', 9: 'Dormitório', 23: 'Sala / Hall', 24: 'Cozinha / Lavanderia', 30: 'Chaves' };
const ITENS: Record<number, string> = { 12: 'Janela', 17: 'Piso', 18: 'Porta', 23: 'Teto', 31: 'Paredes', 64: 'Quantidade' };
const AMBIENTE_CHAVES = 30;

/** "LADO_ESQUERDO" → "Lado Esquerdo" (sem acentos: a Guess tira das pastas). */
const titulo = (s: string) => s.replace(/_/g, ' ').trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/** Código e tipo pelo nome do ZIP: "2599_LOCACAO_ENTRADA_1600.zip" → 02599, entrada. */
export function infoDoNome(nome: string): { codigo: string | null; tipo: TipoGuess | null } {
  const m = nome.match(/(\d{3,6})_[A-Z]+_(ENTRADA|SAIDA|CONSTATACAO|REVISTORIA)/i);
  if (!m) return { codigo: null, tipo: null };
  const t = m[2].toUpperCase();
  return { codigo: m[1].padStart(5, '0'), tipo: t === 'SAIDA' ? 'saida' : t === 'CONSTATACAO' ? 'constatacao' : t === 'ENTRADA' ? 'entrada' : null };
}

/** "19/11/2026 09:47:32" (horário de Brasília) → ISO. */
export function dataGuess(s: string | null | undefined): string | null {
  const m = (s ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? '00'}-03:00` : null;
}

export async function uuidDe(texto: string, parceiro = 'guess'): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${parceiro}:${texto}`)));
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

function medidor(situacao: string): 'LIGADO' | 'DESLIGADO' | 'NAO_POSSUI' | null {
  const s = situacao.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!s) return null;
  if (s.startsWith('deslig')) return 'DESLIGADO';
  if (s.startsWith('lig')) return 'LIGADO';
  if (s.includes('possui') || s.includes('nao tem') || s === 'nao') return 'NAO_POSSUI';
  return null;
}

/** Resumo para a tela, antes de subir qualquer coisa. */
export interface ResumoGuess {
  ambientes: { nome: string; itens: number; fotos: number }[];
  fotos: number; itens: number; inicio: string | null; fim: string | null;
  semArquivo: string[]; // fotos do JSON que não estão no ZIP
}

interface Plano {
  vistoriaId: string;
  ambientes: { id: string; nome: string; observacao: string; ordem: number }[];
  itens: { id: string; ambienteId: string; paiId: string | null; nome: string; quantidade: number; descricao: string; ordem: number; subitem: boolean }[];
  fotos: { id: string; arquivo: string; itemId: string; ambiente: string; item: string; ordem: number; capturada: string | null }[];
  medidores: { tipo: 'energia' | 'agua' | 'gas'; situacao: ReturnType<typeof medidor>; leitura: string }[];
  chaves: { texto: string; fotos: number } | null;
}

/** Ambientes, itens e fotos com os ids da Renova. [arquivos] = nomes dentro do ZIP. */
export async function planejar(j: GuessJson, arquivos: Set<string>): Promise<Plano & { resumo: ResumoGuess }> {
  const vistoriaId = await uuidDe(j.idvistoria);
  const fotosDoItem = new Map<string, GuessFoto[]>();
  for (const f of j.vistoriafotos ?? []) {
    const l = fotosDoItem.get(f.codigo) ?? [];
    l.push(f);
    fotosDoItem.set(f.codigo, l);
  }
  const ordenar = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });
  const plano: Plano = { vistoriaId, ambientes: [], itens: [], fotos: [], medidores: [], chaves: null };
  const resumo: ResumoGuess = { ambientes: [], fotos: 0, itens: 0, inicio: dataGuess(j.datahorainicio), fim: dataGuess(j.datahorafim), semArquivo: [] };
  const ambs = [...(j.vistoriaambientes ?? [])].sort((a, b) => {
    const pa = (fotosDoItem.get(a.vistoriaambienteitens[0]?.idambienteitem ?? '')?.[0]?.arquivoZip ?? '~');
    const pb = (fotosDoItem.get(b.vistoriaambienteitens[0]?.idambienteitem ?? '')?.[0]?.arquivoZip ?? '~');
    return ordenar(pa, pb);
  });

  for (const a of ambs) {
    const itensA = [...a.vistoriaambienteitens].sort((x, y) => x.idseqitem - y.idseqitem);
    const pasta = itensA.flatMap((i) => fotosDoItem.get(i.idambienteitem) ?? [])[0]?.arquivoZip.split('/')[0] ?? '';
    const base = AMBIENTES[a.idambiente] ?? (titulo(pasta.replace(/^\d+_/, '')) || `Ambiente ${plano.ambientes.length + 1}`);
    const compl = titulo(a.complemento ?? '');
    const nome = compl && !base.toLowerCase().includes(compl.toLowerCase()) ? `${base} ${compl}` : base;

    // Chaves: vão para o campo de chaves da vistoria (o app trata à parte), não viram ambiente.
    if (a.idambiente === AMBIENTE_CHAVES) {
      const texto = itensA.map((i) => [i.observacao, i.observacaoitem].map((s) => (s ?? '').trim()).filter(Boolean).join(' ')).filter(Boolean).join('; ');
      let n = 0;
      for (const i of itensA) {
        for (const f of (fotosDoItem.get(i.idambienteitem) ?? []).sort((x, y) => ordenar(x.arquivoZip, y.arquivoZip))) {
          if (!arquivos.has(f.arquivoZip)) { resumo.semArquivo.push(f.arquivoZip); continue; }
          plano.fotos.push({ id: await uuidDe(`${j.idvistoria}/foto/${f.idFoto}`), arquivo: f.arquivoZip, itemId: `chaves:${vistoriaId}`,
            ambiente: 'Geral', item: 'Chaves', ordem: plano.fotos.length, capturada: dataGuess(f.dataCriacao) });
          n++;
        }
      }
      plano.chaves = { texto, fotos: n };
      resumo.ambientes.push({ nome: 'Chaves', itens: itensA.length, fotos: n });
      resumo.fotos += n;
      continue;
    }

    const ambId = await uuidDe(`${j.idvistoria}/amb/${a.idvistoriaambiente}`);
    plano.ambientes.push({ id: ambId, nome, observacao: (a.observacao ?? '').trim(), ordem: plano.ambientes.length });
    let ordemItem = 0, fotosAmb = 0;
    const idRenova = new Map<string, string>();
    for (const i of itensA) idRenova.set(i.idambienteitem, await uuidDe(`${j.idvistoria}/item/${i.idambienteitem}`));
    for (const i of itensA) {
      const fs = (fotosDoItem.get(i.idambienteitem) ?? []).sort((x, y) => ordenar(x.arquivoZip, y.arquivoZip));
      const doArquivo = fs[0]?.arquivoZip.split('/').pop()?.replace(/^[\d-]+/, '').replace(/_\d+\.[a-z0-9]+$/i, '') ?? '';
      const nomeItem = ITENS[i.iditem] ?? (titulo(doArquivo) || `Item ${ordemItem + 1}`);
      const pai = i.iditemsuperior ? idRenova.get(i.iditemsuperior) ?? null : null;
      const itemId = idRenova.get(i.idambienteitem)!;
      plano.itens.push({
        id: itemId, ambienteId: ambId, paiId: pai, nome: nomeItem, quantidade: i.quantidade || 1,
        descricao: [i.observacao, i.observacaoitem].map((s) => (s ?? '').trim()).filter(Boolean).join(' '),
        ordem: ordemItem++, subitem: !!pai,
      });
      for (const f of fs) {
        if (!arquivos.has(f.arquivoZip)) { resumo.semArquivo.push(f.arquivoZip); continue; }
        plano.fotos.push({ id: await uuidDe(`${j.idvistoria}/foto/${f.idFoto}`), arquivo: f.arquivoZip, itemId, ambiente: nome,
          item: nomeItem, ordem: plano.fotos.length, capturada: dataGuess(f.dataCriacao) });
        fotosAmb++;
      }
    }
    resumo.ambientes.push({ nome, itens: itensA.length, fotos: fotosAmb });
    resumo.itens += itensA.length;
    resumo.fotos += fotosAmb;
  }

  // Medidores (situação e leitura) e as fotos deles (tipoCodigo ENERGIA | AGUA | GAS).
  const med: [Plano['medidores'][number]['tipo'], string, string][] = [
    ['energia', j.medidorenergia, j.leituraenergia], ['agua', j.medidoragua, j.leituraagua], ['gas', j.medidorgas, j.leituragas],
  ];
  for (const [tipo, sit, leitura] of med) {
    const s = medidor(sit ?? '');
    if (s || (leitura ?? '').trim()) plano.medidores.push({ tipo, situacao: s, leitura: (leitura ?? '').trim() });
  }
  const tipoMed: Record<string, Plano['medidores'][number]['tipo']> = { ENERGIA: 'energia', AGUA: 'agua', GAS: 'gas' };
  let fotosMed = 0;
  for (const f of [...(j.vistoriafotos ?? [])].filter((x) => tipoMed[x.tipoCodigo]).sort((x, y) => ordenar(x.arquivoZip, y.arquivoZip))) {
    if (!arquivos.has(f.arquivoZip)) { resumo.semArquivo.push(f.arquivoZip); continue; }
    const t = tipoMed[f.tipoCodigo];
    plano.fotos.push({ id: await uuidDe(`${j.idvistoria}/foto/${f.idFoto}`), arquivo: f.arquivoZip, itemId: `medidor:${vistoriaId}:${t}`,
      ambiente: 'Medidores', item: `Medidor de ${t === 'agua' ? 'água' : t === 'gas' ? 'gás' : 'energia'}`, ordem: plano.fotos.length,
      capturada: dataGuess(f.dataCriacao) });
    fotosMed++;
  }
  if (fotosMed) resumo.ambientes.unshift({ nome: 'Medidores', itens: plano.medidores.length, fotos: fotosMed });
  resumo.fotos += fotosMed;
  return { ...plano, resumo };
}

export interface FotoSubida { id: string; storage_path: string; sha256: string; bytes: number }

/** O retrato (snapshot v1) que o app e a agenda-app já entendem. [imovel] = como está na agenda ("02599 - RUA …"). */
export function montarSnapshot(j: GuessJson, p: Plano, tipo: TipoGuess, imovel: { endereco: string; empresa: string; imovelId?: string | null },
  subidas: Map<string, FotoSubida>) {
  const v = p.vistoriaId;
  const inicio = dataGuess(j.datahorainicio), fim = dataGuess(j.datahorafim);
  const ambientes = p.ambientes.map((a) => ({
    id: a.id, vistoria_id: v, nome: a.nome, ordem: a.ordem, complemento: '', observacao: a.observacao, faxina: null, faxina_texto: '',
  }));
  const itens = p.itens.map((i) => ({
    id: i.id, ambiente_id: i.ambienteId, pai_id: i.paiId, nome: i.nome, quantidade: i.quantidade, material: '', pintura: '', cor: '',
    estado: '', descricao: i.descricao, ordem: i.ordem, subitem: i.subitem ? 1 : 0, cantos: 0, ficha: '{}', situacao: '', reparo: '',
    classificacao: '', entrada_texto: '', entrada_item_id: null, copiloto: null,
  }));
  const medidores = p.medidores.map((m) => ({
    vistoria_id: v, tipo: m.tipo, ligado: m.situacao === 'LIGADO' ? 1 : m.situacao === 'DESLIGADO' ? 0 : null,
    nao_possui: m.situacao === 'NAO_POSSUI' ? 1 : 0, numero: '', leitura: m.leitura,
  }));
  const fotos = p.fotos.filter((f) => subidas.has(f.id)).map((f) => {
    const s = subidas.get(f.id)!;
    return {
      id: f.id, vistoria_id: v, ambiente: f.ambiente, item: f.item, item_id: f.itemId, midia: 'foto', sha256: s.sha256, bytes: s.bytes,
      capturada_em: f.capturada ?? inicio, lente: '', oculta: 0, origem: 'guess', origem_id: f.arquivo, storage_path: s.storage_path,
      grupo_id: null, marcacao: null, nitidez: null, assinatura: null, duracao_ms: null,
    };
  });
  const vistoria = {
    id: v, tipo, status: 'enviada', endereco: imovel.endereco, solicitante: imovel.empresa, vistoriador: 'Guess',
    agendada_para: inicio, inicio, fim, metragem: null, tipo_imovel: '', observacoes: (j.observacao ?? '').trim(),
    com_chaves: p.chaves ? 1 : 0, qtd_chaves: 0, desc_chaves: p.chaves?.texto ?? '', motivo_sem_chaves: '', faxinado: 0,
    agenda_id: null, codigo_rv: null, entrada_id: null, origem_remota: null, entrada_resumo: '',
    latitude: null, longitude: null, raio_m: 300, excecao_local: 0, distancia_conclusao: null,
    origem_externa: 'guess', vistoria_ext: j.idvistoria, versao_ext: null, imobiliaria_ext: j.idempresa,
    agendamento_ext: j.idagendamento, codigo_imovel: imovel.endereco.split(' - ')[0],
    ...(imovel.imovelId ? { imovel_id: imovel.imovelId } : {}),
  };
  return { versao: 1, vistoria, ambientes, itens, medidores, fotos };
}

// ------------------------------------------------------------------ PDF da Guess: imobiliária, código e endereço
export interface InfoPdf {
  empresaPadrao: string; // "AE.PATRIM.NIO" — o "_" do nome do arquivo é espaço ou letra com acento
  empresaTexto: string;  // "AE PATRIM NIO" (para mostrar enquanto não acha a imobiliária)
  codigo: string | null;
  tipoImovel: string | null;
  idCliente: string | null; // "Id 307836" → código do imóvel na imobiliária
  logradouro: string;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  enderecoTexto: string; // "Id 307836 Rua Joao Wagner Wey 1565 - Bl 20 Apto 102 - Jardim Sao Carlos - Sorocaba/SP"
}

/** "AE_PATRIM_NIO___Vistoria___02599___Apartamento___Id_307836_Rua_Joao_Wagner_Wey_1565_-_Bl_20_Apto_102_-_Jardim_Sao_Carlos_-_Sorocaba_SP_-_GUESS_….pdf" */
export function infoDoPdf(nome: string): InfoPdf | null {
  const base = nome.replace(/\.pdf$/i, '').replace(/^[0-9a-f]{8}-/i, '');
  const partes = base.split('___');
  if (partes.length < 5 || !/^vistoria$/i.test(partes[1])) return null;
  const cod = partes[2].replace(/\D/g, '');
  const resto = partes.slice(4).join(' ').replace(/_-_GUESS.*$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const seg = resto.split(' - ').map((s) => s.trim()).filter(Boolean);
  if (!seg.length) return null;
  let primeiro = seg[0];
  let idCliente: string | null = null;
  const mId = primeiro.match(/^id\s+(\S+)\s+(.*)$/i);
  if (mId) { idCliente = mId[1]; primeiro = mId[2]; }
  const mNum = primeiro.match(/^(.*?)[\s,]+(?:n[º°o]?\s*)?(\d+[a-z]?|s\/?n)$/i);
  const logradouro = (mNum ? mNum[1] : primeiro).trim();
  const numero = mNum ? mNum[2] : null;
  const ult = seg.length > 1 ? seg[seg.length - 1] : '';
  const mCid = ult.match(/^(.*?)\s+([A-Z]{2})$/);
  const cidade = seg.length > 1 ? (mCid ? mCid[1] : ult) : null;
  const uf = mCid ? mCid[2] : null;
  const bairro = seg.length > 2 ? seg[seg.length - 2] : null;
  const complemento = seg.length > 3 ? seg.slice(1, -2).join(' - ') : null;
  const empresaTexto = partes[0].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    empresaPadrao: partes[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '.'),
    empresaTexto, codigo: cod ? cod.padStart(5, '0') : null, tipoImovel: partes[3].replace(/_/g, ' ').trim() || null,
    idCliente, logradouro, numero, complemento, bairro, cidade, uf,
    enderecoTexto: [seg[0], ...seg.slice(1, -1), uf ? `${cidade}/${uf}` : cidade].filter(Boolean).join(' - '),
  };
}

const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const TIPO_RUA = /^(rua|r|avenida|av|alameda|al|travessa|tv|estrada|est|rodovia|rod|praca|pca|largo|via|viela|servidao)\b\.?\s*/i;

/** O endereço do PDF bate com o da agenda/cadastro? Rua (sem o "Rua/Av.") e número precisam aparecer. */
export function enderecoBate(pdf: InfoPdf | null, outro: string | null | undefined): 'bate' | 'diferente' | 'sem_dados' {
  if (!pdf || !outro) return 'sem_dados';
  const rua = chave(pdf.logradouro.replace(TIPO_RUA, ''));
  if (rua.length < 4) return 'sem_dados';
  const semCodigo = outro.replace(/^\s*\d+\s*-\s*/, '');
  const temRua = chave(semCodigo).includes(rua);
  const num = (pdf.numero ?? '').replace(/\D/g, '');
  const temNum = !num || new RegExp(`(^|\\D)${num}(\\D|$)`).test(semCodigo);
  return temRua && temNum ? 'bate' : 'diferente';
}

/** Tipo do imóvel do PDF no padrão do cadastro (casa, apartamento, sobrado, comercial, terreno, outro). */
export function tipoCadastro(t: string | null): string | null {
  const k = chave(t ?? '');
  if (!k) return null;
  if (k.startsWith('apart') || k.startsWith('kitnet') || k.startsWith('flat') || k.startsWith('studio')) return 'apartamento';
  if (k.startsWith('sobrado')) return 'sobrado';
  if (k.startsWith('casa')) return 'casa';
  if (k.startsWith('terreno') || k.startsWith('lote')) return 'terreno';
  if (k.startsWith('sala') || k.startsWith('loja') || k.startsWith('galpao') || k.startsWith('comerc') || k.startsWith('predio')) return 'comercial';
  return 'outro';
}
