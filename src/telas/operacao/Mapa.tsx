// Mapa do dia (Leaflet + OpenStreetMap). Sem internet para as ruas, os pontos e as linhas continuam
// aparecendo sobre um fundo liso (e a tela avisa).
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { OpMapaVist, OpPontoTrilha, OpPosAgora } from '../../dados/operacao';
import { ROTULO_STATUS, corDe, corIdade, distancia, hm, textoIdade } from './util';
import { rotuloTipo } from '../../util';

const CENTRO_PADRAO: L.LatLngExpression = [-23.5015, -47.4526]; // Sorocaba

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function iconeParada(n: number, cor: string, status: string) {
  return L.divIcon({
    className: '',
    html: `<div class="op-pino op-pino-${status}" style="--cor:${cor}">${n}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}
function iconePosicao(cor: string, anel: string, rotulo: string, vivo: boolean) {
  return L.divIcon({
    className: '',
    html: `<div class="op-posicao${vivo ? ' op-posicao-viva' : ''}" style="--cor:${cor};--anel:${anel}"><i></i><span>${esc(rotulo)}</span></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export interface TrilhaMapa {
  email: string;
  pontos: OpPontoTrilha[];
}

export function MapaOperacao({ vistoriadores, ocultos, dia, foco, aoVivo, trilha, aoEscolherVivo }: {
  vistoriadores: OpMapaVist[];
  ocultos: Set<string>;
  dia: string;
  foco: string | null;
  /** GPS agora (só no dia de hoje). Sem ele, usa a última posição de cada um no dia. */
  aoVivo: OpPosAgora[] | null;
  trilha: TrilhaMapa | null;
  aoEscolherVivo: (email: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const enquadrado = useRef<string>('');
  const escolher = useRef(aoEscolherVivo);
  escolher.current = aoEscolherVivo;
  const [semRuas, setSemRuas] = useState(false);

  // cria o mapa uma vez
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    m.setView(CENTRO_PADRAO, 12);
    // O painel é servido com Referrer-Policy no-referrer (protege os links de laudo), mas o OpenStreetMap bloqueia
    // blocos sem Referer: cada bloco manda só a origem do portal.
    const ruas = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      referrerPolicy: 'strict-origin-when-cross-origin',
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    });
    let erros = 0;
    ruas.on('tileerror', () => {
      erros += 1;
      if (erros >= 2) setSemRuas(true);
    });
    ruas.on('tileload', () => setSemRuas(false));
    ruas.addTo(m);
    camada.current = L.layerGroup().addTo(m);
    mapa.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      mapa.current = null;
    };
  }, []);

  // desenha paradas, rotas, posições e a trilha escolhida (de novo a cada atualização)
  useEffect(() => {
    const m = mapa.current;
    const g = camada.current;
    if (!m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    const corPorEmail = new Map<string, string>();
    vistoriadores.forEach((v, i) => v.email && corPorEmail.set(v.email, corDe(i)));

    vistoriadores.forEach((v, i) => {
      const chave = v.email ?? '';
      if (ocultos.has(chave)) return;
      const cor = v.email ? corDe(i) : '#6b7280';
      const comGeo = v.paradas.filter((p) => p.lat != null && p.lng != null);
      // rota planejada (ordem da agenda)
      if (comGeo.length > 1) {
        L.polyline(comGeo.map((p) => [p.lat!, p.lng!] as L.LatLngTuple), { color: cor, weight: 3, opacity: 0.75, dashArray: '8 7' }).addTo(g);
      }
      comGeo.forEach((p) => {
        const pop = `<div class="op-pop"><b>${p.ordem}. ${esc(v.nome)}</b><br>${esc(hm(p.previsto))} · ${esc(rotuloTipo(p.tipo))}${p.codigo_rv ? ` · ${esc(p.codigo_rv)}` : ''}<br>`
          + `${esc(p.empresa ?? '')}<br><span>${esc(p.endereco ?? '')}${p.bairro ? ` · ${esc(p.bairro)}` : ''}</span><br>`
          + `<b>${esc(ROTULO_STATUS[p.status] ?? p.status)}</b>${p.inicio_real ? ` · início ${esc(hm(p.inicio_real))}` : ''}${p.fim_real ? ` · fim ${esc(hm(p.fim_real))}` : ''}`
          + `${p.dist_m != null ? ` · ${esc(distancia(p.dist_m))} do endereço` : ''}${p.fora ? ' · <b style="color:#b42318">fora do endereço</b>' : ''}</div>`;
        L.marker([p.lat!, p.lng!], { icon: iconeParada(p.ordem, cor, p.status), title: `${p.ordem}. ${v.nome}`, riseOnHover: true })
          .bindPopup(pop)
          .addTo(g);
        pts.push([p.lat!, p.lng!]);
      });
      // sem GPS ao vivo (outro dia): última posição conhecida do dia
      if (!aoVivo && v.ultima) {
        const u = v.ultima;
        const rotulo = `${v.nome.split(' ')[0]} · ${hm(u.em)}${u.bateria != null ? ` · bat. ${u.bateria}%` : ''}`;
        L.marker([u.lat, u.lng], { icon: iconePosicao(cor, cor, rotulo, false), zIndexOffset: 1000, title: `Última posição de ${v.nome}` })
          .bindPopup(`<div class="op-pop"><b>${esc(v.nome)}</b><br>Última posição às ${esc(hm(u.em))}${u.bateria != null ? `<br>Bateria ${u.bateria}%` : ''}${u.acc != null ? `<br>Precisão ±${Math.round(u.acc)} m` : ''}</div>`)
          .on('click', () => v.email && escolher.current(v.email))
          .addTo(g);
        pts.push([u.lat, u.lng]);
      }
    });

    // GPS agora: cor do anel = quão recente (verde < 10 min, âmbar < 60 min, cinza mais velho)
    (aoVivo ?? []).forEach((p) => {
      if (ocultos.has(p.email)) return;
      const cor = corPorEmail.get(p.email) ?? '#4b5563';
      const anel = corIdade(p.idade_min);
      const rotulo = `${p.nome.split(' ')[0]} · ${textoIdade(p.idade_min)}${p.bateria != null ? ` · bat. ${p.bateria}%` : ''}`;
      L.marker([p.lat, p.lng], { icon: iconePosicao(cor, anel, rotulo, p.idade_min < 10), zIndexOffset: 1200, title: `GPS de ${p.nome}` })
        .bindTooltip(`Clique para ver o caminho de hoje`, { direction: 'top', offset: [0, -10] })
        .on('click', () => escolher.current(p.email))
        .addTo(g);
      pts.push([p.lat, p.lng]);
    });

    // trilha do dia (caminho real) do vistoriador escolhido
    if (trilha && trilha.pontos.length) {
      const cor = corPorEmail.get(trilha.email) ?? '#111827';
      const linha = trilha.pontos.map((p) => [p.lat, p.lng] as L.LatLngTuple);
      L.polyline(linha, { color: '#fff', weight: 7, opacity: 0.9 }).addTo(g);
      L.polyline(linha, { color: cor, weight: 4, opacity: 0.95 }).addTo(g);
      trilha.pontos.forEach((p) => {
        const marco = p.tipo === 'chegada' || p.tipo === 'saida';
        L.circleMarker([p.lat, p.lng], { radius: marco ? 6 : 3, color: '#fff', weight: marco ? 2 : 1, fillColor: cor, fillOpacity: 1 })
          .bindTooltip(`${hm(p.em)}${marco ? (p.tipo === 'chegada' ? ' · chegou' : ' · saiu') : ''}`)
          .addTo(g);
      });
    }

    // enquadra ao trocar o dia, os filtros, o foco ou a trilha (não a cada atualização automática)
    const chave = `${dia}|${[...ocultos].sort().join(',')}|${foco ?? ''}|${trilha?.email ?? ''}`;
    if (enquadrado.current !== chave) {
      enquadrado.current = chave;
      const alvo = trilha && trilha.pontos.length ? trilha.pontos.map((p) => [p.lat, p.lng] as L.LatLngTuple) : pts;
      if (alvo.length) m.fitBounds(L.latLngBounds(alvo), { padding: [36, 36], maxZoom: 15 });
      else m.setView(CENTRO_PADRAO, 12);
    }
  }, [vistoriadores, ocultos, dia, foco, aoVivo, trilha]);

  return (
    <div className="op-mapa-caixa">
      <div ref={el} className="op-mapa" role="region" aria-label="Mapa do dia" />
      {semRuas && <div className="op-mapa-aviso">Mapa de ruas indisponível agora (sem conexão com o OpenStreetMap). Os pontos continuam certos.</div>}
    </div>
  );
}
