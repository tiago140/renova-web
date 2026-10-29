// Mapa leve das cidades (Leaflet, o mesmo da Operação; carregado só quando a aba de cidade/região abre).
// Uma bolha por cidade: tamanho = total; anel = parte de cada tipo, nas cores do laudo; tocar filtra pela cidade.
// Identidade nunca só pela cor: o balão lista os tipos com a letra (E/C/S/R) e há a legenda.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GrupoV } from '../../dados/painelVistorias';
import { TIPOS_V } from '../../dados/painelVistorias';
import { rotuloTipo } from '../../util';
import { LETRA_TIPO, nomeLugar } from './rotulos';

// tokens únicos (estilo.css › --tipo-*): as mesmas cores do laudo
const COR: Record<string, string> = {
  ENTRADA: 'var(--tipo-entrada)', CONSTATACAO: 'var(--tipo-constatacao)', SAIDA: 'var(--tipo-saida)', REVISTORIA: 'var(--tipo-revistoria)', OUTRO: 'var(--tipo-outro)',
};
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function anel(tipos: Record<string, number>) {
  const total = Object.values(tipos).reduce((s, n) => s + n, 0) || 1;
  let a = 0;
  const partes: string[] = [];
  for (const t of [...TIPOS_V, 'OUTRO']) {
    const n = tipos[t] ?? 0;
    if (!n) continue;
    const b = a + (360 * n) / total;
    // 2° de vão branco entre as partes (o "vão de superfície" da skill dataviz)
    partes.push(`${COR[t]} ${a}deg ${Math.max(a, b - 2)}deg`, `#fff ${Math.max(a, b - 2)}deg ${b}deg`);
    a = b;
  }
  return `conic-gradient(${partes.join(',')})`;
}

export default function MapaCidades({ cidades, sel, aoEscolher }: { cidades: GrupoV[]; sel?: string; aoEscolher: (c: string | null) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const escolher = useRef(aoEscolher);
  escolher.current = aoEscolher;
  const [semRuas, setSemRuas] = useState(false);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    m.setView([-23.0, -47.45], 8);
    // O painel é servido com Referrer-Policy no-referrer (protege os links de laudo), mas o OpenStreetMap bloqueia
    // blocos sem Referer: cada bloco manda só a origem do portal.
    const ruas = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      referrerPolicy: 'strict-origin-when-cross-origin',
      maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    });
    let erros = 0;
    ruas.on('tileerror', () => { if (++erros >= 2) setSemRuas(true); });
    ruas.on('tileload', () => setSemRuas(false));
    ruas.addTo(m);
    camada.current = L.layerGroup().addTo(m);
    mapa.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); mapa.current = null; };
  }, []);

  const pontos = cidades.filter((c) => c.lat != null && c.lng != null && c.chave !== '-');
  const chave = pontos.map((c) => `${c.chave}:${c.total}`).join('|');
  useEffect(() => {
    const m = mapa.current, cam = camada.current;
    if (!m || !cam) return;
    cam.clearLayers();
    const max = Math.max(1, ...pontos.map((c) => c.total));
    for (const c of pontos) {
      const tam = Math.round(22 + 22 * Math.sqrt(c.total / max));
      const linhas = [...TIPOS_V, 'OUTRO'].filter((t) => c.tipos[t]).map((t) =>
        `<div class="vt-balao-linha"><span class="vt-tipo-letra" style="background:${COR[t]}">${LETRA_TIPO[t]}</span><b>${c.tipos[t]}</b><span>${t === 'OUTRO' ? 'Outros' : esc(rotuloTipo(t))}</span></div>`).join('');
      const icone = L.divIcon({
        className: '',
        html: `<div class="vt-bolha${sel === c.chave ? ' sel' : ''}" style="width:${tam}px;height:${tam}px;background:${anel(c.tipos)}"><b>${c.total}</b></div>`,
        iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2],
      });
      L.marker([c.lat!, c.lng!], { icon: icone, title: `${nomeLugar(c.nome)}: ${c.total}`, keyboard: true })
        .bindTooltip(`<div class="vt-balao-tit">${esc(nomeLugar(c.nome))} · ${c.total}</div>${linhas}`, { direction: 'top', offset: [0, -tam / 2] })
        .on('click', () => escolher.current(sel === c.chave ? null : c.chave))
        .addTo(cam);
    }
    if (pontos.length) m.fitBounds(L.latLngBounds(pontos.map((c) => [c.lat!, c.lng!] as [number, number])).pad(0.25), { maxZoom: 11 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, sel]);

  return (
    <div>
      <div className="vt-mapa" ref={el} role="region" aria-label="Mapa das cidades (tamanho = total; anel = tipos)">
        {semRuas && <div className="vt-mapa-aviso">Sem as ruas do mapa (sem internet); os pontos seguem certos.</div>}
      </div>
      <ul className="vt-legenda" style={{ marginTop: 8 }} aria-label="Legenda do mapa">
        {TIPOS_V.map((t) => <li key={t}><span className="vt-tipo-letra" style={{ background: COR[t] }}>{LETRA_TIPO[t]}</span>{rotuloTipo(t)}</li>)}
        <li className="suave">Tamanho = vistorias · toque para filtrar</li>
      </ul>
      {!pontos.length && <div className="suave pequeno">Nenhuma cidade com localização no período.</div>}
    </div>
  );
}
