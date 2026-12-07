// Formatação e pequenos utilitários (pt-BR).

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "2026-10-26" → Date local (meio-dia, sem susto de fuso). */
export const dataLocal = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d, 12);
};
export const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hojeIso = () => isoDia(new Date());
export const somarDias = (iso: string, n: number) => {
  const d = dataLocal(iso);
  d.setDate(d.getDate() + n);
  return isoDia(d);
};
/** Segunda-feira da semana do dia. */
export const inicioSemana = (iso: string) => {
  const d = dataLocal(iso);
  const dow = (d.getDay() + 6) % 7;
  return somarDias(iso, -dow);
};

export const diaCurto = (iso: string) => {
  const d = dataLocal(iso);
  const t = DIAS_CURTOS[d.getDay()];
  return `${t[0].toUpperCase()}${t.slice(1)} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const diaLongo = (iso: string) => {
  const d = dataLocal(iso);
  const t = `${DIAS[d.getDay()]}, ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}`;
  return t[0].toUpperCase() + t.slice(1);
};
export const dataBr = (iso: string | null | undefined) => {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return dataLocal(iso).toLocaleDateString('pt-BR');
  const d = new Date(iso);
  return isNaN(+d) ? iso : d.toLocaleDateString('pt-BR');
};
export const dataHoraBr = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(+d) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
/** "2026-10-26T14:00" → "14:00". */
export const horaDe = (inicio: string | null | undefined) => {
  if (!inicio) return '';
  const m = inicio.match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
};

export const ROTULO_TIPO: Record<string, string> = {
  ENTRADA: 'Entrada', SAIDA: 'Saída', REVISTORIA: 'Revistoria', CONSTATACAO: 'Constatação',
  entrada: 'Entrada', saida: 'Saída', revistoria: 'Revistoria', constatacao: 'Constatação',
};
export const rotuloTipo = (t: string | null | undefined) => (t ? ROTULO_TIPO[t] ?? t : '—');
/** Classe de cor do selo do tipo (mesma ideia do app: saída vermelho, revistoria laranja, entrada verde). */
export const corTipo = (t: string | null | undefined) => `selo-tipo-${chaveTipo(t)}`;
/** Como a resposta à contestação aparece: Procede, Não procede ou Manutenção (os códigos do banco não mudaram). */
export const rotuloResposta = (s: string | null | undefined): string =>
  s === 'corrigido' ? 'Procede' : s === 'revistoria' ? 'Procede · revistoria' : s === 'mantido' ? 'Não procede' : s === 'manutencao' ? 'Manutenção' : '';

/** 'ENTRADA' | 'Saída' | 'saida'… → 'entrada' | 'saida' | 'revistoria' | 'constatacao' (cores em estilo.css › --tipo-*). */
export const chaveTipo = (t: string | null | undefined): 'entrada' | 'saida' | 'revistoria' | 'constatacao' => {
  const k = semAcento(t ?? '');
  if (k.startsWith('sai')) return 'saida';
  if (k.startsWith('rev')) return 'revistoria';
  if (k.startsWith('const')) return 'constatacao';
  return 'entrada';
};
/** Cor do tipo (CSS var), a mesma do laudo. */
export const corDoTipo = (t: string | null | undefined) => `var(--tipo-${chaveTipo(t)})`;

/** Horários fixos das vistorias acompanhadas (limite por horário e região). */
export const HORARIOS = ['09:00', '10:30', '12:00', '13:00', '14:30', '16:00'];
/** Sábado (Tiago, 02/12/2026): só manhã, das 9h às 11h. Acompanhada: 09:00 e 10:30 (2 vagas cada); sem acompanhamento: só Manhã. */
export const HORARIOS_SABADO = ['09:00', '10:30'];
export const ehSabado = (dia: string | null | undefined) => !!dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && new Date(`${dia}T12:00:00`).getDay() === 6;
export const horariosDoDia = (dia: string | null | undefined) => (ehSabado(dia) ? HORARIOS_SABADO : HORARIOS);
export const LIMITE_HORARIO = 5;
export const ROTULO_PERIODO: Record<string, string> = { manha: 'Manhã (9h às 11h30)', tarde: 'Tarde (13h às 16h)' };
export const ROTULO_PERIODO_CURTO: Record<string, string> = { manha: 'Manhã', tarde: 'Tarde' };
/** Valor de "hora" enviado ao banco para o período (portal_agenda.inicio fica igual). */
export const HORA_PERIODO: Record<string, string> = { manha: 'Manhã', tarde: 'Tarde' };
/** "Manhã"/"Tarde" (inicio de vistoria não acompanhada) → 'manha'/'tarde'; senão null. */
export function periodoDe(inicio: string | null | undefined): 'manha' | 'tarde' | null {
  const t = semAcento((inicio ?? '').trim());
  return t === 'manha' ? 'manha' : t === 'tarde' ? 'tarde' : null;
}
/** Saída é sempre acompanhada. */
export const sempreAcompanhada = (tipo: string | null | undefined) => (tipo ?? '').toUpperCase().startsWith('SAI');
/** Faixa (horário fixo ou período) de um agendamento, para agrupar na agenda. */
export function faixaDe(a: { inicio: string | null }) {
  const p = periodoDe(a.inicio);
  if (p) return p;
  const h = horaDe(a.inicio);
  return HORARIOS.includes(h) ? h : 'outro';
}
export const rotuloFaixa = (f: string) => ROTULO_PERIODO_CURTO[f] ?? (f === 'outro' ? 'Outros horários' : f);
/** Horário fixo ("10:30") ou período ("Manhã (9h às 11h30)") a partir de portal_agenda.inicio (ou do "hora" enviado). */
export const quandoTexto = (a: { inicio: string | null }) => {
  const p = periodoDe(a.inicio);
  return p ? ROTULO_PERIODO[p] : horaDe(a.inicio) || '—';
};

/** Situação da rescisão no painel (derivada de rv_listar_rescisoes). */
export function situacaoRescisao(r: { status: string | null; agenda_id: string | null; laudo_liberado_em: string | null }) {
  if (r.status === 'cancelada') return 'cancelada';
  if (r.laudo_liberado_em) return 'laudo_liberado';
  if (r.agenda_id) return 'agendada';
  return 'aberta';
}

/** Onde abre uma rescisão achada na busca: agendar a saída, o agendamento dela, o dia na agenda ou a lista. */
export function linkDaRescisao(r: { id: string; status: string | null; agenda_id: string | null; laudo_liberado_em: string | null; vistoria_em: string | null }, gestor: boolean) {
  if (situacaoRescisao(r) === 'aberta') return `/rescisoes/${encodeURIComponent(r.id)}/agendar`;
  if (r.agenda_id && gestor) return `/agenda/${encodeURIComponent(r.agenda_id)}`;
  if (r.agenda_id && r.vistoria_em) return `/agenda?d=${r.vistoria_em.slice(0, 10)}`;
  return '/rescisoes';
}

export const ROTULO_SITUACAO: Record<string, string> = {
  em_revisao: 'Em revisão', liberada: 'Liberada', em_contestacao: 'Em contestação', encerrada: 'Encerrada',
};
/** "Liberada pela IA" quando a liberação automática foi quem liberou (revisor_email = 'IA'). */
export const rotuloSituacao = (s: string, revisor?: string | null) =>
  s === 'liberada' && revisor === 'IA' ? 'Liberada pela IA' : ROTULO_SITUACAO[s] ?? s;
export const liberadaOuDepois = (s: string | null | undefined) => s === 'liberada' || s === 'em_contestacao' || s === 'encerrada';

export const ROTULO_PAPEL: Record<string, string> = {
  inquilino: 'Inquilino', locador: 'Locador', imobiliaria: 'Imobiliária', outro: 'Outro',
};
export const ROTULO_MOBILIA: Record<string, string> = { sem: 'Sem mobília', semi: 'Semimobiliado', mobiliado: 'Mobiliado' };
export const ROTULO_CHAVES: Record<string, string> = {
  imobiliaria: 'Na imobiliária', portaria: 'Na portaria', inquilino: 'Com o inquilino', cofre: 'No cofre', condominio: 'No condomínio', outro: 'Outro lugar',
};

export const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');
export const formatarCep = (s: string) => {
  const d = soDigitos(s).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};
export const formatarDocumento = (s: string | null | undefined) => {
  const d = soDigitos(s);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d.slice(0, 14).replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
};
export function cpfValido(s: string) {
  const d = soDigitos(s);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** Endereço em uma linha: "Rua das Acácias, 214 - Ap 32". */
export const enderecoLinha = (i: { logradouro?: string | null; numero?: string | null; complemento?: string | null }) =>
  `${i.logradouro ?? ''}${i.numero ? `, ${i.numero}` : ''}${i.complemento ? ` - ${i.complemento}` : ''}`.trim();

export const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Chave do cadastro único (igual a rv_chave_endereco no banco, usada só se a função não responder). */
export function chaveEndereco(cep: string | null, logradouro: string | null, numero: string | null, complemento: string | null, cidade: string | null) {
  const n = (s: string | null) => semAcento(s ?? '').replace(/[^a-z0-9]+/g, ' ').trim();
  const c = soDigitos(cep);
  return c.length === 8
    ? [c, n(numero), n(complemento)].join('|')
    : [n(logradouro), n(numero), n(complemento), n(cidade)].join('|');
}

/** Token aleatório url-safe (43 caracteres). */
export function gerarToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const uuid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

/** Prazo restante em texto ("3 dias", "5 horas"). */
export function prazoRestante(expira: string) {
  const ms = new Date(expira).getTime() - Date.now();
  if (ms <= 0) return 'expirado';
  const h = Math.floor(ms / 3600000);
  if (h >= 48) return `${Math.floor(h / 24)} dias`;
  if (h >= 1) return `${h} ${h === 1 ? 'hora' : 'horas'}`;
  return `${Math.max(1, Math.floor(ms / 60000))} min`;
}

/** Link externo: {origem}{base do painel}l/{token} (em produção, https://portal.renovavistoria.com.br/painel/l/…). */
export const urlDoLink = (token: string) => `${window.location.origin}${import.meta.env.BASE_URL}l/${token}`;

export function situacaoLink(l: { cancelado_em: string | null; expira_em: string }) {
  if (l.cancelado_em) return 'cancelado';
  return new Date(l.expira_em).getTime() <= Date.now() ? 'expirado' : 'ativo';
}

export const mensagemErro = (e: unknown) => {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return 'Algo deu errado. Tente de novo.';
};

/** Zoom interno do painel (telas a 90% no computador; ver estilo.css). Coordenadas do ponteiro e da janela vêm em
 *  pixels reais; o que é posicionado por estilo dentro da área com zoom precisa dividir por este fator. */
export function zoomApp(): number {
  const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom-app'));
  return z > 0 ? z : 1;
}
