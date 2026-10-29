// Cabeçalho Renova da vistoria web — o mesmo do PDF (tools/laudo_pdf.py, _capa_ref): logo, divisor, VISTORIAS /
// SEGURANÇA / TECNOLOGIA com o ícone em cima e, à direita, a identificação da vistoria (tipo na cor do tipo e o
// código); linha azul embaixo. Tudo em vetor (nítido em qualquer tela e na impressão).

const CINZA_LOGO = '#5E5F61';
const ICONE = { fill: 'none', stroke: '#1A6EFA', strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

function LogoRenova() {
  const traco = { fill: 'none', stroke: CINZA_LOGO, strokeWidth: 4.6 } as const;
  return (
    <svg className="lw-cr-logo" viewBox="97 76 380 348" role="img" aria-label="Renova">
      <path d="M186,344 C182,300 187,245 183,197 L248,167.5" {...traco} />
      <path d="M248,209 L248,124 L329,81 L325,344" {...traco} />
      <path d="M327.5,194 L381,221 L381,344" {...traco} />
      <path d="M248,167 L248,210" stroke={CINZA_LOGO} strokeWidth={7.5} />
      <path
        d="M232,209 L262,209 C257,232 252,256 252.5,276 C253,300 255,322 256.5,344 L236,344 C237.5,322 240,300 240.5,276 C241,256 237,232 232,209 Z"
        fill="#044DCD" stroke={CINZA_LOGO} strokeWidth={4} strokeLinejoin="round"
      />
      <text x="100" y="420" fontFamily="Poppins, system-ui, sans-serif" fontWeight={500} fontSize={78} fill="#292F36"
        textLength={372} lengthAdjust="spacing">RENOVA</text>
    </svg>
  );
}

function engrenagem(cx: number, cy: number, rExt: number, rInt: number) {
  const pts: string[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (2 * Math.PI * i) / 32 - Math.PI / 2;
    const r = i % 4 === 1 || i % 4 === 2 ? rExt : rInt;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join(' L')} Z`;
}

function Icone({ qual }: { qual: 'vistorias' | 'seguranca' | 'tecnologia' }) {
  if (qual === 'vistorias') {
    return (
      <svg viewBox="-34 -34 68 68" aria-hidden="true">
        <path d="M0,-30.5 C-9.5,-24 -18.5,-21 -25,-21 L-25,-0.5 C-25,15.5 -14.5,26 0,31 C14.5,26 25,15.5 25,-0.5 L25,-21 C18.5,-21 9.5,-24 0,-30.5 Z" {...ICONE} />
        <path d="M-11.5,0 L-3,8.5 L12.5,-8" {...ICONE} />
      </svg>
    );
  }
  if (qual === 'seguranca') {
    return (
      <svg viewBox="-34 -34 68 68" aria-hidden="true">
        <path d={engrenagem(0, 0, 31.5, 24.5)} {...ICONE} />
        <circle r={10} {...ICONE} />
      </svg>
    );
  }
  const rn = 7.5;
  const nos = [[-22.5, -22.5], [22.5, -22.5], [-22.5, 22.5], [22.5, 22.5]];
  return (
    <svg viewBox="-34 -34 68 68" aria-hidden="true">
      {nos.map(([x, y]) => {
        const a = Math.atan2(y, x);
        return (
          <g key={`${x},${y}`}>
            <path d={`M${(Math.cos(a) * rn).toFixed(1)},${(Math.sin(a) * rn).toFixed(1)} L${(x - Math.cos(a) * rn).toFixed(1)},${(y - Math.sin(a) * rn).toFixed(1)}`} {...ICONE} />
            <circle cx={x} cy={y} r={rn} {...ICONE} />
          </g>
        );
      })}
      <circle r={rn + 1} {...ICONE} />
    </svg>
  );
}

const MENU = [['vistorias', 'Vistorias'], ['seguranca', 'Segurança'], ['tecnologia', 'Tecnologia']] as const;

export default function CabecalhoRenova({ titulo, codigo }: { titulo: string; codigo: string }) {
  return (
    <header className="lw-cab-ref">
      <div className="lw-cr-topo">
        <LogoRenova />
        <ul className="lw-cr-menu" aria-label="Renova Vistorias">
          {MENU.map(([q, nome]) => <li key={q}><Icone qual={q} /><span>{nome}</span></li>)}
        </ul>
        <div className="lw-cr-ref">
          <h1 className="lw-cr-tit">{titulo}</h1>
          <span className="lw-cr-cod">{codigo}</span>
        </div>
      </div>
    </header>
  );
}
