// Apagar vistoria de teste (Tiago, 26/11/2026). Só tiago@renovavistoria.com.br vê e usa (o banco confere de novo,
// rv_apagar_vistoria_teste). Primeiro simula e mostra o que vai sumir e os alertas; para apagar, digita o código.
// Tudo vai antes para a área de backup do banco; PDF do laudo e assinaturas ficam guardados (evidência).
import { useState } from 'react';
import { useConta } from '../conta';
import { sb } from '../dados/supabase';
import { DEMO } from '../config';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { Modal, useAviso, useCarregar } from './comum';

export const EMAIL_DONO = 'tiago@renovavistoria.com.br';
export function useSouDono(): boolean {
  const conta = useConta();
  return conta.gestor && conta.perfil.email.trim().toLowerCase() === EMAIL_DONO;
}

interface Simulacao {
  codigo: string; endereco: string | null; tipo: string | null; situacao: string | null; total: number;
  contagens: Record<string, number>; alertas: string[]; mantidos: { laudos_pdf: number; assinaturas: number; links: number }; agenda: boolean;
}

const NOMES: Record<string, string> = {
  app_vistorias: 'Vistoria', app_fotos: 'Fotos', app_vistorias_partes: 'Partes (equipe)', rv_revisoes: 'Revisão',
  portal_agenda: 'Agendamento', portal_checkins: 'Check-ins', rv_agenda_atribuicoes: 'Atribuições', rv_agenda_eventos: 'Eventos da agenda',
  rv_posicoes: 'Posições (GPS)', rv_contestacoes: 'Contestações', rv_apontamentos: 'Itens contestados', rv_contestacao_identidade: 'Dados de quem contestou',
  rv_contestacao_laudos: 'Laudos de contestação', rv_ia_achados: 'Apontamentos da IA', rv_ia_execucoes: 'Rodadas da IA', rv_correcoes: 'Correções',
  rv_avisos_fila: 'Avisos', rv_laudos_pdf_reservas: 'PDFs reservados', rv_equipe_vistoria: 'Equipe', rv_nps: 'Avaliações (NPS)',
};

async function rodar(id: string, confirmar: string | null, simular: boolean): Promise<Simulacao> {
  if (DEMO) return { codigo: 'REVIST-2026-00000', endereco: 'Rua de Teste, 1', tipo: 'entrada', situacao: 'em_revisao', total: 42, contagens: { app_vistorias: 1, app_fotos: 40, rv_revisoes: 1 }, alertas: [], mantidos: { laudos_pdf: 0, assinaturas: 0, links: 0 }, agenda: true };
  const r = await sb().rpc('rv_apagar_vistoria_teste', { p_vistoria: id, p_confirmar: confirmar, p_simular: simular });
  if (r.error) throw new Error(r.error.message);
  return r.data as Simulacao;
}

export function ModalApagarVistoria({ vistoriaId, aoFechar, aoApagar }: { vistoriaId: string; aoFechar: () => void; aoApagar: () => void }) {
  const aviso = useAviso();
  const sim = useCarregar(() => rodar(vistoriaId, null, true), [vistoriaId]);
  const [cod, setCod] = useState('');
  const [apagando, setApagando] = useState(false);
  const s = sim.dados;
  const confere = !!s && cod.trim().toUpperCase() === s.codigo.toUpperCase();

  async function apagar() {
    if (!s || !confere || apagando) return;
    setApagando(true);
    try {
      const r = await rodar(vistoriaId, cod.trim(), false);
      aviso(`Vistoria ${r.codigo} apagada (${r.total} registros). A cópia de segurança ficou guardada.`);
      aoApagar();
    } catch (e) {
      aviso(mensagemErro(e), true);
      setApagando(false);
    }
  }

  const linhas = s ? Object.entries(s.contagens).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]) : [];
  return (
    <Modal titulo="Apagar vistoria de teste" largura={560} aoFechar={aoFechar} fixo={apagando}
      rodape={(
        <>
          <span className="cresce" />
          <button className="btn" onClick={aoFechar} disabled={apagando}>Cancelar</button>
          <button className="btn btn-perigo" disabled={!confere || apagando} onClick={apagar}><Icone nome="lixo" />{apagando ? 'Apagando…' : 'Apagar vistoria'}</button>
        </>
      )}>
      {sim.carregando && !s && <p className="suave">Conferindo o que seria apagado…</p>}
      {!!sim.erro && <div className="aviso aviso-erro">{mensagemErro(sim.erro)}</div>}
      {s && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><b>{s.codigo}</b><br /><span className="suave">{s.endereco ?? 'Sem endereço'}</span></div>
          {s.alertas.length > 0 && (
            <div className="aviso aviso-erro"><Icone nome="alerta" /><span><b>Isto não parece teste.</b> {s.alertas.join(' ')}</span></div>
          )}
          <div>
            <b>{s.total} registros vão ser apagados</b>{s.agenda ? ', incluindo o agendamento' : ''}:
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {linhas.map(([t, n]) => <li key={t}>{NOMES[t] ?? t}: {n}</li>)}
            </ul>
          </div>
          <div className="suave pequeno">
            Antes de apagar, tudo é copiado para a área de backup do banco (dá para restaurar).
            {(s.mantidos.laudos_pdf > 0 || s.mantidos.assinaturas > 0) && ` Ficam guardados como prova: ${s.mantidos.laudos_pdf} PDF(s) do laudo e ${s.mantidos.assinaturas} assinatura(s).`}
            {s.mantidos.links > 0 && ` ${s.mantidos.links} link(s) da vistoria serão cancelados.`}
          </div>
          <label className="campo">
            <span>Para confirmar, digite o código {s.codigo}</span>
            <input className="entrada" value={cod} onChange={(e) => setCod(e.target.value)} placeholder={s.codigo} autoComplete="off" />
          </label>
        </div>
      )}
    </Modal>
  );
}
