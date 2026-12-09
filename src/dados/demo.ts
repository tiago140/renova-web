// Modo demonstração: dados 100% fictícios, guardados só na memória da aba.
// Abre com ?demo=1 (ou VITE_DEMO=1). Serve para revisar as telas sem login.
import type { Agendado, Dados } from './api';
import type { Publico } from './publico';
import { ErroPublico } from './publico';
import { bloqueiosLocais, pendentesIa } from './liberacao';
import { montarLaudo } from './snapshot';
import type { Ajustes, AlteracaoDataLaudo, AlteracaoRegistrada, VisitaFrustrada, Garantia, MedidoresDoLaudo, ChavesDoLaudo, ChavesLaudo, SituacaoDataLaudo,
  AtribuicaoCfg, AtribuicaoInfo, CandidatoVistoriador,
  AcessoImob, AchadoIa, Agendamento, Apontamento, Assinatura, ContestacaoResumo, Correcao, DadosPublicos, EventoLinha,
  ExecucaoIa, Imobiliaria, Imovel, SituacaoRevisao, LinkExterno, Locacao, Membro, Parte, PartesVistoria, Perfil, Pessoa, Refazer, Rescisao, ResultadoBusca, Revisao, Vaga, VistoriaResumo,
  EquipeRegioes, LimiteRegiao,
} from './tipos';
import { HORA_PERIODO, HORARIOS, LIMITE_HORARIO, dataBr, enderecoLinha, faixaDe, gerarToken, hojeIso, inicioSemana, periodoDe, rotuloTipo, somarDias, soDigitos, semAcento, uuid, linkDaRescisao } from '../util';

const espera = (ms = 150) => new Promise((r) => setTimeout(r, ms));
const agora = () => new Date().toISOString();

// ---------- foto fictícia (desenho de um cômodo, como no app) ----------
const PALETAS = [
  ['#d9d4c7', '#7a5236', '#a8745a'], ['#c3ccd8', '#6b4a32', '#9c7b62'], ['#e3dccf', '#5b6b7a', '#b9a58d'],
  ['#cfd8cf', '#7a5236', '#8f8a80'], ['#e8e2d6', '#3f5a73', '#c09a77'], ['#d6cfc4', '#80604a', '#a3a3a3'],
];
export function fotoFicticia(semente: string, largura = 640, altura = 480) {
  let h = 0;
  for (const c of semente) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [parede, porta, piso] = PALETAS[h % PALETAS.length];
  const px = 120 + (h % 300);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="${largura}" height="${altura}">
<rect width="640" height="480" fill="${parede}"/><rect x="0" y="0" width="${180 + (h % 120)}" height="480" fill="#000" opacity=".05"/>
<rect x="0" y="360" width="640" height="120" fill="${piso}"/><rect x="${px}" y="150" width="110" height="210" fill="${porta}"/>
<circle cx="${px + 95}" cy="260" r="5" fill="#e9e2c8"/><rect x="${px + 190}" y="225" width="14" height="22" rx="2" fill="#f7f7f2"/>
<text x="20" y="460" font-family="sans-serif" font-size="18" fill="#fff" opacity=".8">foto de exemplo</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---------- cadastros ----------
const membros: Membro[] = [
  { email: 'fernando.lima@exemplo.com', nome: 'Fernando Lima', regiao: 'PIRACICABA' },
  { email: 'ana.souza@exemplo.com', nome: 'Ana Souza', regiao: 'PIRACICABA' },
  { email: 'carlos.pereira@exemplo.com', nome: 'Carlos Pereira', regiao: 'PAULÍNIA / CAMPINAS' },
];
// Demonstração: regiões de cada vistoriador (principal + extras) e lotação = vistoriadores da região − 1 de folga
const regioesDemo: Record<string, string[]> = Object.fromEntries(membros.map((m) => [m.email, m.regiao ? [m.regiao] : []]));
const GRUPOS_DEMO: [string, string, RegExp][] = [
  ['PIRACICABA', 'Piracicaba', /PIRACICABA/], ['SOROCABA', 'Sorocaba / Capivari', /SOROCABA|CAPIVARI/],
  ['LIMEIRAPAULINIA', 'Limeira / Paulínia / Campinas', /LIMEIRA|PAUL[IÍ]NIA|CAMPINAS/], ['CERQUILHO E TIETÊ', 'Cerquilho e Tietê', /CERQUILHO|TIET/],
];
const grupoDemo = (r: string | null | undefined) => GRUPOS_DEMO.find(([, , re]) => re.test((r ?? '').toUpperCase()))?.[0] ?? null;
function limitesDemo(): LimiteRegiao[] {
  return GRUPOS_DEMO.map(([grupo, rotulo]) => {
    const n = membros.filter((m) => (regioesDemo[m.email] ?? []).some((r) => grupoDemo(r) === grupo)).length;
    return { grupo, rotulo, vistoriadores: n, limite: n <= 0 ? 0 : Math.max(n - 1, 1) };
  });
}
const limiteDemo = (regiao: string | null) => { const g = grupoDemo(regiao); return g ? limitesDemo().find((l) => l.grupo === g)!.limite : LIMITE_HORARIO; };

const imobs: Imobiliaria[] = [
  { id: 'imob-exemplo', nome: 'Imobiliária Exemplo', cidade: 'Piracicaba', regiao: 'PIRACICABA' },
  { id: 'imob-lar', nome: 'Lar Ideal Imóveis', cidade: 'Campinas', regiao: 'PAULÍNIA / CAMPINAS' },
  { id: 'imob-casa', nome: 'Casa Nova Negócios', cidade: 'Piracicaba', regiao: 'PIRACICABA' },
];
const pessoas: Pessoa[] = [
  { id: 'p1', nome: 'Mariana Costa', documento: '52998224725', email: 'mariana@exemplo.com', whats: '19990000001' },
  { id: 'p2', nome: 'João Ribeiro', documento: '11144477735', email: 'joao@exemplo.com', whats: '19990000002' },
  { id: 'p3', nome: 'Patrícia Alves', documento: null, email: 'patricia@exemplo.com', whats: null },
];
const imoveis: Imovel[] = [
  { id: 'i1', cep: '13400000', logradouro: 'Rua das Acácias', numero: '214', complemento: 'Ap 32', bairro: 'Jardim Primavera', cidade: 'Piracicaba', uf: 'SP', tipo: 'apartamento', m2: 68, mobilia: 'semi', planejados: true, imob_id: 'imob-exemplo', codigo_imobiliaria: 'AP-1043', obs: 'Portaria 24 h.' },
  { id: 'i2', cep: '13401000', logradouro: 'Av. Brasil', numero: '1020', complemento: null, bairro: 'Centro', cidade: 'Piracicaba', uf: 'SP', tipo: 'casa', m2: 140, mobilia: 'sem', planejados: false, imob_id: 'imob-casa', codigo_imobiliaria: null, obs: null },
  { id: 'i3', cep: '13010000', logradouro: 'Rua dos Ipês', numero: '88', complemento: 'Casa 2', bairro: 'Cambuí', cidade: 'Campinas', uf: 'SP', tipo: 'sobrado', m2: 110, mobilia: 'mobiliado', planejados: true, imob_id: 'imob-lar', codigo_imobiliaria: 'SB-22', obs: null },
  { id: 'i4', cep: null, logradouro: 'Rua das Acácias', numero: '300', complemento: null, bairro: 'Jardim Primavera', cidade: 'Piracicaba', uf: 'SP', tipo: 'comercial', m2: 45, mobilia: 'sem', planejados: false, imob_id: 'imob-exemplo', codigo_imobiliaria: null, obs: null },
];
const locacoes: (Locacao & { criado_em: string })[] = [
  { id: 'l1', imovel_id: 'i1', imob_id: 'imob-exemplo', inquilino_id: 'p1', locador_id: 'p2', inicio: '2025-03-01', fim: null, contrato: 'CT-2025-118', ativo: true, criado_em: '2025-02-20T10:00:00Z' },
];

// ---------- agenda (semana atual) ----------
const seg = inicioSemana(hojeIso());
let seqCodigo = 40;
const novoCodigo = () => `REVIST-2026-${String(++seqCodigo).padStart(5, '0')}`;
/** hora: "09:00" (acompanhada) ou "manha"/"tarde" (não acompanhada). vist -1 = sem vistoriador. */
function ag(id: string, dia: number, hora: string, tipo: string, imovelId: string, vist: number, extra: Partial<Agendamento> = {}): Agendamento {
  const i = imoveis.find((x) => x.id === imovelId)!;
  const m = vist >= 0 ? membros[vist] : null;
  const d = somarDias(seg, dia);
  const periodo = hora === 'manha' || hora === 'tarde' ? hora : null;
  const imob = imobs.find((x) => x.id === i.imob_id);
  return {
    id, codigo_rv: novoCodigo(), dia: d, inicio: periodo ? HORA_PERIODO[periodo] : `${d}T${hora}`, tipo, empresa: imob?.nome ?? null,
    imovel: enderecoLinha(i), bairro: i.bairro, cidade: i.cidade, m2: i.m2, mobiliado: i.mobilia !== 'sem',
    vist_email: m?.email ?? null, vist_nome: m?.nome ?? null, obs: null, grupo: imob?.regiao ?? null, imob_id: i.imob_id, imovel_id: i.id, mobilia: i.mobilia,
    planejados: i.planejados, chaves_local: 'portaria', chaves_contato: 'Sr. Paulo (zelador)', locacao_id: imovelId === 'i1' ? 'l1' : null,
    acompanhada: !periodo, origem_painel: 'rv',
    ...extra,
  };
}
const agenda: Agendamento[] = [
  ag('rv-a1', 0, '09:00', 'ENTRADA', 'i1', 0, { partes: [
    { papel: 'locador', tipo: 'pf', nome: 'Mariana Costa', documento: '52998224725', email: 'mariana@exemplo.com', whats: '19990000001' },
    { papel: 'locatario', tipo: 'pj', nome: 'Padaria Bom Dia Ltda', documento: '11222333000181', socios: [{ nome: 'Ana Lima', documento: '11144477735', cargo: 'Sócia' }, { nome: 'Bruno Lima', cargo: 'Sócio' }] },
    { papel: 'fiador', tipo: 'pf', nome: 'Carlos Pereira' },
  ] }),
  ag('rv-a1b', 0, '09:00', 'ENTRADA', 'i2', 1),
  ag('rv-a1c', 0, '09:00', 'SAIDA', 'i4', -1, { chaves_local: 'imobiliaria', chaves_contato: 'Retirar com a Bruna' }),
  ...[0, 1, 2, 3, 4].map((k) => ag(`rv-l${k}`, 0, '10:30', k % 2 ? 'ENTRADA' : 'CONSTATACAO', k % 2 ? 'i2' : 'i4', k % 2, {})),
  ag('rv-a2', 0, '14:30', 'SAIDA', 'i2', 1, { chaves_local: 'imobiliaria', chaves_contato: 'Retirar com a Bruna' }),
  ag('rv-a2b', 0, 'tarde', 'ENTRADA', 'i4', 0),
  ag('rv-a3', 1, '10:30', 'REVISTORIA', 'i3', 2),
  ag('rv-a3b', 1, 'manha', 'CONSTATACAO', 'i1', -1),
  ag('rv-a4', 2, '09:00', 'ENTRADA', 'i4', 0, { obs: 'Ligar antes de sair.' }),
  ag('rv-a5', 2, '13:00', 'CONSTATACAO', 'i1', 1),
  ag('rv-a6', 3, '09:00', 'SAIDA', 'i3', 2),
  ag('rv-a7', 3, '14:30', 'ENTRADA', 'i2', 0),
  ag('rv-a8', 4, 'manha', 'REVISTORIA', 'i1', 0),
  ag('rv-a9', 4, '16:00', 'ENTRADA', 'i4', 1),
  ag('rv-a10', 5, '09:00', 'SAIDA', 'i2', 2),
];

// ---------- vistorias (snapshot igual ao do app) ----------
const AMBIENTES: [string, [string, string][]][] = [
  ['Sala', [
    ['Teto', 'Laje com pintura em bom estado na cor branca; um plafon de LED funcionando.'],
    ['Paredes', 'Alvenaria com pintura nova na cor branca; duas tomadas e um interruptor de plástico em bom estado e uma tomada de plástico danificada (espelho quebrado).'],
    ['Piso', 'Porcelanato bege em bom estado; rodapé de porcelanato sem danos.'],
    ['Portas', 'De giro em madeira com pintura em bom estado na cor branca; fechadura funcionando com 2 chaves.'],
    ['Janelas', 'Janela de correr em alumínio branco com vidro liso, trilhos limpos.'],
  ]],
  ['Cozinha', [
    ['Teto', 'Laje com pintura em bom estado na cor branca.'],
    ['Paredes', 'Revestimento cerâmico branco até o teto; uma peça trincada atrás do fogão.'],
    ['Pia', 'Bancada de granito preto com cuba de inox; torneira funcionando sem vazamento.'],
    ['Piso', 'Cerâmica cinza em bom estado.'],
  ]],
  ['Banheiro', [
    ['Paredes', 'Revestimento cerâmico branco em bom estado.'],
    ['Box', 'Box de vidro temperado de correr; roldanas funcionando.'],
    ['Vaso sanitário', 'Louça branca com caixa acoplada, descarga funcionando; assento com pequeno risco.'],
  ]],
  ['Quarto 1', [
    ['Teto', 'Laje com pintura em bom estado na cor branca.'],
    ['Paredes', 'Pintura em bom estado na cor gelo; furos de quadro tampados.'],
    ['Piso', 'Laminado em bom estado.'],
  ]],
];

function snapshotFicticio(vid: string, tipo: string, endereco: string, vistoriador: string, inicio: string, entradaId?: string) {
  const ambientes: Record<string, unknown>[] = [];
  const itens: Record<string, unknown>[] = [];
  const fotos: Record<string, unknown>[] = [];
  AMBIENTES.forEach(([nome, its], ai) => {
    const aid = `${vid}-amb${ai}`;
    ambientes.push({ id: aid, vistoria_id: vid, nome, complemento: '', observacao: '', ordem: ai });
    its.forEach(([inome, texto], ii) => {
      const iid = `${aid}-it${ii}`;
      const saida = tipo === 'saida';
      itens.push({ id: iid, ambiente_id: aid, nome: inome, ordem: ii, pai_id: null, subitem: 0,
        descricao: saida && ii === 1 ? texto.replace('em bom estado', 'com marcas de uso').replace('pintura nova', 'pintura com manchas') : texto,
        entrada_item_id: entradaId ? `${entradaId}-amb${ai}-it${ii}` : null,
        entrada_texto: entradaId ? texto : '',
        classificacao: saida && ii === 1 ? 'Danificado' : '', reparo: saida && ii === 1 ? 'Trocar o espelho da tomada e refazer a pintura.' : '' });
      if (nome === 'Sala' && inome === 'Paredes') {
        itens.push({ id: `${iid}-s1`, ambiente_id: aid, nome: 'Planejados', descricao: 'Painel de TV em MDF branco com duas prateleiras, em bom estado.', ordem: 0, pai_id: iid, subitem: 1 });
        fotos.push({ id: uuid(), item_id: `${iid}-s1`, vistoria_id: vid, midia: 'foto', oculta: 0 });
      }
      const n = 1 + ((ai + ii) % 4);
      for (let k = 0; k < n; k++) fotos.push({ id: uuid(), item_id: iid, vistoria_id: vid, midia: 'foto', oculta: 0, ambiente: nome, item: inome });
      // um vídeo de exemplo (1 s, sem áudio relevante) no primeiro item: mostra o vídeo sob demanda na demonstração
      if (ai === 0 && ii === 0) fotos.push({ id: uuid(), item_id: iid, vistoria_id: vid, midia: 'video', oculta: 0, ambiente: nome, item: inome, duracao_ms: 1000 });
    });
  });
  for (const f of fotos) f.storage_path = `${vid}/${f.id}.${f.midia === 'video' ? 'mp4' : 'jpg'}`;
  return { versao: 1, vistoria: { id: vid, tipo, endereco, vistoriador, inicio, tipo_imovel: 'Apartamento', metragem: 68, entrada_id: entradaId ?? null }, ambientes, itens, medidores: [], fotos };
}

interface VistoriaDemo extends VistoriaResumo { situacao: SituacaoRevisao; snapshot: ReturnType<typeof snapshotFicticio>; imob_id: string | null; entrada_id?: string }
function vist(id: string, tipo: string, imovelId: string, m: number, diasAtras: number, situacao: SituacaoRevisao, faltam = 0, entradaId?: string): VistoriaDemo {
  const i = imoveis.find((x) => x.id === imovelId)!;
  const quando = new Date(Date.now() - diasAtras * 86400000).toISOString();
  const snap = snapshotFicticio(id, tipo, enderecoLinha(i), membros[m].nome, quando, entradaId);
  return {
    imob_id: i.imob_id, entrada_id: entradaId, imovel_id: i.id,
    codigo_rv: novoCodigo(),
    id, tipo, status: 'concluida', endereco: enderecoLinha(i), vistoriador_email: membros[m].email, vistoriador_nome: membros[m].nome,
    agenda_id: null, data: quando, total_fotos: snap.fotos.length, fotos_confirmadas: snap.fotos.length - faltam, atualizado_em: quando, situacao, snapshot: snap,
  };
}
const vid = (n: number) => `7f1c2a10-0000-4000-8000-00000000000${n}`;
const vistorias: VistoriaDemo[] = [
  vist(vid(1), 'entrada', 'i1', 0, 1, 'em_revisao'),
  vist(vid(2), 'saida', 'i2', 1, 2, 'em_contestacao', 0, vid(5)),
  vist(vid(3), 'entrada', 'i3', 2, 4, 'liberada'),
  vist(vid(4), 'saida', 'i4', 0, 0, 'em_revisao', 3, vid(6)),
  vist(vid(5), 'entrada', 'i2', 1, 300, 'encerrada'),
  vist(vid(6), 'entrada', 'i4', 2, 400, 'encerrada'),
  vist(vid(7), 'entrada', 'i1', 1, 9, 'liberada'),
  vist(vid(8), 'entrada', 'i3', 1, 3, 'liberada'),
];
const V8 = vid(8);
const V4 = vid(4);
const V1 = vistorias[0].id;
const V7 = vid(7);
const V2 = vistorias[1].id;

const revisoes = new Map<string, Revisao>(vistorias.map((v) => [v.id, {
  vistoria_id: v.id, situacao: v.situacao, obs: null,
  revisor_email: v.id === V8 ? 'IA' : v.situacao === 'em_revisao' ? null : 'revisor@renovavistoria.com.br',
  liberada_em: v.situacao === 'em_revisao' ? null : v.atualizado_em,
}]));
// partes do contrato gravadas na vistoria (rv_revisoes.partes); a V3 tem o locador que já assinou pelo link
const partesRevisao = new Map<string, Parte[]>([[vid(3), [
  { papel: 'locador', tipo: 'pf', nome: 'João Ribeiro', documento: '11144477735' },
  { papel: 'locatario', tipo: 'pf', nome: 'Patrícia Alves', documento: '52998224725' },
  { papel: 'procurador', tipo: 'pf', nome: 'Rafael Torres', procurador_de: 'João Ribeiro' },
  { papel: 'outro', papel_livre: 'Corretor', tipo: 'pf', nome: 'Luana Prado' },
]]]);
const copia = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const ajustes: Ajustes = { liberacao_automatica: false, liberacao_imobs: [], medidores_no_inicio: true };

// Atribuição automática (demo): ajuste e andamento por agendamento.
const atribuicaoCfg: AtribuicaoCfg = {
  ativa: true, modo: 'automatica', criterio: 'regiao+carga+horario', aplicar_em_portal: false, aceitar_sem_regiao: false,
  max_por_dia: 6, max_por_periodo: 3, duracao_min: 90, duracao_grande_min: 150, notificar_equipe: true, notificar_imob: true,
  exigir_aceite: true, prazo_aceite_min: 120,
};
const atribuicoes = new Map<string, AtribuicaoInfo>();
const infoVazia = (a: Agendamento): AtribuicaoInfo => ({
  agenda_id: a.id, recebida_em: null, situacao: a.vist_email ? 'atribuida' : 'aguardando', modo: 'manual', vist_nome: a.vist_nome,
  atribuida_em: null, automatica: false, app_visto_em: null, motivo: null, candidatos: [], sugerido_email: null, sugerido_nome: null, atribuida_por: null,
  aceite: a.vist_email ? 'aceita' : null, aceite_em: null, recusas: [],
});
/** Mesma ideia do banco: mesma região primeiro, depois quem tem menos vistorias no dia. */
function candidatosDemo(a: Agendamento): CandidatoVistoriador[] {
  return membros
    .filter((m) => !a.grupo || !m.regiao || m.regiao === a.grupo)
    .map((m) => {
      const noDia = agenda.filter((x) => x.dia === a.dia && x.vist_email === m.email).length;
      const choque = agenda.some((x) => x.id !== a.id && x.dia === a.dia && x.vist_email === m.email && x.inicio === a.inicio);
      const mesma = !!a.grupo && m.regiao === a.grupo;
      return { m, noDia, choque, pontos: 100 + (mesma ? 50 : 0) - 12 * noDia, mesma };
    })
    .sort((x, y) => Number(y.choque === false) - Number(x.choque === false) || y.pontos - x.pontos)
    .map((c, i) => ({
      posicao: i + 1, email: c.m.email, nome: c.m.nome, pontos: c.pontos, disponivel: !c.choque && c.noDia < 6,
      motivo: [c.choque ? 'ocupado neste horário' : null, c.mesma ? `mesma região (${a.grupo})` : 'sem região cadastrada',
        `${c.noDia} ${c.noDia === 1 ? 'vistoria' : 'vistorias'} no dia`].filter(Boolean).join(' · '),
    }));
}
const dicionarioDemo = new Set<string>(['plafon', 'vitrô', 'cooktop']);
const correcoes: Correcao[] = [{
  id: 'c1', vistoria_id: V1, item_id: `${V1}-amb1-it1`, ambiente: 'Cozinha', item: 'Paredes',
  texto_original: 'Revestimento cerâmico branco até o teto; uma peça trincada atrás do fogão.',
  texto_corrigido: 'Revestimento cerâmico branco até o teto; uma peça trincada atrás do fogão (canto inferior esquerdo).',
  por: 'revisor@exemplo.com', em: agora(), origem: 'manual', situacao: 'aplicada', tipo: 'escrita',
}, {
  id: 'c2', vistoria_id: V4, item_id: `${V4}-amb0-it0`, ambiente: 'Sala', item: 'Teto',
  texto_original: 'Laje com pintura em bom estado na cor branca; um plafon de LED funcionando.',
  texto_corrigido: 'Laje com pintura em bom estado, na cor branca; um plafon de LED em funcionamento.',
  por: 'ia', em: agora(), origem: 'ia', situacao: 'aplicada', tipo: 'escrita',
  alteracoes: [{ de: 'bom estado na cor', para: 'bom estado, na cor', motivo: 'pontuacao', tipo: 'escrita' }, { de: 'funcionando', para: 'em funcionamento', motivo: 'termo_oficial', tipo: 'escrita' }],
}, {
  id: 'c3', vistoria_id: V4, item_id: `${V4}-amb1-it1`, ambiente: 'Cozinha', item: 'Paredes',
  texto_original: 'Revestimento cerâmico branco até o teto; uma peça trincada atrás do fogão.', texto_corrigido: 'Revestimento cerâmico branco até o teto; duas peças trincadas atrás do fogão.',
  por: 'ia', em: agora(), origem: 'ia', situacao: 'sugerida', tipo: 'fato',
  alteracoes: [{ de: 'uma peça trincada', para: 'duas peças trincadas', motivo: 'fotos', tipo: 'fato' }],
}, {
  // cor definida pelo locador no agendamento (paredes: branco gelo) aplicada pela Nova
  id: 'c4', vistoria_id: V1, item_id: `${V1}-amb0-it1`, ambiente: 'Sala', item: 'Paredes',
  texto_original: 'Alvenaria com pintura nova na cor branca; duas tomadas e um interruptor de plástico em bom estado e uma tomada de plástico danificada (espelho quebrado).',
  texto_corrigido: 'Alvenaria com pintura nova na cor branco gelo; duas tomadas e um interruptor de plástico em bom estado e uma tomada de plástico danificada (espelho quebrado).',
  por: 'ia', em: agora(), origem: 'ia', situacao: 'aplicada', tipo: 'escrita',
  alteracoes: [{ de: 'na cor branca', para: 'na cor branco gelo', motivo: 'cor do locador', tipo: 'fato' }],
}];
const achados: AchadoIa[] = [
  { id: 'a1', vistoria_id: V4, item_id: `${V4}-amb0-it1`, tipo: 'mudanca_nao_descrita', origem: 'ia', gravidade: 'alta', descricao: 'A foto 2 da saída mostra um furo na parede ao lado da porta que não está no texto da saída.', evidencia: 'Foto 2: furo de ~1 cm acima do interruptor.', foto_indice: 1, situacao: 'aberto', justificativa: null, em: agora() },
  { id: 'a2', vistoria_id: V4, item_id: `${V4}-amb1-it2`, tipo: 'divergencia', origem: 'ia', gravidade: 'media', descricao: 'Na entrada a torneira era cromada; na saída parece outra (plástico branco). Confirmar se foi trocada.', evidencia: 'Foto 1 da saída × foto 1 da entrada.', foto_indice: 0, situacao: 'aberto', justificativa: null, em: agora() },
  { id: 'a3', vistoria_id: V4, item_id: `${V4}-amb2-it2`, tipo: 'padrao', origem: 'ia', gravidade: 'baixa', descricao: 'Foto 1 está tremida; o risco do assento não aparece bem.', evidencia: null, foto_indice: 0, situacao: 'aberto', justificativa: null, em: agora() },
  { id: 'a5', vistoria_id: V4, item_id: `${V4}-amb0-it1`, tipo: 'foto_sem_texto', origem: 'ia', gravidade: 'media', descricao: 'Foto 1: mancha escura de umidade na base da parede, perto do rodapé. — o texto não cita.', evidencia: 'Mancha escura de umidade na base da parede, perto do rodapé.', foto_indice: 0, situacao: 'aberto', justificativa: null, em: agora() },
  { id: 'a6', vistoria_id: V4, item_id: `${V4}-amb0-it1`, tipo: 'padrao', origem: 'ia', gravidade: 'media', descricao: 'Pintura descrita como "nova" sem a cor; o padrão Renova pede a cor da pintura.', evidencia: 'pintura nova', foto_indice: null, situacao: 'aberto', justificativa: null, em: agora() },
  { id: 'a7', vistoria_id: V4, item_id: `${V4}-amb0-it1`, tipo: 'foto_sem_texto', origem: 'ia', gravidade: 'baixa', descricao: 'Foto 2: pequenos riscos na parede ao lado do interruptor. — o texto não cita.', evidencia: null, foto_indice: 1, situacao: 'resolvido', justificativa: null, em: agora() },
  { id: 'a4', vistoria_id: V4, item_id: null, tipo: 'faltou_descrever', origem: 'regra', gravidade: 'media', descricao: 'A vistoria não tem fotos dos medidores (água e luz).', evidencia: null, foto_indice: null, situacao: 'aberto', justificativa: null, em: agora() },
];
const execucoes = new Map<string, ExecucaoIa[]>();
const refazer: Refazer[] = [{ id: 'r0', vistoria_id: V4, ambiente_id: `${V4}-amb3`, item_id: `${V4}-amb3-it2`, motivo: 'Faltam as fotos do piso perto da janela.', situacao: 'pendente', por: 'revisor@exemplo.com', em: agora() }, { id: 'r1', vistoria_id: V1, ambiente_id: `${V1}-amb2`, item_id: `${V1}-amb2-it1`, motivo: 'Fotos do box estão escuras; refazer com flash.', situacao: 'pendente', por: 'revisor@exemplo.com', em: agora() }];
const dia = 86400000;
const links: LinkExterno[] = [
  { id: 'k1', token: 'demo-fotos', tipo: 'fotos', papel: 'imobiliaria', vistoria_id: V7, expira_em: new Date(Date.now() + 9 * dia).toISOString(), cancelado_em: null, criado_em: agora(), criado_por: 'revisor@exemplo.com', acessos: 3, ultimo_acesso: agora() },
  { id: 'k2', token: 'demo-contestacao', tipo: 'contestacao', papel: 'inquilino', vistoria_id: V7, expira_em: new Date(Date.now() + 6 * dia).toISOString(), cancelado_em: null, criado_em: agora(), criado_por: 'revisor@exemplo.com', acessos: 1, ultimo_acesso: agora() },
  { id: 'k3', token: 'demo-assinatura', tipo: 'assinatura', papel: 'locador', vistoria_id: V7, expira_em: new Date(Date.now() + 10 * dia - 60000).toISOString(), cancelado_em: null, criado_em: agora(), criado_por: 'revisor@exemplo.com', acessos: 0, ultimo_acesso: null },
  { id: 'k4', token: 'demo-expirado', tipo: 'contestacao', papel: 'locador', vistoria_id: V7, expira_em: new Date(Date.now() - 2 * dia).toISOString(), cancelado_em: null, criado_em: new Date(Date.now() - 12 * dia).toISOString(), criado_por: 'revisor@exemplo.com', acessos: 5, ultimo_acesso: new Date(Date.now() - 3 * dia).toISOString() },
];
const assinaturas: (Assinatura & { vistoria_id: string })[] = [
  { id: 's1', vistoria_id: vistorias[2].id, nome: 'João Ribeiro', documento: '11144477735', papel: 'locador', aceite_em: new Date(Date.now() - 2 * dia).toISOString(), hash_snapshot: 'demo-assinado' },
];
const contestacoes: (Omit<ContestacaoResumo, 'endereco' | 'total' | 'respondidos'>)[] = [
  { id: 'ct1', vistoria_id: V2, papel: 'inquilino', nome: 'Mariana Costa', enviada_em: new Date(Date.now() - dia).toISOString(), situacao: 'aberta' },
  { id: 'ct2', vistoria_id: vistorias[2].id, papel: 'locador', nome: 'João Ribeiro', enviada_em: new Date(Date.now() - 5 * dia).toISOString(), situacao: 'respondida' },
];
const apontamentos: Apontamento[] = [
  { id: 'ap1', contestacao_id: 'ct1', ambiente_id: `${V2}-amb0`, ambiente: 'Sala', item_id: `${V2}-amb0-it1`, item: 'Paredes', texto: 'A tomada já estava quebrada quando entrei no imóvel. Está na foto da vistoria de entrada.', fotos: ['ct1/a.jpg', 'ct1/b.jpg'], resposta: null, resposta_situacao: null, respondido_por: null, respondido_em: null },
  { id: 'ap2', contestacao_id: 'ct1', ambiente_id: `${V2}-amb1`, ambiente: 'Cozinha', item_id: `${V2}-amb1-it2`, item: 'Pia', texto: 'A torneira foi trocada por mim e está funcionando.', fotos: ['ct1/c.jpg'], resposta: null, resposta_situacao: null, respondido_por: null, respondido_em: null },
  { id: 'ap3', contestacao_id: 'ct2', ambiente_id: `${vistorias[2].id}-amb3`, ambiente: 'Quarto 1', item_id: `${vistorias[2].id}-amb3-it2`, item: 'Piso', texto: 'O laminado tem um risco perto da janela que não aparece no texto.', fotos: [], resposta: 'Conferido nas fotos 3 e 4; incluído no texto.', resposta_situacao: 'corrigido', respondido_por: 'revisor@exemplo.com', respondido_em: new Date(Date.now() - 4 * dia).toISOString() },
];

const laudoDe = (v: VistoriaDemo) => {
  const e = v.entrada_id ? vistorias.find((x) => x.id === v.entrada_id) : undefined;
  return montarLaudo(v.id, v.snapshot, {
    correcoes: correcoes.filter((c) => c.vistoria_id === v.id),
    vistoriador: v.vistoriador_nome,
    entrada: e ? { id: e.id, snapshot: e.snapshot } : undefined,
  });
};
// IA já passou nas vistorias que não são a V1 (a V1 mostra a revisão automática rodando).
for (const v of vistorias) {
  if (v.id === V1) continue;
  const its = laudoDe(v).ambientes.flatMap((a) => a.itens);
  execucoes.set(v.id, [{ item_id: null, situacao: 'concluida', em: agora() }, ...its.map((i) => ({ item_id: i.id, situacao: 'concluida' as const, em: agora() }))]);
}

const acessos = new Map<string, AcessoImob[]>([
  ['imob-exemplo', [
    { user_id: 'u1', email: 'atendimento@imobiliariaexemplo.com', nome: 'Bruna Martins', criado_em: '2026-09-02T12:00:00Z', ultimo_login: new Date(Date.now() - 3600000).toISOString() },
    { user_id: 'u2', email: 'vistorias@imobiliariaexemplo.com', nome: 'Rafael Gomes', criado_em: '2026-09-10T12:00:00Z', ultimo_login: null },
  ]],
]);

/** Ocupação por faixa ("09:00"… ou 'manha'/'tarde'), como rv_vagas (mesmo dia e região). */
function ocupacao(dia: string, faixa: string, regiao: string | null, ignorar?: string | null) {
  return agenda.filter((a) => a.dia === dia && faixaDe(a) === faixa && (a.grupo ?? null) === (regiao ?? null) && a.id !== ignorar).length;
}
/** Igual à mensagem de rv_conferir_capacidade (só horários fixos têm limite; períodos sem limite). */
function conferirVaga(dia: string, hora: string, regiao: string | null, ignorar?: string | null) {
  if (periodoDe(hora)) return;
  const lim = limiteDemo(regiao ?? null);
  if (lim === 0) throw new Error(`Não há vistoriador cadastrado na região ${regiao ?? ''} para vistoria acompanhada. Fale com o administrador da Renova.`);
  if (ocupacao(dia, hora, regiao, ignorar) >= lim) throw new Error(`Horário ${hora} de ${dataBr(dia).slice(0, 5)} lotado na região ${regiao ?? ''} (limite de ${lim} por horário). Escolha outro horário ou fale com o administrador da Renova.`);
}
/** "hora" do banco → portal_agenda.inicio. */
const inicioDe = (dia: string, hora: string) => (periodoDe(hora) ? HORA_PERIODO[periodoDe(hora)!] : `${dia}T${hora}`);

// Antes de `resc`/`rescisoes` (usado na montagem do módulo).
const nomeImob = (id: string | null | undefined) => imobs.find((i) => i.id === id)?.nome;
const resc = (r: Partial<Rescisao> & Pick<Rescisao, 'id' | 'imob_id' | 'imovel'>): Rescisao => ({
  numero: null, imobiliaria: imobs.find((i) => i.id === r.imob_id)?.nome ?? null, cidade: 'Piracicaba', contrato: null, inq_nome: null, inq_whats: null, inq_email: null,
  loc_nome: null, loc_whats: null, loc_email: null, data_aviso: null, data_limite: null, data_desocupacao: null, vistoria_em: null, agenda_id: null,
  codigo_rv: null, vist_email: null, etapa: 'aviso', status: 'ativa', laudo_liberado_em: null, laudo_url: null, criado_em: agora(),
  regiao: imobs.find((i) => i.id === r.imob_id)?.regiao ?? null, ...r,
});
const rescisoes: Rescisao[] = [
  resc({ id: 'rs1', numero: 118, imovel: 'Rua das Acácias, 214 - Ap 32', imob_id: 'imob-exemplo', inq_nome: 'Mariana Costa', loc_nome: 'João Ribeiro', contrato: 'C-2024-031', data_aviso: somarDias(hojeIso(), -25), data_desocupacao: somarDias(hojeIso(), 5) }),
  resc({ id: 'rs2', numero: 121, imovel: 'Rua das Acácias, 300', imob_id: 'imob-exemplo', inq_nome: 'Patrícia Alves', loc_nome: 'João Ribeiro', data_desocupacao: hojeIso(), agenda_id: 'rv-a1c', etapa: 'orcamento' }),
  resc({ id: 'rs3', numero: 97, imovel: 'Av. Brasil, 1020', imob_id: 'imob-casa', inq_nome: 'Fernando Lima', loc_nome: 'Mariana Costa', data_desocupacao: somarDias(hojeIso(), -3), codigo_rv: 'REVIST-2026-00031', vistoria_em: `${somarDias(hojeIso(), -2)}T13:30:00Z`, agenda_id: 'rv-antigo-31', etapa: 'orcamento', laudo_liberado_em: new Date(Date.now() - 86400000).toISOString(), laudo_url: '/vistorias/7f1c2a10-0000-4000-8000-000000000002/laudo' }),
  resc({ id: 'rs4', numero: 88, imovel: 'Rua Treze de Maio, 77', imob_id: 'imob-casa', inq_nome: 'Carla Dias', status: 'cancelada' }),
];

/** Linha como rv_vistorias / rv_imob_vistorias devolve. */
function resumoDemo(v: Omit<VistoriaDemo, 'snapshot'>, imob: boolean): VistoriaResumo {
  const r = revisoes.get(v.id)!;
  return {
    ...v, codigo_rv: v.id === V2 ? 'REVIST-2026-00031' : v.codigo_rv, agenda_id: v.id === V2 ? 'rv-antigo-31' : v.agenda_id,
    situacao: r.situacao, concluida: true, revisor_email: r.revisor_email, liberada_em: r.liberada_em,
    liberada_pela_ia: r.revisor_email === 'IA' && r.situacao !== 'em_revisao', imobiliaria: nomeImob(v.imob_id) ?? null,
    contestacoes_abertas: contestacoes.filter((c) => c.vistoria_id === v.id && c.situacao === 'aberta').length,
    achados_abertos: imob ? 0 : achados.filter((a) => a.vistoria_id === v.id && a.situacao === 'aberto').length,
  };
}

/** Perfil do demo: ?perfil=imob mostra o painel da imobiliária. */
function perfilDemo(): Perfil {
  try {
    const p = new URLSearchParams(window.location.search).get('perfil');
    if (p) sessionStorage.setItem('rv_demo_perfil', p);
    if (sessionStorage.getItem('rv_demo_perfil') === 'imob') {
      // Uma imobiliária por usuário (rv_minhas_imobiliarias devolve 0 ou 1 linha).
      return { tipo: 'imob', email: 'atendimento@imobiliariaexemplo.com', imobs: [{ id: 'imob-exemplo', nome: 'Imobiliária Exemplo', cidade: 'Piracicaba', regiao: 'PIRACICABA', admin: true }] };
    }
  } catch {
    /* sem sessionStorage */
  }
  let master = false;
  try { master = sessionStorage.getItem('rv_demo_perfil') === 'master'; } catch { /* sem sessionStorage */ }
  return { tipo: 'gestor', email: 'revisor@renovavistoria.com.br', master };
}

// ---------- Dados (painel interno) ----------
/** Data do laudo alterada (demonstração, em memória). */
const datasLaudoDemo = new Map<string, string>();
const garantiasDemo = new Map<string, Garantia | null>();
const medidoresDemo = new Map<string, 'inicio' | 'fim' | null>();
const padroesEscritaDemo = new Map<string, Record<string, string | null>>();
const chavesDemo = new Map<string, ChavesLaudo | null>();
const CHAVES_APP_DEMO: ChavesLaudo = { com: true, quantidade: 3, local: 'Com a imobiliária', motivo: '' };
const logDatasDemo: AlteracaoDataLaudo[] = [
  { id: 'dl2', vistoria_id: vid(6), em: new Date(Date.now() - 2 * 86400000).toISOString(), por: 'admin@imobiliaria-exemplo.com', por_nome: 'Admin Exemplo',
    data_anterior: null, data_nova: somarDias(hojeIso(), 15), data_automatica: somarDias(hojeIso(), -390), data_vistoria: somarDias(hojeIso(), -400), futura: true,
    motivo: 'Contrato novo começa no mês que vem', codigo_rv: 'RV-00098-251021', endereco: 'Rua das Acácias, 300', imobiliaria: 'Imobiliária Exemplo' },
  { id: 'dl1', vistoria_id: vid(7), em: new Date(Date.now() - 5 * 86400000).toISOString(), por: 'admin@imobiliaria-exemplo.com', por_nome: 'Admin Exemplo',
    data_anterior: null, data_nova: somarDias(hojeIso(), -6), data_automatica: somarDias(hojeIso(), -8), data_vistoria: somarDias(hojeIso(), -9), futura: false,
    motivo: 'Assinatura do contrato foi depois da liberação', codigo_rv: 'RV-00123-261020', endereco: 'Rua das Acácias, 214 - Ap 32', imobiliaria: 'Imobiliária Exemplo' },
];

const h = (min: number) => new Date(Date.now() - min * 60000).toISOString();
// Visita frustrada de exemplo: a 2ª entrada do dia (rv-a1b), cobrada pelo motivo (o inquilino não apareceu).
const frustradasDemo: VisitaFrustrada[] = [{
  id: 'fr-demo-1', agenda_id: 'rv-a1b', motivo: 'morador_ausente', motivo_rotulo: 'Inquilino/morador não apareceu ou atrasou',
  obs: 'Esperei 25 minutos e liguei duas vezes.', foto_path: 'frustradas/rv-a1b/demo.jpg', lat: -22.7262, lng: -47.6493, dist_m: 42,
  registrada_em: h(180), registrada_por: 'vistoriador@renovavistoria.com.br', situacao: 'registrada', cobrar: true, cobranca_motivo: null,
  cobranca_por: null, cobranca_em: null, imob_id: 'i2', fechamento_mes: '2026-11', dia: somarDias(seg, 0), tipo: 'ENTRADA',
  imovel: null, empresa: null, codigo_rv: null, vistoriador: 'Fernando Lima', vistoriador_nome: 'Fernando Lima',
}];
const logAlteracoesDemo: AlteracaoRegistrada[] = [
  { id: 6, em: h(12), quem: 'revisor@renovavistoria.com.br', quem_nome: 'Revisor Exemplo', tabela: 'rv_revisoes', chave: 'RV-00123-261020', op: 'update', campos: ['data_laudo'], antes: { data_laudo: null }, depois: { data_laudo: '2026-11-02' } },
  { id: 5, em: h(95), quem: 'tiago@renovavistoria.com.br', quem_nome: 'Tiago', tabela: 'rv_personalizacao', chave: 'Imobiliária Exemplo', op: 'update', campos: ['medidores_posicao'], antes: { medidores_posicao: 'fim' }, depois: { medidores_posicao: 'inicio' } },
  { id: 4, em: h(300), quem: 'tiago@renovavistoria.com.br', quem_nome: 'Tiago', tabela: 'rv_membros', chave: 'novo@renovavistoria.com.br', op: 'insert', campos: null, antes: null, depois: { nome: 'Novo Funcionário', papel: 'revisor', ativo: true } },
  { id: 3, em: h(1500), quem: 'tiago@renovavistoria.com.br', quem_nome: 'Tiago', tabela: 'rv_membros', chave: 'antigo@renovavistoria.com.br', op: 'update', campos: ['ativo'], antes: { ativo: true }, depois: { ativo: false } },
  { id: 2, em: h(2900), quem: 'revisor@renovavistoria.com.br', quem_nome: 'Revisor Exemplo', tabela: 'rv_revisoes', chave: 'RV-00098-251021', op: 'update', campos: ['situacao'], antes: { situacao: 'em_revisao' }, depois: { situacao: 'liberada' } },
  { id: 1, em: h(4300), quem: 'tiago@renovavistoria.com.br', quem_nome: 'Tiago', tabela: 'rv_api_chaves', chave: 'a1b2c3d4', op: 'insert', campos: null, antes: null, depois: { nome: 'Integração do Portal', limite_dia: 500 } },
];

export const dadosDemo: Dados = {
  async sessao() { return { email: perfilDemo().email }; },
  aoMudarSessao() { return () => {}; },
  async entrar() {},
  async recuperarSenha() {},
  async definirSenha() {},
  async sair() { sessionStorage.removeItem('rv_demo'); sessionStorage.removeItem('rv_demo_perfil'); window.location.href = import.meta.env.BASE_URL; },
  async perfil() { return perfilDemo(); },
  async membros() { return membros; },
  async imobiliarias() { return imobs; },

  async agenda(de, ate, escopo) {
    await espera();
    return agenda
      .filter((a) => a.dia >= de && a.dia <= ate && (!escopo?.imobId || a.empresa === nomeImob(escopo.imobId)))
      .sort((a, b) => (a.inicio ?? '').localeCompare(b.inicio ?? ''));
  },
  async agendamento(id) { return agenda.find((a) => a.id === id) ?? null; },
  async salvarAgendamento(f) {
    await espera();
    const m = membros.find((x) => x.email === f.vist_email);
    const regiao = imobs.find((x) => x.id === f.imob_id)?.regiao ?? null;
    conferirVaga(f.dia, f.hora, regiao, f.id);
    let locacaoId = f.locacao_id;
    if (locacaoId && locacoes.find((x) => x.id === locacaoId)?.imovel_id !== f.imovel.id) locacaoId = null;
    const antigo = agenda.find((a) => a.id === f.id);
    const linha: Agendamento = {
      ...antigo,
      id: f.id ?? `rv-${gerarToken().slice(0, 10)}`, codigo_rv: antigo?.codigo_rv ?? novoCodigo(), dia: f.dia, inicio: inicioDe(f.dia, f.hora), tipo: f.tipo, empresa: nomeImob(f.imob_id) ?? null,
      imovel: enderecoLinha(f.imovel), bairro: f.imovel.bairro, cidade: f.imovel.cidade, m2: f.m2, mobiliado: f.mobilia !== 'sem',
      vist_email: f.vist_email || null, vist_nome: m?.nome ?? null, obs: f.obs, grupo: regiao, imob_id: f.imob_id, imovel_id: f.imovel.id, mobilia: f.mobilia,
      planejados: f.planejados, chaves_local: f.chaves_local, chaves_contato: f.chaves_contato, locacao_id: locacaoId,
      garantia: f.garantia, acompanhada: f.acompanhada, origem_painel: 'rv',
      partes: f.partes ? (f.partes.length ? copia(f.partes) : null) : antigo?.partes ?? null,
      extras: f.extras ?? antigo?.extras ?? [],
    };
    const i = agenda.findIndex((a) => a.id === linha.id);
    if (i >= 0) agenda[i] = linha; else agenda.push(linha);
    return { id: linha.id, codigo_rv: linha.codigo_rv ?? null };
  },
  async imobAgendar(p) {
    await espera(300);
    const regiao = imobs.find((x) => x.id === p.imob_id)?.regiao ?? null;
    if (p.dia < hojeIso()) throw new Error('A data do agendamento já passou.');
    conferirVaga(p.dia, p.hora, regiao);
    let im = p.imovel_id ? imoveis.find((i) => i.id === p.imovel_id) : undefined;
    if (!im && p.imovel?.logradouro) im = await dadosDemo.salvarImovel({ ...p.imovel, logradouro: p.imovel.logradouro, imob_id: p.imob_id });
    const id = `rv-${gerarToken().slice(0, 10)}`;
    const codigo = novoCodigo();
    agenda.push({
      id, codigo_rv: codigo, dia: p.dia, inicio: inicioDe(p.dia, p.hora), tipo: p.tipo, empresa: nomeImob(p.imob_id) ?? null, imovel: im ? enderecoLinha(im) : '',
      bairro: im?.bairro ?? null, cidade: im?.cidade ?? null, m2: p.m2, mobiliado: p.mobilia !== 'sem', vist_email: null, vist_nome: null,
      obs: [p.obs, 'Pedido pela imobiliária (atendimento@imobiliariaexemplo.com)'].filter(Boolean).join(' · '), grupo: regiao, imob_id: p.imob_id,
      imovel_id: im?.id ?? null, mobilia: p.mobilia, planejados: p.planejados, chaves_local: p.chaves_local, chaves_contato: p.chaves_contato, locacao_id: null,
      garantia: p.garantia, acompanhada: p.acompanhada, origem_painel: 'rv', partes: p.partes.length ? copia(p.partes) : null,
      codigo_cliente: p.codigo_cliente?.trim().toUpperCase() || null, extras: p.extras ?? [],
    });
    return { id, codigo_rv: codigo };
  },
  async imobAgendamento(imobId, id) {
    await espera(150);
    const a = agenda.find((x) => x.id === id && x.empresa === nomeImob(imobId));
    if (!a) return null;
    const bloqueio = a.origem_painel !== 'rv' ? 'Este agendamento foi lançado pela equipe Renova. Para mudar, fale com a Renova.'
      : a.vist_email ? `Este agendamento já foi para o vistoriador${a.vist_nome ? ` (${a.vist_nome})` : ''}. Para mudar, fale com a Renova.`
      : a.dia < hojeIso() ? 'A data deste agendamento já passou. Para mudar, fale com a Renova.' : null;
    const proprio = (a.obs ?? '').includes('Pedido pela imobiliária (');
    const obsUsuario = (a.obs ?? '').split(' · ').filter((s) => s.trim() && !s.startsWith('Pedido pela imobiliária (') && s !== 'Imóvel a vincular pela equipe Renova').join(' · ');
    return { ...copia(a), editavel: !bloqueio, bloqueio, proprio, obs_usuario: proprio ? obsUsuario || null : null };
  },
  async imobEditarAgendamento(p) {
    await espera(300);
    const a = agenda.find((x) => x.id === p.id && x.empresa === nomeImob(p.imob_id));
    if (!a) throw new Error('Agendamento não encontrado.');
    if (a.origem_painel !== 'rv') throw new Error('Este agendamento foi lançado pela equipe Renova. Para mudar, fale com a Renova.');
    if (a.vist_email) throw new Error(`Este agendamento já foi para o vistoriador${a.vist_nome ? ` (${a.vist_nome})` : ''}. Para mudar, fale com a Renova.`);
    const proprio = (a.obs ?? '').includes('Pedido pela imobiliária (');
    if (!p.manter_quando) {
      if (p.dia < hojeIso()) throw new Error('Escolha uma data a partir de hoje.');
      const inicio = inicioDe(p.dia, p.hora);
      if (p.dia !== a.dia || inicio !== a.inicio) conferirVaga(p.dia, p.hora, a.grupo, a.id);
      Object.assign(a, { dia: p.dia, inicio, acompanhada: p.acompanhada, ...(proprio ? { tipo: p.tipo } : {}) });
    }
    if (proprio && p.trocar_imovel) {
      let im = p.imovel_id ? imoveis.find((i) => i.id === p.imovel_id) : undefined;
      if (!im && p.imovel?.logradouro) im = await dadosDemo.salvarImovel({ ...p.imovel, logradouro: p.imovel.logradouro, imob_id: p.imob_id });
      if (im) Object.assign(a, { imovel_id: im.id, imovel: enderecoLinha(im), bairro: im.bairro ?? null, cidade: im.cidade ?? null });
    }
    if (proprio) {
      const sistema = (a.obs ?? '').split(' · ').filter((s) => s.startsWith('Pedido pela imobiliária (') || s === 'Imóvel a vincular pela equipe Renova');
      a.obs = [p.obs.trim(), ...sistema].filter(Boolean).join(' · ') || null;
    }
    Object.assign(a, {
      m2: p.m2 ?? a.m2, mobilia: p.mobilia ?? a.mobilia, mobiliado: p.mobilia ? p.mobilia !== 'sem' : a.mobiliado, planejados: p.planejados ?? a.planejados,
      chaves_local: p.chaves_local, chaves_contato: p.chaves_contato || null, garantia: p.garantia, partes: p.partes.length ? copia(p.partes) : null,
      extras: p.extras ?? [],
      ...(p.codigo_mudou ? { codigo_cliente: p.codigo_cliente?.trim().toUpperCase() || null } : {}),
    });
    return { id: a.id, codigo_rv: a.codigo_rv ?? null };
  },
  async vagas(dia, regiao) {
    await espera(80);
    const lim = limiteDemo(regiao);
    const h = HORARIOS.map((x): Vaga => { const o = ocupacao(dia, x, regiao); return { slot: x, tipo: 'horario', ocupadas: o, limite: lim, livre: Math.max(0, lim - o) }; });
    return [...h, ...(['manha', 'tarde'] as const).map((p): Vaga => ({ slot: HORA_PERIODO[p], tipo: 'periodo', ocupadas: ocupacao(dia, p, regiao), limite: null, livre: null }))];
  },
  async vistoriaDoAgendamento(a, escopo) {
    const vs = await dadosDemo.vistorias(escopo);
    return vs.find((v) => v.agenda_id === a.id) ?? null;
  },
  async atribuirVistoriador(agendaId, email) {
    await espera();
    const a = agenda.find((x) => x.id === agendaId);
    if (!a) throw new Error('Agendamento não encontrado.');
    const m = membros.find((x) => x.email === email);
    a.vist_email = m?.email ?? null;
    a.vist_nome = m?.nome ?? null;
    if (a.vist_email) {
      const t = atribuicoes.get(agendaId);
      atribuicoes.set(agendaId, { ...(t ?? infoVazia(a)), situacao: t?.situacao === 'sugerida' && t.sugerido_email === a.vist_email ? 'aprovada' : 'atribuida',
        vist_nome: a.vist_nome, atribuida_em: agora(), automatica: false, atribuida_por: 'demo@renovavistoria.com.br' });
    }
  },
  async atribuicaoInfo(ids) {
    await espera(60);
    return agenda.filter((a) => ids.includes(a.id)).map((a) => ({ ...(atribuicoes.get(a.id) ?? infoVazia(a)), vist_nome: a.vist_nome }));
  },
  async sugerirVistoriador(agendaId) {
    await espera();
    const a = agenda.find((x) => x.id === agendaId);
    if (!a) return [];
    return candidatosDemo(a);
  },
  async atribuirAuto(agendaId, modo) {
    await espera();
    const a = agenda.find((x) => x.id === agendaId);
    if (!a) return { ok: false, motivo: 'Agendamento não encontrado.' };
    if (a.vist_email) return { ok: false, motivo: 'Já tem vistoriador.' };
    const top = candidatosDemo(a).find((c) => c.disponivel);
    if (!top) {
      atribuicoes.set(a.id, { ...infoVazia(a), situacao: 'sem_candidato', motivo: 'Nenhum vistoriador livre.' });
      return { ok: false, situacao: 'sem_candidato', motivo: 'Nenhum vistoriador livre.' };
    }
    const m = modo ?? atribuicaoCfg.modo;
    if (m === 'sugerida') {
      atribuicoes.set(a.id, { ...infoVazia(a), situacao: 'sugerida', modo: 'sugerida', sugerido_email: top.email, sugerido_nome: top.nome, motivo: top.motivo, candidatos: candidatosDemo(a) });
      return { ok: false, situacao: 'sugerida', vist_email: top.email, vist_nome: top.nome, motivo: top.motivo };
    }
    a.vist_email = top.email;
    a.vist_nome = top.nome;
    atribuicoes.set(a.id, { ...infoVazia(a), situacao: 'atribuida', modo: 'automatica', vist_nome: top.nome, atribuida_em: agora(), automatica: true, atribuida_por: 'auto', motivo: top.motivo, candidatos: candidatosDemo(a) });
    return { ok: true, situacao: 'atribuida', vist_email: top.email, vist_nome: top.nome, motivo: top.motivo };
  },
  async atribuicaoConfig() { await espera(); return { ...atribuicaoCfg, fila_email_ok: false }; },
  async salvarAtribuicao(c) { await espera(); Object.assign(atribuicaoCfg, c); return { ...atribuicaoCfg }; },
  async equipeRegioes(): Promise<EquipeRegioes> {
    await espera();
    const opcoes = [...new Set([...imobs.map((i) => i.regiao), ...Object.values(regioesDemo).flat(), 'CERQUILHO / TIETÊ'].filter(Boolean) as string[])].sort();
    return {
      pode_editar: true, folga: 1, opcoes, regioes: limitesDemo(),
      vistoriadores: membros.map((m) => ({ email: m.email, nome: m.nome, regioes: [...(regioesDemo[m.email] ?? [])], tem_login: true })),
    };
  },
  async definirRegioesVistoriador(email, regioes) {
    await espera();
    regioesDemo[email] = [...new Set(regioes.map((r) => r.trim()).filter(Boolean))];
    const m = membros.find((x) => x.email === email);
    if (m) m.regiao = regioesDemo[email][0] ?? null;
  },
  async limitesHorario() { await espera(60); return limitesDemo(); },
  async situacaoDataLaudo(vistoriaId): Promise<SituacaoDataLaudo> {
    await espera(60);
    const hoje = new Date().toISOString().slice(0, 10);
    const max = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
    return { pode: true, motivo: null, data_laudo: datasLaudoDemo.get(vistoriaId) ?? null, data_automatica: hoje, data_vistoria: '2026-10-20', maxima: max };
  },
  async alterarDataLaudo(vistoriaId, data, motivo) {
    await espera(120);
    if ((motivo ?? '').trim().length < 5) throw new Error('Escreva o motivo da alteração.');
    const antes = datasLaudoDemo.get(vistoriaId) ?? null;
    if (antes === data) return { mudou: false };
    const hoje = new Date().toISOString().slice(0, 10);
    const futura = !!data && data > hoje;
    if (data) datasLaudoDemo.set(vistoriaId, data); else datasLaudoDemo.delete(vistoriaId);
    const rv = revisoes.get(vistoriaId);
    if (rv) rv.data_laudo = data;
    logDatasDemo.unshift({ id: uuid(), vistoria_id: vistoriaId, em: agora(), por: 'admin@imobiliaria-exemplo.com', por_nome: 'Admin Exemplo',
      data_anterior: antes, data_nova: data, data_automatica: hoje, data_vistoria: '2026-10-20', futura, motivo: motivo.trim(),
      codigo_rv: 'RV-00123-261020', endereco: 'Rua das Acácias, 214 - Ap 32', imobiliaria: 'Imobiliária Exemplo' });
    return { mudou: true, futura };
  },
  async logDatasLaudo() { await espera(60); return logDatasDemo; },
  async logAlteracoes() { await espera(60); return logAlteracoesDemo; },
  async frustradas(de, ate) {
    await espera(60);
    return frustradasDemo.map((f) => { const a = agenda.find((x) => x.id === f.agenda_id); return { ...f, dia: a?.dia ?? f.dia, imovel: a?.imovel ?? f.imovel, empresa: a?.empresa ?? f.empresa, codigo_rv: a?.codigo_rv ?? f.codigo_rv }; })
      .filter((f) => f.dia >= de && f.dia <= ate);
  },
  async urlFotoFrustrada() { return null; },
  async corrigirFrustrada(id, f) {
    const x = frustradasDemo.find((v) => v.id === id);
    if (x) { x.cobrar = f.cobrar; x.situacao = f.anular ? 'anulada' : 'registrada'; x.cobranca_motivo = f.motivo; x.cobranca_por = 'tiago@renovavistoria.com.br'; x.cobranca_em = new Date().toISOString(); if (f.imob) x.imob_id = f.imob; }
    return { cobrar: f.cobrar, situacao: f.anular ? 'anulada' : 'registrada', lancada: true };
  },
  async garantiaDaVistoria(vistoriaId) { await espera(60); return garantiasDemo.has(vistoriaId) ? garantiasDemo.get(vistoriaId) ?? null : 'fianca'; },
  async medidoresDoLaudo(vistoriaId): Promise<MedidoresDoLaudo> {
    await espera(60);
    const propria = medidoresDemo.get(vistoriaId) ?? null;
    return { posicao: propria ?? 'fim', propria: propria !== null, padrao: 'fim' };
  },
  async alterarMedidor() { await espera(120); return { mudou: true }; },
  async alterarMedidores(vistoriaId, posicao) {
    await espera(120);
    if ((medidoresDemo.get(vistoriaId) ?? null) === posicao) return { mudou: false };
    medidoresDemo.set(vistoriaId, posicao);
    return { mudou: true };
  },
  async sugerirRespostaContestacao() {
    await espera(900);
    return {
      decisao: 'procede', caminho: 'corrigir', confianca: 'media', fotos_laudo: 2, fotos_pessoa: 1,
      analise: 'O texto do laudo descreve a parede em bom estado, mas a foto enviada mostra uma trinca fina junto à janela, que também aparece na segunda foto do laudo. O defeito não foi registrado.',
      resposta: 'Analisamos as fotos e confirmamos a trinca junto à janela, que não constava no texto. O laudo foi corrigido para registrar esse defeito, que já existia na entrega do imóvel.',
      texto_corrigido: 'Pintura branca, com trinca fina junto à janela. Em bom estado.',
      base_legal: ['art. 22, V', 'art. 23, III'],
      conferir: 'Confirme na foto do laudo se a trinca é a mesma apontada pela pessoa.',
    };
  },
  async chavesDoLaudo(vistoriaId): Promise<ChavesDoLaudo> {
    await espera(60);
    const propria = chavesDemo.get(vistoriaId) ?? null;
    return { atual: propria ?? CHAVES_APP_DEMO, propria: propria !== null, do_app: CHAVES_APP_DEMO };
  },
  async padraoEscrita(imobId) { await espera(60); return { entrada: null, saida: null, constatacao: null, revistoria: null, ...(padroesEscritaDemo.get(imobId) ?? {}) }; },
  async salvarPadraoEscrita(imobId, tipo, texto) {
    await espera(120);
    padroesEscritaDemo.set(imobId, { ...(padroesEscritaDemo.get(imobId) ?? {}), [tipo]: texto.trim() || null });
    return { entrada: null, saida: null, constatacao: null, revistoria: null, ...(padroesEscritaDemo.get(imobId) ?? {}) };
  },
  async historicoCampo() { return []; },
  async senhaFechadura() { return ''; },
  async salvarSenhaFechadura() { /* demonstração */ },
  async alterarChaves(vistoriaId, chaves) {
    await espera(120);
    if (JSON.stringify(chavesDemo.get(vistoriaId) ?? null) === JSON.stringify(chaves)) return { mudou: false };
    chavesDemo.set(vistoriaId, chaves);
    return { mudou: true };
  },
  async alterarGarantia(vistoriaId, garantia) {
    await espera(120);
    const antes = garantiasDemo.has(vistoriaId) ? garantiasDemo.get(vistoriaId) ?? null : 'fianca';
    if (antes === garantia) return { mudou: false };
    garantiasDemo.set(vistoriaId, garantia);
    return { mudou: true };
  },
  async rescisoes(escopo) {
    await espera();
    return rescisoes
      .filter((r) => !escopo?.imobId || r.imob_id === escopo.imobId)
      .map((r) => {
        const a = agenda.find((x) => x.id === r.agenda_id);
        return a ? { ...r, codigo_rv: a.codigo_rv ?? r.codigo_rv, vist_email: a.vist_email ?? r.vist_email, vistoria_em: r.vistoria_em ?? (a.inicio?.includes('T') ? new Date(a.inicio).toISOString() : `${a.dia}T12:00:00Z`) } : r;
      });
  },
  async rescisao(id, escopo) {
    return (await dadosDemo.rescisoes(escopo)).find((r) => r.id === id) ?? null;
  },
  async agendarDaRescisao(id, d): Promise<Agendado> {
    const r = rescisoes.find((x) => x.id === id);
    if (!r) throw new Error('Rescisão não encontrada.');
    if (r.status === 'cancelada') throw new Error('Esta rescisão está cancelada.');
    if (r.agenda_id) throw new Error(`Esta rescisão já tem vistoria agendada (${r.codigo_rv ?? r.agenda_id}).`);
    if (d.dia < hojeIso()) throw new Error('Data inválida ou já passou.');
    // Cadastro único do imóvel pelo endereço da rescisão.
    const im = imoveis.find((x) => enderecoLinha(x) === r.imovel) ?? await dadosDemo.salvarImovel({ logradouro: r.imovel ?? '', cidade: r.cidade, imob_id: r.imob_id });
    const res = await dadosDemo.salvarAgendamento({
      imovel: im, tipo: 'SAIDA', dia: d.dia, hora: d.hora, acompanhada: true, vist_email: d.vist_email ?? '', imob_id: r.imob_id,
      m2: im.m2, mobilia: im.mobilia ?? 'sem', planejados: !!im.planejados, chaves_local: null, chaves_contato: '',
      locacao_id: null, garantia: null, obs: [d.obs, `Rescisão nº ${r.numero}`].filter(Boolean).join(' · '),
    });
    Object.assign(r, { agenda_id: res.id, codigo_rv: res.codigo_rv, vistoria_em: new Date(`${d.dia}T${d.hora}:00`).toISOString() });
    return res;
  },
  async buscar(texto, escopo) {
    await espera(120);
    const t = semAcento(texto.trim());
    if (!t) return [];
    const nome = escopo?.imobId ? nomeImob(escopo.imobId) : null;
    const res: ResultadoBusca[] = [];
    for (const v of await dadosDemo.vistorias(escopo)) if (semAcento(`${v.codigo_rv} ${v.endereco}`).includes(t)) res.push({ tipo: 'vistoria', codigo_rv: v.codigo_rv ?? null, titulo: v.endereco, detalhe: `Vistoria de ${rotuloTipo(v.tipo)} · ${v.vistoriador_nome}`, link: `/vistorias/${v.id}` });
    for (const a of agenda) if ((!nome || a.empresa === nome) && semAcento(`${a.codigo_rv} ${a.imovel}`).includes(t)) res.push({ tipo: 'agendamento', codigo_rv: a.codigo_rv ?? null, titulo: a.imovel ?? '', detalhe: `${rotuloTipo(a.tipo)} · ${dataBr(a.dia)}${a.vist_nome ? ` · ${a.vist_nome}` : ''}`, link: escopo?.imobId ? `/agenda?d=${a.dia}` : `/agenda/${a.id}` });
    for (const r of await dadosDemo.rescisoes(escopo)) if (semAcento(`${r.codigo_rv ?? ''} ${r.numero ?? ''} ${r.imovel ?? ''} ${r.inq_nome ?? ''}`).includes(t)) res.push({ tipo: 'rescisao', codigo_rv: r.codigo_rv, titulo: r.imovel ?? '', detalhe: `Rescisão nº ${r.numero ?? '—'}${r.inq_nome ? ` · ${r.inq_nome}` : ''}`, link: linkDaRescisao(r, !escopo?.imobId) });
    for (const i of await dadosDemo.buscarImoveis(texto, escopo)) res.push({ tipo: 'imovel', codigo_rv: null, titulo: enderecoLinha(i), detalhe: [i.bairro, i.cidade].filter(Boolean).join(' · '), link: `/imoveis/${i.id}` });
    return res.slice(0, 40);
  },

  async buscarImoveis(texto, escopo) {
    await espera(80);
    const t = semAcento(texto.trim());
    return imoveis.filter((i) => (!escopo?.imobId || i.imob_id === escopo.imobId) && (!t || semAcento(`${enderecoLinha(i)} ${i.bairro} ${i.cidade} ${i.cep} ${i.codigo_imobiliaria ?? ''}`).includes(t) || (soDigitos(t).length >= 5 && (i.cep ?? '').includes(soDigitos(t)))));
  },
  async imovel(id) { return imoveis.find((i) => i.id === id) ?? null; },
  async salvarImovel(i) {
    await espera();
    if (i.id) {
      const k = imoveis.findIndex((x) => x.id === i.id);
      imoveis[k] = { ...imoveis[k], ...i } as Imovel;
      return imoveis[k];
    }
    const novo: Imovel = { id: uuid(), cep: soDigitos(i.cep) || null, logradouro: i.logradouro, numero: i.numero ?? null, complemento: i.complemento ?? null, bairro: i.bairro ?? null, cidade: i.cidade ?? null, uf: i.uf ?? null, tipo: i.tipo ?? null, m2: i.m2 ?? null, mobilia: i.mobilia ?? null, planejados: i.planejados ?? null, imob_id: i.imob_id ?? null, codigo_imobiliaria: i.codigo_imobiliaria ?? null, obs: i.obs ?? null };
    imoveis.unshift(novo);
    return novo;
  },
  async locacoes(imovelId) {
    return locacoes.filter((l) => l.imovel_id === imovelId).map((l) => ({ ...l, inquilino: pessoas.find((p) => p.id === l.inquilino_id) ?? null, locador: pessoas.find((p) => p.id === l.locador_id) ?? null }));
  },
  async locacao(id) {
    const l = locacoes.find((x) => x.id === id);
    return l ? { ...l, inquilino: pessoas.find((p) => p.id === l.inquilino_id) ?? null, locador: pessoas.find((p) => p.id === l.locador_id) ?? null } : null;
  },
  async salvarLocacao(l) {
    if (l.id) {
      const k = locacoes.findIndex((x) => x.id === l.id);
      locacoes[k] = { ...locacoes[k], ...l };
      return locacoes[k];
    }
    const nova = { id: uuid(), imob_id: null, inquilino_id: null, locador_id: null, inicio: null, fim: null, contrato: null, ativo: true, criado_em: agora(), ...l };
    locacoes.unshift(nova);
    return nova;
  },
  async linhaDoTempo(imovel, escopo) {
    const ev: EventoLinha[] = [];
    for (const a of agenda.filter((x) => x.imovel_id === imovel.id)) ev.push({ quando: a.inicio ?? a.dia, tipo: 'agendamento', titulo: `Agendamento · ${a.tipo}`, detalhe: [a.vist_nome, a.empresa].filter(Boolean).join(' · '), link: escopo?.imobId ? undefined : `/agenda/${a.id}` });
    for (const v of vistorias.filter((x) => x.imovel_id === imovel.id && (!escopo?.imobId || revisoes.get(x.id)!.situacao !== 'em_revisao'))) ev.push({ quando: v.data ?? v.atualizado_em, tipo: 'vistoria', titulo: `Vistoria · ${v.tipo}`, detalhe: `${v.vistoriador_nome} · ${v.fotos_confirmadas}/${v.total_fotos} fotos`, link: `/vistorias/${v.id}` });
    if (!escopo?.imobId) for (const l of await dadosDemo.locacoes(imovel.id)) ev.push({ quando: l.inicio ?? '', tipo: 'locacao', titulo: 'Locação', detalhe: `Inquilino: ${l.inquilino?.nome ?? '—'} · Locador: ${l.locador?.nome ?? '—'}` });
    return ev.sort((a, b) => (a.quando < b.quando ? 1 : -1));
  },

  async pessoas(texto) {
    const t = semAcento(texto ?? '');
    return pessoas.filter((p) => !t || semAcento(`${p.nome} ${p.email} ${p.documento}`).includes(t)).sort((a, b) => a.nome.localeCompare(b.nome));
  },
  async salvarPessoa(p) {
    await espera();
    if (p.id) {
      const k = pessoas.findIndex((x) => x.id === p.id);
      pessoas[k] = { ...pessoas[k], ...p, documento: soDigitos(p.documento) || null };
      return pessoas[k];
    }
    const nova: Pessoa = { id: uuid(), nome: p.nome, documento: soDigitos(p.documento) || null, email: p.email ?? null, whats: soDigitos(p.whats) || null };
    pessoas.push(nova);
    return nova;
  },
  async excluirPessoa(id) {
    if (locacoes.some((l) => l.inquilino_id === id || l.locador_id === id)) throw new Error('Esta pessoa está ligada a uma locação e não pode ser excluída.');
    pessoas.splice(pessoas.findIndex((p) => p.id === id), 1);
  },

  async vistorias(escopo) {
    await espera();
    return vistorias
      .filter((v) => !escopo?.imobId || (v.imob_id === escopo.imobId && revisoes.get(v.id)!.situacao !== 'em_revisao'))
      .map(({ snapshot: _s, ...v }) => resumoDemo(v, !!escopo?.imobId))
      .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''));
  },
  async vistoriaBasica(id) {
    const v = vistorias.find((x) => x.id === id);
    if (!v) throw new Error('Vistoria não encontrada.');
    const r = resumoDemo((({ snapshot: _s, ...x }) => x)(v), false);
    return { tipo: r.tipo, endereco: r.endereco, codigo_rv: r.codigo_rv ?? null, situacao: revisoes.get(id)?.situacao ?? 'em_revisao' };
  },
  async revisao(id, escopo) {
    await espera();
    const v = vistorias.find((x) => x.id === id);
    if (!v || (escopo?.imobId && (v.imob_id !== escopo.imobId || revisoes.get(id)!.situacao === 'em_revisao'))) throw new Error('Vistoria não encontrada (ou ainda em revisão).');
    const { snapshot: _s, ...resumo } = v;
    const laudo = laudoDe(v);
    if (v.fotos_confirmadas < v.total_fotos) {
      // simula fotos que ainda não chegaram
      let falta = v.total_fotos - v.fotos_confirmadas;
      for (const a of [...laudo.ambientes].reverse()) for (const it of [...a.itens].reverse()) for (const f of it.fotos) if (falta > 0) { f.confirmada = false; falta--; }
      laudo.fotosFaltando = v.total_fotos - v.fotos_confirmadas;
    }
    const conts = (await dadosDemo.contestacoes()).filter((c) => c.vistoria_id === id);
    return {
      resumo: resumoDemo(resumo, !!escopo?.imobId),
      laudo,
      revisao: revisoes.get(id)!,
      correcoes: correcoes.filter((c) => c.vistoria_id === id),
      refazer: refazer.filter((r) => r.vistoria_id === id),
      links: links.filter((l) => l.vistoria_id === id).sort((a, b) => b.criado_em.localeCompare(a.criado_em)),
      assinaturas: assinaturas.filter((a) => a.vistoria_id === id),
      // código do laudo: muda quando há correção depois da assinatura (igual a rv_hash_laudo)
      hashLaudo: assinaturas.some((a) => a.vistoria_id === id && correcoes.some((c) => c.vistoria_id === id && c.em > a.aceite_em && (c.situacao === 'aplicada' || c.situacao === 'aceita'))) ? 'demo-corrigido' : 'demo-assinado',
      achados: escopo?.imobId ? [] : achados.filter((a) => a.vistoria_id === id),
      execucoes: execucoes.get(id) ?? [],
      contestacoes: conts,
      iaPendentes: null, // demo: o que falta vem das execuções (pendentesIa)
    };
  },
  async ajustarMidia() { throw new Error('No modo demonstração as fotos não mudam.'); },
  async incluirMidia() { throw new Error('No modo demonstração as fotos não mudam.'); },
  async criarVistoriaWeb() { await espera(150); return { id: '7f1c2a10-0000-4000-8000-000000000001', nova: false }; },
  async salvarAmbientePainel() { await espera(150); return { id: 'painel-demo' }; },
  async renomearAmbiente() { await espera(150); },
  async excluirAmbientePainel() { await espera(150); },
  async urlsFotos(caminhos) {
    return Object.fromEntries(caminhos.map((c) => [c, fotoFicticia(c)]));
  },
  async urlVideo() { await espera(200); return `${import.meta.env.BASE_URL}demo/video.mp4`; },
  async corrigirTexto(c) { correcoes.push({ ...c, id: uuid(), por: 'revisor@exemplo.com', em: agora(), origem: 'manual', situacao: 'aplicada', tipo: 'escrita' }); },
  async substituirTextos(vistoriaId, trocas) {
    const ids: string[] = [];
    const substituidas: string[] = [];
    for (const t of trocas) {
      if (t.texto_novo.trim() === t.texto_antes.trim()) continue;
      const vig = correcoes.filter((c) => c.vistoria_id === vistoriaId && c.item_id === t.item_id && ['aplicada', 'aceita'].includes(c.situacao ?? '')).sort((a, b) => a.em.localeCompare(b.em)).pop();
      if (vig && vig.origem === 'ia' && vig.situacao === 'aplicada') { vig.situacao = 'substituida'; substituidas.push(vig.id); }
      const id = uuid();
      correcoes.push({ id, vistoria_id: vistoriaId, item_id: t.item_id, ambiente: t.ambiente, item: t.item, texto_original: t.texto_antes, texto_corrigido: t.texto_novo.trim(), por: 'revisor@exemplo.com', em: new Date(Date.now() + ids.length).toISOString(), origem: 'manual', situacao: 'aplicada', tipo: 'escrita', alteracoes: t.alteracoes });
      ids.push(id);
    }
    return { ids, substituidas, itens: ids.length };
  },
  async desfazerSubstituicao(_v, r) {
    let n = 0;
    for (const c of correcoes) {
      if (r.ids.includes(c.id) && c.situacao === 'aplicada') { c.situacao = 'desfeita'; n++; }
      if (r.substituidas.includes(c.id) && c.situacao === 'substituida') c.situacao = 'aplicada';
    }
    return n;
  },
  async dicionarioRenova() { return [...dicionarioDemo]; },
  async incluirNoDicionario(p) { dicionarioDemo.add(p.trim().toLowerCase()); },
  async pedirRefazer(r) { refazer.push({ ...r, id: uuid(), situacao: 'pendente', por: 'revisor@exemplo.com', em: agora() }); },
  async cancelarRefazer(id) { const r = refazer.find((x) => x.id === id); if (r) r.situacao = 'cancelado'; },
  async bloqueiosLiberacao(id) {
    const v = vistorias.find((x) => x.id === id)!;
    return bloqueiosLocais({ resumo: { concluida: true }, laudo: laudoDe(v), achados: achados.filter((a) => a.vistoria_id === id), execucoes: execucoes.get(id) ?? [], correcoes: correcoes.filter((x) => x.vistoria_id === id), refazer: refazer.filter((x) => x.vistoria_id === id) });
  },
  async liberar(id) {
    await espera();
    const v = vistorias.find((x) => x.id === id)!;
    const b = await dadosDemo.bloqueiosLiberacao(id);
    if (!b.pode) throw new Error(`Não é possível liberar: ${b.bloqueios.map((x) => x.mensagem).join(' ')}`);
    void v;
    const r = revisoes.get(id)!; r.situacao = 'liberada'; r.liberada_em = agora(); r.revisor_email = 'revisor@renovavistoria.com.br';
  },
  async definirSituacao(id, situacao) {
    await espera();
    const r = revisoes.get(id)!;
    if (situacao === 'liberada') return dadosDemo.liberar(id);
    if (situacao !== 'em_revisao' && r.situacao === 'em_revisao') throw new Error('A vistoria precisa estar liberada antes.');
    if (situacao === 'em_revisao') { r.liberada_em = null; }
    r.situacao = situacao;
  },
  async criarLink(n) {
    await espera();
    if (revisoes.get(n.vistoria_id)?.situacao === 'em_revisao') throw new Error('Links só podem ser gerados depois que a vistoria é liberada.');
    if (n.dias < 1 || n.dias > 10) throw new Error('A validade do link vai de 1 a 10 dias.');
    const l: LinkExterno = { id: uuid(), token: `demo-${n.tipo}-${gerarToken().slice(0, 32)}`, tipo: n.tipo, papel: n.papel, vistoria_id: n.vistoria_id, expira_em: new Date(Date.now() + n.dias * dia).toISOString(), cancelado_em: null, criado_em: agora(), criado_por: 'revisor@exemplo.com', acessos: 0, ultimo_acesso: null };
    links.push(l);
    return l;
  },
  async cancelarLink(id) { const l = links.find((x) => x.id === id); if (l && !l.cancelado_em) l.cancelado_em = agora(); },
  async refazerLink(id, dias) {
    const l = links.find((x) => x.id === id)!;
    await dadosDemo.cancelarLink(id);
    return dadosDemo.criarLink({ vistoria_id: l.vistoria_id, tipo: l.tipo, papel: l.papel, dias });
  },
  async reiniciarContestacao(linkId, dias) {
    const l = links.find((x) => x.id === linkId)!;
    l.cancelado_em = null; l.expira_em = new Date(Date.now() + dias * 864e5).toISOString();
    l.reaberturas = (l.reaberturas ?? 0) + 1; l.reaberto_em = agora();
    return { expira_em: l.expira_em, apontamentos_limpos: 0, reinicios: l.reaberturas };
  },
  async assinaturas(vid) { return assinaturas.filter((a) => a.vistoria_id === vid); },
  async partesVistoria(id) {
    await espera(120);
    const achar = (vid: string, nivel: number): PartesVistoria => {
      const rev = partesRevisao.get(vid);
      if (rev?.length) return { partes: copia(rev), origem: 'vistoria' };
      const v = vistorias.find((x) => x.id === vid);
      const ag = v?.agenda_id ? agenda.find((a) => a.id === v.agenda_id) : undefined;
      if (ag?.partes?.length) return { partes: copia(ag.partes), origem: 'agendamento' };
      if (v?.entrada_id && nivel < 3) {
        const o = achar(v.entrada_id, nivel + 1);
        if (o.partes.length && o.origem !== 'locacao') return { partes: o.partes, origem: 'entrada' };
      }
      // dados antigos: inquilino e locador da locação do imóvel
      const l = locacoes.find((x) => x.imovel_id === v?.imovel_id && x.ativo);
      const pes = (pid: string | null, papel: Parte['papel']): Parte[] => {
        const p = pessoas.find((x) => x.id === pid);
        return p ? [{ papel, tipo: soDigitos(p.documento).length === 14 ? 'pj' : 'pf', nome: p.nome, documento: p.documento, email: p.email, whats: p.whats }] : [];
      };
      const antigas = l ? [...pes(l.locador_id, 'locador'), ...pes(l.inquilino_id, 'locatario')] : [];
      return antigas.length ? { partes: antigas, origem: 'locacao' } : { partes: [], origem: 'nenhuma' };
    };
    if (!vistorias.some((x) => x.id === id)) throw new Error('Vistoria não encontrada.');
    return achar(id, 0);
  },
  async razoesImobiliaria() { return [{ nome: 'IMOBILIÁRIA EXEMPLO LTDA', cnpj: '11222333000181' }]; },
  async salvarPartesVistoria(id, partes) {
    await espera(200);
    if (!vistorias.some((x) => x.id === id)) throw new Error('Vistoria não encontrada.');
    const limpas = copia(partes.filter((p) => p.nome.trim()).slice(0, 40));
    if (limpas.length) partesRevisao.set(id, limpas); else partesRevisao.delete(id);
    return limpas;
  },

  async iaRevisarGeral(vid) {
    await espera(500);
    const ex = execucoes.get(vid) ?? [];
    ex.push({ item_id: null, situacao: 'concluida', em: agora() });
    execucoes.set(vid, ex);
    if (vid === V1) achados.push({ id: uuid(), vistoria_id: vid, item_id: null, tipo: 'faltou_descrever', origem: 'regra', gravidade: 'baixa', descricao: 'O banheiro tem só 3 itens; confira se faltou o piso e o teto.', evidencia: null, foto_indice: null, situacao: 'aberto', justificativa: null, em: agora() });
  },
  async iaDescreverItem(_vid, _itemId) {
    await new Promise((ok) => setTimeout(ok, 600));
    return { texto: 'Alvenaria com pintura em bom estado na cor branco gelo; duas tomadas de plástico em bom estado e um interruptor de plástico em bom estado; uma tomada com o espelho quebrado.', avisos: ['Funcionamento das tomadas não se vê na foto: confirme com o vistoriador.'], cor_locador: 'branco gelo' };
  },
  async iaRevisarItem(vid, itemId, _forcar) {
    await espera(250 + Math.random() * 300);
    const ex = execucoes.get(vid) ?? [];
    ex.push({ item_id: itemId, situacao: 'concluida', em: agora() });
    execucoes.set(vid, ex);
    setTimeout(() => liberacaoAutomatica(vid), 0);
    const v = vistorias.find((x) => x.id === vid)!;
    const it = laudoDe(v).ambientes.flatMap((a) => a.itens.map((i) => ({ ...i, amb: a.nome }))).find((i) => i.id === itemId);
    if (!it) return;
    if (it.nome === 'Teto' && it.texto.includes('bom estado na cor')) {
      correcoes.push({ id: uuid(), vistoria_id: vid, item_id: itemId, ambiente: it.amb, item: it.nome, texto_original: it.texto, texto_corrigido: it.texto.replace('bom estado na cor', 'bom estado, na cor'), por: 'ia', em: agora(), origem: 'ia', situacao: 'aplicada', tipo: 'escrita', alteracoes: [{ de: 'bom estado na cor', para: 'bom estado, na cor', motivo: 'pontuacao', tipo: 'escrita' }] });
    }
    if (it.amb === 'Sala' && it.nome === 'Paredes') {
      achados.push({ id: uuid(), vistoria_id: vid, item_id: itemId, tipo: 'foto_sem_texto', origem: 'ia', gravidade: 'alta', descricao: 'A foto 3 mostra uma mancha de umidade perto do rodapé que não está no texto.', evidencia: 'Foto 3, canto inferior direito.', foto_indice: 2, situacao: 'aberto', justificativa: null, em: agora() });
    }
    if (it.amb === 'Banheiro' && it.nome === 'Vaso sanitário') {
      correcoes.push({ id: uuid(), vistoria_id: vid, item_id: itemId, ambiente: it.amb, item: it.nome, texto_original: it.texto, texto_corrigido: it.texto.replace('pequeno risco', 'pequena trinca'), por: 'ia', em: agora(), origem: 'ia', situacao: 'aplicada', tipo: 'fato', alteracoes: [{ de: 'pequeno risco', para: 'pequena trinca', motivo: 'termo oficial', tipo: 'fato' }] });
    }
  },
  async classificarItem() { /* demo: nada a gravar */ },
  async decidirCorrecao(id, situacao) { const c = correcoes.find((x) => x.id === id); if (c) c.situacao = situacao; },
  async aceitarCorrecoesIa(vid) {
    const cs = correcoes.filter((c) => c.vistoria_id === vid && c.origem === 'ia' && c.situacao === 'aplicada');
    cs.forEach((c) => { c.situacao = 'aceita'; });
    return cs.length;
  },
  async decidirAchado(id, situacao, justificativa) { const a = achados.find((x) => x.id === id); if (a) { a.situacao = situacao; a.justificativa = justificativa ?? null; } },

  async contestacoes() {
    await espera();
    return contestacoes.map((c) => {
      const aps = apontamentos.filter((a) => a.contestacao_id === c.id);
      return { ...c, endereco: vistorias.find((v) => v.id === c.vistoria_id)?.endereco ?? '', total: aps.length, respondidos: aps.filter((a) => a.resposta_situacao).length };
    });
  },
  async editarApontamento(id, texto, motivo) {
    await espera();
    const a = apontamentos.find((x) => x.id === id);
    if (!a || a.texto === texto.trim()) return { mudou: false };
    (a.edicoes ??= []).push({ texto_antes: a.texto, texto_depois: texto.trim(), motivo, por: 'revisor@renovavistoria.com.br', em: new Date().toISOString() });
    a.texto = texto.trim();
    a.texto_editado_em = new Date().toISOString();
    return { mudou: true };
  },
  async contestacoesQuadro() {
    await espera();
    return contestacoes.map((c, n) => {
      const aps = apontamentos.filter((a) => a.contestacao_id === c.id);
      return {
        ...c, endereco: vistorias.find((v) => v.id === c.vistoria_id)?.endereco ?? '', total: aps.length,
        respondidos: aps.filter((a) => a.resposta_situacao).length, codigo_rv: `RV-2026-0004${n}`, imob_id: null, imobiliaria: 'Imobiliária Demonstração',
        prazo: new Date(Date.now() + (n + 2) * 86400000).toISOString(),
        itens: aps.map((a) => ({ id: a.id, ambiente: a.ambiente, item: a.item, texto: a.texto, respondido: !!a.resposta_situacao, editado: !!a.texto_editado_em })),
      };
    });
  },
  async contestacao(id) {
    await espera();
    const c = contestacoes.find((x) => x.id === id);
    if (!c) throw new Error('Contestação não encontrada.');
    const v = vistorias.find((x) => x.id === c.vistoria_id)!;
    const aps = apontamentos.filter((a) => a.contestacao_id === id).map((a) => ({ ...a, fotosUrl: a.fotos.map((f) => fotoFicticia(f + 'x')) }));
    return { ...c, endereco: v.endereco, total: aps.length, respondidos: aps.filter((a) => a.resposta_situacao).length, apontamentos: aps, laudo: laudoDe(v), imovel_id: v.imovel_id ?? null };
  },
  async responderApontamento(id, situacao, resposta, extra) {
    const a = apontamentos.find((x) => x.id === id)!;
    if (situacao === 'corrigido' && extra?.textoCorrigido?.trim()) {
      if (extra.item_id && extra.textoCorrigido.trim() !== (extra.texto_atual ?? '').trim()) await dadosDemo.corrigirTexto({ vistoria_id: extra.vistoria_id, item_id: extra.item_id, ambiente: extra.ambiente, item: extra.item, texto_original: extra.texto_atual ?? '', texto_corrigido: extra.textoCorrigido.trim() });
    }
    if (situacao === 'revistoria' && extra?.ambiente_id) await dadosDemo.pedirRefazer({ vistoria_id: extra.vistoria_id, ambiente_id: extra.ambiente_id, item_id: extra.item_id, motivo: `Contestação: ${a.texto}` });
    Object.assign(a, { resposta_situacao: situacao, resposta, respondido_por: 'revisor@exemplo.com', respondido_em: agora() });
    if (apontamentos.filter((x) => x.contestacao_id === a.contestacao_id).every((x) => x.resposta_situacao)) {
      contestacoes.find((c) => c.id === a.contestacao_id)!.situacao = 'respondida';
    }
  },

  async ajustes() { await espera(); return { ...ajustes }; },
  async salvarAjustes(a) { await espera(); Object.assign(ajustes, a); },
  async definirLiberacaoImobs(ids) { await espera(); ajustes.liberacao_imobs = imobs.filter((i) => ids.includes(i.id)).map((i) => ({ id: i.id, nome: i.nome })); },

  async acessosImob(imobId) { await espera(); return acessos.get(imobId) ?? []; },
  async criarAcessoImob(imobId, email, nome) {
    await espera();
    const l = acessos.get(imobId) ?? [];
    if (l.some((a) => a.email === email.toLowerCase())) throw new Error('Este e-mail já tem acesso.');
    l.push({ user_id: uuid(), email: email.toLowerCase(), nome, criado_em: agora(), ultimo_login: null });
    acessos.set(imobId, l);
    return 'criado';
  },
  async novaSenhaImob() { await espera(); },
  async removerAcessoImob(imobId, userId) { acessos.set(imobId, (acessos.get(imobId) ?? []).filter((a) => a.user_id !== userId)); },
};

/** Igual ao banco: quando a IA termina e não sobra bloqueio, libera sozinha ("Liberada pela IA"). */
function liberacaoAutomatica(id: string) {
  const r = revisoes.get(id);
  const v = vistorias.find((x) => x.id === id);
  if (!r || !v || r.situacao !== 'em_revisao' || !(ajustes.liberacao_automatica || ajustes.liberacao_imobs?.some((i) => i.id === v.imob_id))) return;
  const laudo = laudoDe(v);
  if (pendentesIa(laudo, execucoes.get(id) ?? []).length) return;
  const b = bloqueiosLocais({ resumo: { concluida: true }, laudo, achados: achados.filter((a) => a.vistoria_id === id), execucoes: execucoes.get(id) ?? [], correcoes: correcoes.filter((x) => x.vistoria_id === id), refazer: refazer.filter((x) => x.vistoria_id === id) });
  if (b.pode) Object.assign(r, { situacao: 'liberada', revisor_email: 'IA', liberada_em: agora() });
}

// ---------- Páginas externas ----------
const assinadosDemo = new Map<string, { aceite_em: string; nome: string }>();
const contestacoesDemo = new Map<string, NonNullable<DadosPublicos['contestacao']>>();
const identidadesDemo = new Map<string, { nome: string; cpf: string; email: string }>();
const mascararCpfDemo = (c: string) => `***.${c.slice(3, 6)}.${c.slice(6, 9)}-**`;
export const publicoDemo: Publico = {
  async carregar(token) {
    await espera(250);
    const l = links.find((x) => x.token === token) ?? (token.startsWith('demo-') ? links.find((x) => token.startsWith(`demo-${x.tipo}`)) : undefined);
    if (!l) throw new ErroPublico('Link não encontrado. Confira se copiou o endereço inteiro.', 404);
    if (l.cancelado_em || new Date(l.expira_em).getTime() < Date.now()) throw new ErroPublico('Este link expirou. Peça um novo link para a imobiliária ou para a Renova.', 410);
    l.acessos++;
    const v = vistorias.find((x) => x.id === l.vistoria_id)!;
    const laudo = laudoDe(v);
    const dados: DadosPublicos = {
      link: { tipo: l.tipo, papel: l.papel, expira_em: l.expira_em },
      imobiliaria: { nome: 'Imobiliária Exemplo' },
      vistoria: { id: v.id, tipo: v.tipo, endereco: v.endereco, data: v.data, vistoriador: v.vistoriador_nome, codigo_rv: v.codigo_rv },
      ambientes: laudo.ambientes.map((a) => ({
        id: a.id, numero: a.numero, nome: a.nome,
        itens: a.itens.map((i) => ({ id: i.id, numero: i.numero, nome: i.nome, texto: i.texto, fotos: i.fotos.map((f, k) => ({ url: fotoFicticia(f.caminho), legenda: `Foto ${k + 1}` })) })),
      })),
      contestacao: (() => {
        const c = contestacoesDemo.get(token);
        const id = identidadesDemo.get(token);
        if (c) return { ...c, apontamentos: [], consulta_por_cpf: true };
        return id ? { id: 'demo-contestacao', situacao: 'aberta', nome: id.nome, enviada_em: null, cpf_mascarado: mascararCpfDemo(id.cpf), identificada: true, apontamentos: [] } : null;
      })(),
      assinatura: assinadosDemo.get(token) ?? null,
      limites: { fotos_por_apontamento: 5, texto: 2000, nome: 120 },
    };
    return dados;
  },
  async prepararFotos(_token, quantidade) {
    await espera();
    const cid = 'demo-contestacao';
    return { contestacao_id: cid, uploads: Array.from({ length: quantidade }, () => ({ caminho: `${cid}/${uuid()}.jpg`, url_assinada_upload: 'demo' })) };
  },
  async enviarFoto() { await espera(300); },
  async identificar(token, nome, cpf, email) {
    await espera(250);
    const d = cpf.replace(/\D/g, '');
    identidadesDemo.set(token, { nome, cpf: d, email });
    return { cpf_mascarado: mascararCpfDemo(d), email_mascarado: `${email[0]}***${email.slice(email.indexOf('@'))}` };
  },
  async consultar(token, cpf) {
    await espera(250);
    const c = contestacoesDemo.get(token);
    if (!c || identidadesDemo.get(token)?.cpf !== cpf.replace(/\D/g, '')) throw new ErroPublico('Este CPF não é o de quem enviou a contestação.', 403);
    return c;
  },
  async contestar(token, nome, _cpf, aps) {
    await espera(400);
    const l = links.find((x) => x.token === token) ?? links.find((x) => token.startsWith(`demo-${x.tipo}`));
    const v = vistorias.find((x) => x.id === l?.vistoria_id);
    const itens = v ? laudoDe(v).ambientes.flatMap((a) => a.itens.map((i) => ({ ...i, amb: a.nome }))) : [];
    contestacoesDemo.set(token, {
      id: 'demo-contestacao', situacao: 'aberta', nome, enviada_em: agora(), cpf_mascarado: mascararCpfDemo(identidadesDemo.get(token)?.cpf ?? '00000000000'), identificada: true,
      apontamentos: aps.map((a, k) => {
        const it = itens.find((i) => i.id === a.item_id);
        return { id: `ap-${k}`, ambiente_id: a.ambiente_id, ambiente: it?.amb ?? '', item_id: a.item_id, item: it?.nome ?? '', texto: a.texto, fotos: a.fotos.map((c) => ({ caminho: c, url: fotoFicticia(c) })), resposta: null, resposta_situacao: null, respondido_em: null };
      }),
    });
  },
  async assinar(token, nome) {
    await espera(400);
    const r = { aceite_em: agora(), nome };
    assinadosDemo.set(token, r);
    return r;
  },
};
