// Contato para pegar as chaves (Tiago, 27/11/2026): nome e telefone, lado a lado, obrigatórios. Gravado em
// portal_agenda.chaves_contato como "Nome · (15) 99999-9999" (o app, a planilha e o painel já mostram esse texto).

const soDig = (s: string) => s.replace(/\D/g, '');

export function formatarTelefone(t: string): string {
  const d = soDig(t).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Separa o texto gravado em nome e telefone (aceita o formato antigo, "Nome e telefone" num campo só). */
export function separarContato(texto: string | null | undefined): { nome: string; tel: string } {
  const t = (texto ?? '').trim();
  if (!t) return { nome: '', tel: '' };
  const m = t.match(/(\(?\d{2}\)?[\s.-]*9?\d{4}[\s.-]?\d{4})\s*$/);
  if (!m) return { nome: t, tel: '' };
  const nome = t.slice(0, m.index).replace(/[\s·,;:-]+$/, '').trim();
  return { nome, tel: formatarTelefone(m[1]) };
}

export const juntarContato = (nome: string, tel: string) => [nome.trim(), formatarTelefone(tel)].filter(Boolean).join(' · ');

/** Mensagem de erro (ou '' se está certo): nome e telefone com DDD são obrigatórios. */
export function erroContato(nome: string, tel: string): string {
  if (nome.trim().length < 2) return 'Informe o nome do contato para pegar as chaves.';
  const d = soDig(tel);
  if (d.length < 10 || d.length > 11) return 'Informe o telefone do contato com DDD (10 ou 11 números).';
  return '';
}

export function CamposContato({ nome, tel, aoMudar }: { nome: string; tel: string; aoMudar: (nome: string, tel: string) => void }) {
  return (
    <div className="grade-2">
      <label className="campo"><span>Contato (nome) *</span>
        <input value={nome} onChange={(e) => aoMudar(e.target.value, tel)} placeholder="Ex.: Maria (zeladora)" autoComplete="off" />
      </label>
      <label className="campo"><span>Telefone *</span>
        <input inputMode="tel" value={tel} onChange={(e) => aoMudar(nome, formatarTelefone(e.target.value))} placeholder="(15) 99999-9999" autoComplete="off" />
      </label>
    </div>
  );
}
