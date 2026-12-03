// Ajustes → Modo sombra (Tiago, 03/12/2026): a IA avalia cada vistoria como se fosse liberar, mas não libera.
// Banco: rv_ia_sombra + rv_ia_sombra_resumo(p_dias). Serve para decidir, com números, quando ligar a liberação automática.
import { useState } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { Carregando, Erro, useCarregar } from '../ui/comum';

interface Resumo {
  dias: number; avaliadas: number; ia_liberaria: number; liberadas_equipe: number; concorda: number;
  mediana_equipe_h: number | null; mediana_ia_h: number | null;
  motivos: { codigo: string; exemplo: string; n: number }[];
}
const EXEMPLO: Resumo = {
  dias: 14, avaliadas: 48, ia_liberaria: 20, liberadas_equipe: 41, concorda: 18, mediana_equipe_h: 21, mediana_ia_h: 0.4,
  motivos: [
    { codigo: 'alto_contradicao', exemplo: '2 apontamento(s) alto(s): contradicao', n: 11 },
    { codigo: 'alto_quantidade', exemplo: '1 apontamento(s) alto(s): quantidade', n: 8 },
    { codigo: 'classificacao', exemplo: 'Alterações da saída sem a classificação conferida', n: 6 },
  ],
};

async function ler(dias: number): Promise<Resumo> {
  if (DEMO) return { ...EXEMPLO, dias };
  const r = await sb().rpc('rv_ia_sombra_resumo', { p_dias: dias });
  if (r.error) throw new Error(`Não foi possível ler o modo sombra. ${r.error.message}`);
  return r.data as Resumo;
}

const horas = (h: number | null) => (h == null ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${String(h).replace('.', ',')} h`);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export default function AjustesSombraNova() {
  const [dias, setDias] = useState(14);
  const l = useCarregar(() => ler(dias), [dias]);
  if (l.erro && !l.dados) return <Erro erro={l.erro} tentar={l.recarregar} />;
  const r = l.dados;
  return (
    <section className="card pilha" style={{ maxWidth: 980 }}>
      <div className="linha" style={{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0 }}>Modo sombra da liberação</h2>
          <div className="suave pequeno">
            A IA confere cada vistoria como se fosse liberar, mas quem libera continua sendo a equipe. Aqui aparece quantas ela
            teria liberado, em quanto tempo e o que segurou as demais. Só seguram os apontamentos altos que pesam na contestação
            (contradição, quantidade, estado, reparo ausente, item faltando, sem foto, chaves).
          </div>
        </div>
        <select className="entrada" style={{ width: 'auto' }} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          {[7, 14, 30].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
        </select>
      </div>
      {!r ? <Carregando texto="Lendo o modo sombra…" /> : (
        <>
          <div className="linha" style={{ gap: 12, flexWrap: 'wrap' }}>
            {[
              ['Avaliadas pela IA', String(r.avaliadas)],
              ['A IA liberaria', `${r.ia_liberaria} (${pct(r.ia_liberaria, r.avaliadas)})`],
              ['Tempo da equipe (mediana)', horas(r.mediana_equipe_h)],
              ['Tempo da IA (mediana)', horas(r.mediana_ia_h)],
            ].map(([t, v]) => (
              <div key={t} className="card" style={{ flex: '1 1 160px', minWidth: 0, padding: 12 }}>
                <div className="mini suave">{t}</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{v}</div>
              </div>
            ))}
          </div>
          <div className="suave pequeno">
            Das {r.liberadas_equipe} liberadas pela equipe neste período, a IA também teria liberado {r.concorda}. O tempo conta a
            partir do fim da vistoria no app.
          </div>
          {r.motivos.length > 0 && (
            <div>
              <b className="pequeno">O que mais segurou</b>
              {r.motivos.map((m) => (
                <div key={m.codigo} className="linha pequeno" style={{ justifyContent: 'space-between', gap: 12, padding: '6px 0', borderTop: '1px solid var(--soft)' }}>
                  <span style={{ minWidth: 0 }}>{m.exemplo.replace(/_/g, ' ')}</span>
                  <b>{m.n}</b>
                </div>
              ))}
            </div>
          )}
          {r.avaliadas === 0 && <div className="aviso">Ainda sem avaliações neste período. Começou em 03/12/2026; os números aparecem conforme a IA confere as próximas vistorias.</div>}
        </>
      )}
    </section>
  );
}
