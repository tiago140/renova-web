// Laudo da VISTORIA FRUSTRADA (Tiago, 24/11/2026): o vistoriador foi e não conseguiu fazer. Junta o registro do app
// (motivo, observação, foto, horário e GPS) com o agendamento (endereço, código, imobiliária, vistoriador).
// Banco: rv_frustrada_laudo(p_agenda) — gestor, o vistoriador que registrou ou a imobiliária da vistoria.
import { DEMO } from '../config';
import { sb } from './supabase';

export interface FrustradaLaudo {
  id: string;
  agenda_id: string;
  motivo: string;
  motivo_rotulo: string;
  obs: string | null;
  foto_path: string | null;
  lat: number | null;
  lng: number | null;
  dist_m: number | null;
  registrada_em: string;
  situacao: string;
  cobrar: boolean;
  fechamento_mes: string | null;
  dia: string | null;
  inicio: string | null;
  tipo: string | null;
  imovel: string | null;
  bairro: string | null;
  cidade: string | null;
  codigo_rv: string | null;
  imovel_lat: number | null;
  imovel_lng: number | null;
  imobiliaria: string | null;
  imob_id: string | null;
  vistoriador: string | null;
}

export async function carregarFrustradaLaudo(agendaId: string): Promise<FrustradaLaudo | null> {
  if (DEMO) {
    const { linhasDemo } = await import('./painelVistoriasDemo');
    const l = linhasDemo().find((x) => x.agenda_id === agendaId) ?? linhasDemo().find((x) => x.etapa === 'frustrada');
    if (!l) return null;
    const lat = l.lat ?? -22.7253, lng = l.lng ?? -47.6492;
    return {
      id: 'fr-demo', agenda_id: l.agenda_id ?? agendaId, motivo: 'morador_ausente',
      motivo_rotulo: 'Inquilino/morador não apareceu ou atrasou', obs: 'Esperei 25 minutos no portão e liguei duas vezes para o contato do agendamento.',
      foto_path: null, lat: lat + 0.00028, lng: lng - 0.00019, dist_m: 36,
      registrada_em: l.desde ?? new Date().toISOString(), situacao: 'registrada', cobrar: true, fechamento_mes: new Date().toISOString().slice(0, 7),
      dia: (l.data ?? '').slice(0, 10), inicio: l.data ? new Date(l.data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null,
      tipo: l.tipo, imovel: l.endereco, bairro: 'Centro', cidade: l.cidade, codigo_rv: l.codigo_rv,
      imovel_lat: lat, imovel_lng: lng, imobiliaria: l.imobiliaria, imob_id: l.imob_id, vistoriador: l.vistoriador,
    };
  }
  const r = await sb().rpc('rv_frustrada_laudo', { p_agenda: agendaId });
  if (r.error) throw new Error(r.error.code === '42501' ? 'Sem permissão para ver esta vistoria frustrada.' : `Não foi possível abrir a vistoria frustrada. ${r.error.message}`);
  return (r.data as FrustradaLaudo | null) ?? null;
}
