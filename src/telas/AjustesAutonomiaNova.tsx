// Ajustes → Autonomia da NOVA (Tiago, 21/11/2026): o que ela já faz sozinha quando tem certeza.
// Banco: rv_ajustes.nova_autonomia (backend/supabase/sql/nova_autonomia.sql). Só o master muda.
import { useEffect, useState } from 'react';
import { DEMO } from '../config';
import { sb } from '../dados/supabase';
import { Carregando, Erro, useAviso, useCarregar } from '../ui/comum';
import { mensagemErro } from '../util';

interface Autonomia { escrita: boolean; fato: boolean; fotos: boolean; escopo: 'entrada' | 'todas'; conf_min: number; pode_mudar?: boolean }
const PADRAO: Autonomia = { escrita: true, fato: true, fotos: true, escopo: 'entrada', conf_min: 0.9 };
let demo: Autonomia = { ...PADRAO, pode_mudar: true };

async function ler(): Promise<Autonomia> {
  if (DEMO) return demo;
  const r = await sb().rpc('rv_nova_autonomia_ler');
  if (r.error) throw new Error(`Não foi possível ler a autonomia da NOVA. ${r.error.message}`);
  return { ...PADRAO, ...(r.data as Partial<Autonomia>) };
}
async function salvar(a: Autonomia): Promise<void> {
  if (DEMO) { demo = { ...a, pode_mudar: true }; return; }
  const { pode_mudar: _p, ...v } = a;
  const r = await sb().rpc('rv_nova_autonomia_salvar', { p: v });
  if (r.error) throw new Error(/[ãçéíó]/i.test(r.error.message) ? r.error.message : `Não foi possível salvar. ${r.error.message}`);
}

export default function AjustesAutonomiaNova() {
  const aviso = useAviso();
  const l = useCarregar(ler, []);
  const [a, setA] = useState<Autonomia | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (l.dados) setA(l.dados); }, [l.dados]);
  if (l.erro && !l.dados) return <Erro erro={l.erro} tentar={l.recarregar} />;
  if (!a) return <Carregando texto="Lendo a autonomia da NOVA…" />;
  const pode = !!a.pode_mudar;
  const mudou = !!l.dados && JSON.stringify({ ...a, pode_mudar: 0 }) !== JSON.stringify({ ...l.dados, pode_mudar: 0 });

  async function gravar() {
    if (!a) return;
    setSalvando(true);
    try {
      await salvar(a);
      aviso('Autonomia da NOVA salva. Vale para as próximas correções.');
      l.recarregar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  const chave = (k: 'escrita' | 'fato' | 'fotos', titulo: string, texto: string, dado: string) => (
    <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 0', borderTop: '1px solid var(--soft)', cursor: pode ? 'pointer' : 'default' }}>
      <input type="checkbox" style={{ marginTop: 4, flex: 'none' }} checked={a[k]} disabled={!pode} onChange={(e) => setA({ ...a, [k]: e.target.checked })} />
      <span style={{ flex: '1 1 auto', minWidth: 0 }}>
        <b>{titulo}</b>
        <span className="suave pequeno" style={{ display: 'block' }}>{texto}</span>
        <span className="mini" style={{ color: 'var(--ok-c)' }}>{dado}</span>
      </span>
    </label>
  );
  return (
    <section className="card pilha" style={{ maxWidth: 980 }}>
      <div>
        <h2 style={{ margin: 0 }}>Autonomia da NOVA</h2>
        <div className="suave pequeno">
          Quando a NOVA tem certeza, ela corrige e já deixa aceito, sem esperar ninguém. Tudo fica no histórico da vistoria
          (“Aceita pela NOVA”) e dá para desfazer como qualquer correção. Liberar o laudo continua com a equipe.
          {!pode && ' Só o master muda estes ajustes.'}
        </div>
      </div>
      <div>
        {chave('escrita', 'Aceitar sozinha as correções de escrita', 'Ortografia, padrão Renova, ordem do texto, termos. Deixam de aparecer como “a decidir”.',
          'Nos últimos 30 dias a equipe aceitou 1.100 e desfez 1 (99,9%).')}
        {chave('fato', 'Aceitar sozinha os defeitos que ela escreveu a partir das fotos', 'Ex.: “mancha de umidade no canto do teto”, quando ela vê na foto e escreve no texto.',
          'Nos últimos 30 dias a equipe aceitou 102 e desfez 6 (94%).')}
        {chave('fotos', 'Escrever no laudo o que as fotos mostram com certeza', 'O que hoje vira só “apontamento” (a foto mostra e o texto não cita) passa a ser escrito no texto quando a confiança da foto for alta. Observação incerta, de outro objeto ou que contradiz o vistoriador continua como apontamento.',
          'Hoje há milhares de apontamentos em aberto; os de alta confiança deixam de depender de alguém.')}
        <div className="linha" style={{ gap: 16, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--soft)' }}>
          <label className="linha" style={{ gap: 8 }}>
            <span className="pequeno"><b>Defeitos e fotos valem em</b></span>
            <select className="entrada" style={{ width: 'auto' }} value={a.escopo} disabled={!pode} onChange={(e) => setA({ ...a, escopo: e.target.value === 'todas' ? 'todas' : 'entrada' })}>
              <option value="entrada">Só entrada e constatação</option>
              <option value="todas">Todas (também saída e revistoria)</option>
            </select>
          </label>
          <label className="linha" style={{ gap: 8 }}>
            <span className="pequeno"><b>Certeza mínima da foto</b></span>
            <select className="entrada" style={{ width: 'auto' }} value={String(a.conf_min)} disabled={!pode} onChange={(e) => setA({ ...a, conf_min: Number(e.target.value) })}>
              {[0.8, 0.85, 0.9, 0.95].map((v) => <option key={v} value={String(v)}>{Math.round(v * 100)}%</option>)}
            </select>
          </label>
        </div>
        {a.escopo === 'todas' && (
          <div className="aviso" style={{ margin: '4px 0 0' }}>
            Na saída, defeito escrito no laudo pesa na cobrança do inquilino. Confira algumas vistorias antes de deixar ligado de vez.
          </div>
        )}
      </div>
      {pode && (
        <div className="linha" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-primario" disabled={!mudou || salvando} onClick={gravar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      )}
    </section>
  );
}
