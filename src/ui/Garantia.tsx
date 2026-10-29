// Garantia locatícia do contrato (portal_agenda.garantia / rv_locacoes.garantia): código no banco, rótulo na tela
// e no laudo ("GARANTIA: Seguro fiança"). Códigos: fianca | caucao | fiador | titulo | sem.
import type { Garantia } from '../dados/tipos';

export const ROTULO_GARANTIA: Record<Garantia, string> = {
  fianca: 'Seguro fiança',
  caucao: 'Caução',
  fiador: 'Fiador',
  titulo: 'Título de capitalização',
  sem: 'Sem garantia',
};

export const rotuloGarantia = (g?: string | null) => (g ? ROTULO_GARANTIA[g as Garantia] ?? g : null);

/** Chips de escolha única; clicar na escolhida desmarca (volta a "não informada"). */
export function EscolhaGarantia({ valor, aoMudar }: { valor: Garantia | null; aoMudar: (g: Garantia | null) => void }) {
  return (
    <div className="campo">
      <span>Garantia locatícia</span>
      <div className="opcoes" role="group" aria-label="Garantia locatícia">
        {(Object.keys(ROTULO_GARANTIA) as Garantia[]).map((g) => (
          <button key={g} type="button" className="opcao" aria-pressed={valor === g} onClick={() => aoMudar(valor === g ? null : g)}>
            {ROTULO_GARANTIA[g]}
          </button>
        ))}
      </div>
    </div>
  );
}
