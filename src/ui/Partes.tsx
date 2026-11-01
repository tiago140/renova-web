// Partes do contrato (locador, locatário, fiador, caucionante, procurador, testemunha, administradora, outro) — sem
// cadastro de pessoas: os dados ficam só no agendamento (portal_agenda.partes) e na vistoria (rv_revisoes.partes).
// Cada parte é pessoa física ou empresa (com sócios / representantes); só o nome é obrigatório.
import type { PapelParte, Parte, SocioParte } from '../dados/tipos';
import { cpfValido, formatarDocumento, soDigitos } from '../util';
import { Icone } from './Icone';
import './partes.css';

export const PAPEIS: [PapelParte, string][] = [
  ['locador', 'Locador'], ['locatario', 'Locatário'], ['fiador', 'Fiador'], ['caucionante', 'Caucionante'],
  ['procurador', 'Procurador'], ['testemunha', 'Testemunha'], ['administradora', 'Administradora'], ['outro', 'Outro'],
];
const ROTULO = Object.fromEntries(PAPEIS) as Record<PapelParte, string>;
const MAX_PARTES = 40;
const MAX_SOCIOS = 20;

export const parteVazia = (papel: PapelParte = 'locador'): Parte => ({ papel, tipo: 'pf', nome: '' });

export function rotuloPapel(p: Pick<Parte, 'papel' | 'papel_livre' | 'procurador_de'>): string {
  if (p.papel === 'outro') return p.papel_livre?.trim() || 'Outro';
  if (p.papel === 'procurador') return p.procurador_de ? `Procurador de ${p.procurador_de}` : 'Procurador';
  return ROTULO[p.papel] ?? 'Outro';
}

/** CPF mascarado (***.456.789-**); CNPJ por inteiro; o que já vem mascarado fica igual (mesma regra do PDF). */
export function mascararDocumento(doc: string | null | undefined): string {
  const s = (doc ?? '').trim();
  if (!s || s.includes('*')) return s;
  const d = soDigitos(s);
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return formatarDocumento(d);
  return d.length > 3 ? `***${d.slice(-3)}` : d ? '***' : '';
}

const temAlgo = (p: Parte) => !!(p.nome.trim() || soDigitos(p.documento) || p.email?.trim() || p.whats?.trim() || (p.socios ?? []).some((s) => s.nome.trim()));

function erroDocumento(doc: string | null | undefined, quem: string): string {
  const d = soDigitos(doc);
  if (!d) return '';
  if (d.length !== 11 && d.length !== 14) return `${quem}: CPF tem 11 números e CNPJ tem 14.`;
  if (d.length === 11 && !cpfValido(d)) return `${quem}: este CPF não é válido. Confira os números.`;
  return '';
}

/** Primeira coisa errada nas partes ('' = pode salvar). Linhas totalmente vazias são ignoradas. */
export function erroPartes(partes: Parte[]): string {
  for (const p of partes.filter(temAlgo)) {
    const quem = p.nome.trim() || rotuloPapel(p);
    if (!p.nome.trim()) return `Informe o nome ${p.tipo === 'pj' ? '(razão social) ' : ''}de cada parte (${rotuloPapel(p)}).`;
    const e = erroDocumento(p.documento, quem);
    if (e) return e;
    for (const s of p.tipo === 'pj' ? p.socios ?? [] : []) {
      if (!s.nome.trim() && (soDigitos(s.documento) || s.cargo?.trim())) return `${quem}: informe o nome de cada sócio / representante.`;
      const es = erroDocumento(s.documento, s.nome.trim() || quem);
      if (es) return es;
    }
  }
  return '';
}

/** O que vai para o banco: sem linhas vazias, textos aparados, documento só com dígitos (o banco normaliza de novo). */
export function partesParaSalvar(partes: Parte[]): Parte[] {
  return partes.filter((p) => p.nome.trim()).slice(0, MAX_PARTES).map((p) => {
    const x: Parte = { papel: p.papel, tipo: p.tipo, nome: p.nome.trim() };
    if (p.papel === 'outro' && p.papel_livre?.trim()) x.papel_livre = p.papel_livre.trim();
    if (soDigitos(p.documento)) x.documento = soDigitos(p.documento);
    if (p.cpf_completo && soDigitos(p.documento).length === 11) x.cpf_completo = true;
    if (p.email?.trim()) x.email = p.email.trim();
    if (soDigitos(p.whats)) x.whats = soDigitos(p.whats);
    if (p.papel === 'procurador' && p.procurador_de?.trim()) x.procurador_de = p.procurador_de.trim();
    if (p.tipo === 'pj') {
      const socios = (p.socios ?? []).filter((s) => s.nome.trim()).slice(0, MAX_SOCIOS)
        .map((s) => ({ nome: s.nome.trim(), ...(soDigitos(s.documento) ? { documento: soDigitos(s.documento) } : {}), ...(s.cargo?.trim() ? { cargo: s.cargo.trim() } : {}), ...(s.cpf_completo && soDigitos(s.documento).length === 11 ? { cpf_completo: true } : {}) }));
      if (socios.length) x.socios = socios;
    }
    return x;
  });
}

/** Comparação estável (para saber se mudou e se o PDF precisa ser gerado de novo). */
export const assinaturaPartes = (partes: Parte[]) => JSON.stringify(partesParaSalvar(partes));

/** Resumo em uma linha: "Locador: Maria Souza · Locatário: Padaria Bom Dia Ltda (+2)". */
export function resumoPartes(partes: Parte[] | null | undefined): string {
  const ps = (partes ?? []).filter((p) => p.nome?.trim());
  if (!ps.length) return '';
  const princ = ps.filter((p) => p.papel === 'locador' || p.papel === 'locatario').slice(0, 2);
  const base = (princ.length ? princ : ps.slice(0, 2)).map((p) => `${rotuloPapel(p)}: ${p.nome}`);
  const resto = ps.length - base.length;
  return base.join(' · ') + (resto > 0 ? ` (+${resto})` : '');
}

function CampoDocumento({ valor, aoMudar, rotulo, completo, aoCompleto }: { valor: string | null | undefined; aoMudar: (v: string) => void; rotulo: string; completo?: boolean; aoCompleto?: (v: boolean) => void }) {
  const mascarado = (valor ?? '').includes('*');
  const eCpf = soDigitos(valor).length === 11 && !mascarado;
  return (
    <label className="campo ped-doc">
      <span>{rotulo}</span>
      <input inputMode="numeric" value={mascarado ? valor ?? '' : formatarDocumento(valor)} placeholder="opcional"
        onChange={(e) => aoMudar(soDigitos(e.target.value).slice(0, 14))} />
      {aoCompleto && eCpf && (
        <span className="ped-cpf-ck">
          <input type="checkbox" checked={!!completo} onChange={(e) => aoCompleto(e.target.checked)} aria-label="Mostrar o CPF completo no laudo" />
          <span>Mostrar completo no laudo</span>
        </span>
      )}
    </label>
  );
}

function EditorSocio({ s, aoMudar, aoRemover, n }: { s: SocioParte; aoMudar: (s: SocioParte) => void; aoRemover: () => void; n: number }) {
  return (
    <div className="ped-socio">
      <label className="campo ped-nome"><span>Sócio / representante {n}</span><input value={s.nome} onChange={(e) => aoMudar({ ...s, nome: e.target.value })} placeholder="Nome completo" /></label>
      <CampoDocumento rotulo="CPF" valor={s.documento} aoMudar={(documento) => aoMudar({ ...s, documento })} completo={s.cpf_completo} aoCompleto={(cpf_completo) => aoMudar({ ...s, cpf_completo })} />
      <label className="campo ped-cargo"><span>Cargo</span><input value={s.cargo ?? ''} onChange={(e) => aoMudar({ ...s, cargo: e.target.value })} placeholder="Sócio" /></label>
      <button type="button" className="btn btn-fantasma btn-p ped-x" onClick={aoRemover} aria-label={`Tirar ${s.nome || 'sócio'}`} title="Tirar"><Icone nome="fechar" tam={16} /></button>
    </div>
  );
}

function EditorParte({ p, outras, aoMudar, aoRemover, contato }: { p: Parte; outras: string[]; aoMudar: (p: Parte) => void; aoRemover: () => void; contato: boolean }) {
  const pj = p.tipo === 'pj';
  const socios = p.socios ?? [];
  const mudarSocio = (i: number, s: SocioParte | null) => aoMudar({ ...p, socios: s ? socios.map((x, k) => (k === i ? s : x)) : socios.filter((_, k) => k !== i) });
  return (
    <div className="ped-parte">
      <div className="ped-linha">
        <label className="campo ped-papel">
          <span>Papel</span>
          <select value={p.papel} onChange={(e) => aoMudar({ ...p, papel: e.target.value as PapelParte })}>
            {PAPEIS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </label>
        {p.papel === 'outro' && (
          <label className="campo ped-livre"><span>Qual?</span><input value={p.papel_livre ?? ''} onChange={(e) => aoMudar({ ...p, papel_livre: e.target.value })} placeholder="Ex.: Corretor" /></label>
        )}
        <div className="campo ped-tipo">
          <span>Pessoa</span>
          <div className="ped-seg" role="group" aria-label="Pessoa física ou empresa">
            <button type="button" aria-pressed={!pj} onClick={() => aoMudar({ ...p, tipo: 'pf' })}>Física</button>
            <button type="button" aria-pressed={pj} onClick={() => aoMudar({ ...p, tipo: 'pj', socios: socios.length ? socios : [{ nome: '', cargo: 'Sócio' }] })}>Empresa</button>
          </div>
        </div>
        <label className="campo ped-nome"><span>{pj ? 'Razão social' : 'Nome completo'}</span><input value={p.nome} onChange={(e) => aoMudar({ ...p, nome: e.target.value })} /></label>
        <CampoDocumento rotulo={pj ? 'CNPJ' : 'CPF'} valor={p.documento} aoMudar={(documento) => aoMudar({ ...p, documento })} completo={p.cpf_completo} aoCompleto={pj ? undefined : (cpf_completo) => aoMudar({ ...p, cpf_completo })} />
        <button type="button" className="btn btn-fantasma btn-p ped-x" onClick={aoRemover} aria-label={`Tirar ${p.nome || rotuloPapel(p)}`} title="Tirar esta parte"><Icone nome="lixo" tam={16} /></button>
      </div>
      {(p.papel === 'procurador' || (contato && !pj)) && (
        <div className="ped-linha ped-linha-2">
          {p.papel === 'procurador' && (
            <label className="campo ped-de">
              <span>Procurador de</span>
              <select value={p.procurador_de ?? ''} onChange={(e) => aoMudar({ ...p, procurador_de: e.target.value || null })}>
                <option value="">Escolha a parte representada</option>
                {[...new Set([...outras, ...(p.procurador_de ? [p.procurador_de] : [])])].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}
          {contato && !pj && (
            <>
              <label className="campo ped-email"><span>E-mail</span><input type="email" value={p.email ?? ''} onChange={(e) => aoMudar({ ...p, email: e.target.value })} placeholder="opcional" /></label>
              <label className="campo ped-whats"><span>WhatsApp</span><input inputMode="tel" value={p.whats ?? ''} onChange={(e) => aoMudar({ ...p, whats: e.target.value })} placeholder="opcional" /></label>
            </>
          )}
        </div>
      )}
      {pj && (
        <div className="ped-socios">
          {socios.map((s, i) => <EditorSocio key={i} n={i + 1} s={s} aoMudar={(x) => mudarSocio(i, x)} aoRemover={() => mudarSocio(i, null)} />)}
          {socios.length < MAX_SOCIOS && (
            <button type="button" className="btn btn-fantasma btn-p ped-mais" onClick={() => aoMudar({ ...p, socios: [...socios, { nome: '', cargo: 'Sócio' }] })}><Icone nome="mais_" tam={14} />Sócio / representante</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Editor livre das partes: "+ Adicionar parte", papel (com "Outro" livre), física/empresa, sócios, procurador de quem.
 *  `contato` mostra e-mail e WhatsApp da pessoa física (no agendamento; na impressão não precisa). */
export function EditorPartes({ valor, aoMudar, contato = true }: { valor: Parte[]; aoMudar: (p: Parte[]) => void; contato?: boolean }) {
  const nomes = (i: number) => valor.filter((x, k) => k !== i && x.papel !== 'procurador' && x.nome.trim()).map((x) => x.nome.trim());
  function proximoPapel(): PapelParte {
    if (!valor.some((p) => p.papel === 'locador')) return 'locador';
    if (!valor.some((p) => p.papel === 'locatario')) return 'locatario';
    return 'fiador';
  }
  return (
    <div className="ped">
      {valor.length === 0 && <p className="suave pequeno ped-vazio">Nenhuma parte informada. No laudo impresso, a folha de assinaturas sai com linhas em branco para o locador e o locatário.</p>}
      {valor.map((p, i) => (
        <EditorParte key={i} p={p} outras={nomes(i)} contato={contato}
          aoMudar={(x) => aoMudar(valor.map((y, k) => (k === i ? x : y)))}
          aoRemover={() => aoMudar(valor.filter((_, k) => k !== i))} />
      ))}
      {valor.length < MAX_PARTES && (
        <button type="button" className="btn btn-p ped-adicionar" onClick={() => aoMudar([...valor, parteVazia(proximoPapel())])}><Icone nome="mais_" tam={14} />Adicionar parte</button>
      )}
    </div>
  );
}
