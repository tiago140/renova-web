import { useLocation, useNavigate } from 'react-router-dom';

/** "Minhas vistorias": uma entrada só no menu da imobiliária, com duas abas no mesmo lugar (pedido do Tiago,
 *  01/11/2026): a lista (com os laudos) e a agenda. Só para a imobiliária; o gestor tem as telas separadas. */
export function AbasMinhasVistorias() {
  const navegar = useNavigate();
  const agenda = useLocation().pathname.startsWith('/agenda');
  return (
    <div className="abas" role="tablist" aria-label="Minhas vistorias">
      <button role="tab" aria-selected={!agenda} onClick={() => navegar('/vistorias')}>Vistorias e laudos</button>
      <button role="tab" aria-selected={agenda} onClick={() => navegar('/agenda')}>Agenda</button>
    </div>
  );
}
