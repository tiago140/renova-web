// Correção (Tiago, 21/11/2026): tela própria no menu, logo abaixo de Vistorias. O conteúdo é telas/vistorias/Correcao.tsx.
import { Topo } from '../ui/Layout';
import { ProvedorBalao } from './vistorias/kit';
import Correcao from './vistorias/Correcao';
import './vistorias/vistorias.css';

export default function CorrecaoTela() {
  return (
    <ProvedorBalao>
      <div className="vt">
        <Topo titulo="Correção" sub="Do que chegou do app ao laudo liberado: prazo, quem está corrigindo e o que foi feito em cada vistoria" />
        <Correcao />
      </div>
    </ProvedorBalao>
  );
}
