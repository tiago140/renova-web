// Histórico de quem mudou as chaves ou as partes de um laudo (Tiago, 02/12/2026): lê a auditoria do banco e mostra,
// recolhido, dentro das telas de edição. Só aparece quando há alguma alteração registrada.
import { dados } from '../dados';
import type { ChavesLaudo, Parte } from '../dados/tipos';
import { useCarregar } from './comum';

const dataHora = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function resumoChaves(c: ChavesLaudo | null | undefined): string {
  if (!c || c.com == null) return 'como veio do app';
  if (!c.com) return `sem chaves${c.motivo ? ` (${c.motivo})` : ''}`;
  return [`${c.quantidade} ${c.quantidade === 1 ? 'chave' : 'chaves'}`, c.local, c.texto ? `"${c.texto}"` : ''].filter(Boolean).join(' · ');
}

const ROT: Record<string, string> = { locador: 'Locador', locatario: 'Locatário', fiador: 'Fiador', caucionante: 'Caucionante', procurador: 'Procurador', testemunha: 'Testemunha', administradora: 'Imobiliária', outro: 'Outro' };
function resumoPartes(p: Parte[] | null | undefined): string {
  if (!Array.isArray(p) || !p.length) return 'nenhuma parte';
  return p.map((x) => `${x.nome} (${x.papel === 'outro' && x.papel_livre ? x.papel_livre : ROT[x.papel] ?? x.papel})`).join('; ');
}

export function Historico({ vistoriaId, campo, versao }: { vistoriaId: string; campo: 'chaves' | 'partes'; versao?: unknown }) {
  const r = useCarregar(() => dados.historicoCampo(vistoriaId, campo).catch(() => []), [vistoriaId, campo, versao]);
  const lista = r.dados ?? [];
  if (!lista.length) return null;
  const resumo = (v: unknown) => (campo === 'chaves' ? resumoChaves(v as ChavesLaudo | null) : resumoPartes(v as Parte[] | null));
  return (
    <details className="pequeno" style={{ marginTop: 12 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Histórico de alterações ({lista.length})</summary>
      <ul style={{ margin: '8px 0 0', paddingLeft: 18, display: 'grid', gap: 6 }}>
        {lista.map((h, k) => (
          <li key={k}>
            <b>{dataHora(h.em)}</b> · {h.quem || 'sistema'}
            <div className="suave">De: {resumo(h.antes)}</div>
            <div>Para: {resumo(h.depois)}</div>
          </li>
        ))}
      </ul>
    </details>
  );
}
