// Mapa da Inteligência de dados (Leaflet, o mesmo da Operação): uma bolha por vistoria com problema. Cor = problema
// principal da vistoria; borda escura = tem item danificado; bolhas translúcidas — onde acumulam, a mancha escurece
// (efeito de calor). O balão diz o código, o endereço e quantos problemas; a legenda nomeia cada cor.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Ponto } from '../../dados/intel';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export default function MapaIntel({ pontos, nomeCat }: { pontos: Ponto[]; nomeCat: Record<string, { nome: string; cor: string }> }) {
  const el = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const [semRuas, setSemRuas] = useState(false);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    m.setView([-23.0, -47.45], 8);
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

  const chave = pontos.map((p) => `${p.vistoria_id}:${p.categoria}`).join('|');
  useEffect(() => {
    const m = mapa.current, cam = camada.current;
    if (!m || !cam) return;
    cam.clearLayers();
    for (const p of pontos) {
      const c = nomeCat[p.categoria];
      L.circleMarker([p.lat, p.lng], {
        radius: 7 + Math.min(8, p.n), color: p.danificado ? '#182F50' : '#fff', weight: p.danificado ? 2.5 : 2,
        fillColor: c?.cor ?? '#8a8e96', fillOpacity: 0.55,
      })
        .bindTooltip(`<b>${esc(p.codigo ?? 'Vistoria')}</b><br>${esc(p.endereco ?? '')}<br>${esc(c?.nome ?? p.categoria)} · ${p.n} ${p.n === 1 ? 'problema' : 'problemas'}${p.danificado ? ' · tem danificado' : ''}`, { direction: 'top' })
        .addTo(cam);
    }
    if (pontos.length) m.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng] as [number, number])).pad(0.2), { maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const usadas = [...new Set(pontos.map((p) => p.categoria))];
  return (
    <div>
      <div className="intel-mapa" ref={el} role="region" aria-label="Mapa das vistorias com problema">
        {semRuas && <div className="vt-mapa-aviso">Sem as ruas do mapa (sem internet); os pontos seguem certos.</div>}
      </div>
      <div className="intel-legenda pequeno" style={{ marginTop: 8 }}>
        {usadas.map((u) => <span key={u}><i style={{ background: nomeCat[u]?.cor }} />{nomeCat[u]?.nome ?? u}</span>)}
        <span className="suave">borda escura = tem item danificado</span>
      </div>
      {!pontos.length && <div className="suave pequeno">Nenhuma vistoria com localização no período (o endereço ainda não foi localizado no mapa).</div>}
    </div>
  );
}
