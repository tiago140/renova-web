// Laudo da VISTORIA FRUSTRADA (/vistorias/frustrada/:agendaId) — Tiago, 24/11/2026.
// Mesmo papel do laudo (cabeçalho Renova, folha branca), título VISTORIA FRUSTRADA na cor própria, a foto da frente
// com data/hora e coordenadas carimbadas, e o mapa com o ponto do registro e o endereço do imóvel (com a distância).
// Abre na hora para a equipe e para a imobiliária da vistoria; "Imprimir / salvar PDF" usa o diálogo do navegador.
import { useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { dados } from '../dados';
import { carregarFrustradaLaudo, type FrustradaLaudo as Laudo } from '../dados/frustradaLaudo';
import CabecalhoRenova from '../externo/CabecalhoRenova';
import '../externo/laudoWeb.css';
import './frustradaLaudo.css';
import { Icone } from '../ui/Icone';
import { BotaoVoltar } from '../ui/navegacao';
import { Carregando, Erro, useCarregar } from '../ui/comum';
import { rotuloTipo } from '../util';

const COR = '#B0246A';
const COR_IMOVEL = '#255ec9';

const dataHora = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};
const diaBr = (dia: string | null) => (dia ? dia.split('-').reverse().join('/') : '—');
const coord = (lat: number | null, lng: number | null) => (lat == null || lng == null ? null : `${lat.toFixed(6)}, ${lng.toFixed(6)}`);
function metros(f: Laudo): number | null {
  if (f.dist_m != null) return f.dist_m;
  if (f.lat == null || f.lng == null || f.imovel_lat == null || f.imovel_lng == null) return null;
  return L.latLng(f.lat, f.lng).distanceTo(L.latLng(f.imovel_lat, f.imovel_lng));
}
const cobranca = (f: Laudo) => (f.situacao === 'anulada' ? 'Anulada (não cobra)' : !f.cobrar ? 'Isenta (não cobra)'
  : f.fechamento_mes ? `Visita cobrada · fechamento ${f.fechamento_mes.split('-').reverse().join('/')}` : 'Visita cobrada · próximo fechamento');
const distTexto = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

export default function FrustradaLaudo() {
  const { agendaId = '' } = useParams();
  const r = useCarregar(() => carregarFrustradaLaudo(agendaId), [agendaId]);
  const f = r.dados;
  const foto = useCarregar(() => (f?.foto_path ? dados.urlFotoFrustrada(f.foto_path).catch(() => null) : Promise.resolve(null)), [f?.foto_path]);

  useEffect(() => {
    if (f) document.title = `Vistoria frustrada · ${f.codigo_rv ?? f.imovel ?? ''}`.trim();
    return () => { document.title = 'Renova Vistoria'; };
  }, [f]);

  if (r.erro) return <div style={{ padding: 16 }}><Erro erro={r.erro} tentar={r.recarregar} /></div>;
  if (!f) return r.carregando ? <Carregando /> : (
    <div className="lw-pagina"><div className="lw fl-vazio"><p>Não há vistoria frustrada registrada para este agendamento (ou ela foi anulada).</p><BotaoVoltar para="/vistorias" /></div></div>
  );

  const d = metros(f);
  const ponto = coord(f.lat, f.lng);
  const endereco = [f.imovel, f.bairro && f.bairro !== f.imovel ? f.bairro : null, f.cidade].filter(Boolean).join(' · ');
  return (
    <div className="lw-pagina fl-pagina">
      <div className="lw-barra nao-imprimir">
        <BotaoVoltar para="/vistorias" />
        <b className="cresce">Vistoria frustrada{f.codigo_rv ? ` · ${f.codigo_rv}` : ''}</b>
        <div className="lw-barra-grupo">
          <button type="button" className="btn btn-p fl-btn" onClick={() => window.print()}><Icone nome="imprimir" tam={16} /> Imprimir / salvar PDF</button>
        </div>
      </div>

      <article className="lw fl" style={{ ['--tipo' as string]: COR }}>
        <CabecalhoRenova titulo="Vistoria frustrada" codigo={f.codigo_rv ?? 'Sem código'} />

        <section className="fl-faixa">
          <span className="fl-selo">FRUSTRADA</span>
          <div className="fl-faixa-txt">
            <b>A vistoria não pôde ser realizada</b>
            <span>{f.motivo_rotulo}</span>
          </div>
        </section>

        <section className="fl-dados" aria-label="Dados da vistoria">
          <Campo rot="Imóvel" val={endereco || '—'} largo />
          <Campo rot="Imobiliária" val={f.imobiliaria ?? '—'} />
          <Campo rot="Vistoria prevista" val={f.tipo ? rotuloTipo(f.tipo) : '—'} />
          <Campo rot="Agendada para" val={`${diaBr(f.dia)}${f.inicio ? ` · ${f.inicio}` : ''}`} />
          <Campo rot="Vistoriador" val={f.vistoriador ?? '—'} />
          <Campo rot="Registrada no local em" val={dataHora(f.registrada_em)} />
          <Campo rot="Distância do endereço" val={d != null ? distTexto(d) : 'Sem localização'} />
          <Campo rot="Cobrança" val={cobranca(f)} />
        </section>

        {f.obs && (
          <section className="fl-obs">
            <div className="lw-rot fl-rot">Observação do vistoriador</div>
            <p>“{f.obs}”</p>
          </section>
        )}

        <section className="fl-provas">
          <figure className="fl-foto">
            <div className="lw-rot fl-rot">Foto da frente do imóvel</div>
            <div className="fl-foto-quadro">
              {foto.dados ? <img src={foto.dados} alt="Foto da frente do imóvel tirada no registro" />
                : <div className="fl-foto-falta">{foto.carregando ? 'Carregando a foto…' : f.foto_path ? 'Não foi possível carregar a foto.' : 'Sem foto (registro de demonstração).'}</div>}
              <figcaption className="fl-carimbo">
                <span>{dataHora(f.registrada_em)}</span>
                <span>{ponto ?? 'sem GPS'}</span>
              </figcaption>
            </div>
          </figure>
          <figure className="fl-mapa">
            <div className="lw-rot fl-rot">Localização do registro</div>
            {f.lat != null && f.lng != null ? <Mapa f={f} /> : <div className="fl-foto-falta">O aparelho não enviou a localização.</div>}
            <figcaption className="fl-legenda">
              <span><i style={{ background: COR }} />Onde o vistoriador registrou{ponto ? <> · <code>{ponto}</code></> : null}</span>
              {f.imovel_lat != null && f.imovel_lng != null
                ? <span><i style={{ background: COR_IMOVEL }} />Endereço do imóvel{d != null ? ` · ${distTexto(d)} de distância` : ''}</span>
                : <span className="fl-suave">Endereço do imóvel sem coordenadas no agendamento.</span>}
            </figcaption>
          </figure>
        </section>

        <footer className="fl-rodape">
          Registro feito pelo vistoriador no app Renova, no local, com foto, data/hora e GPS do aparelho.
          {f.situacao === 'anulada' ? ' Este registro foi anulado pela Renova.' : ''}
        </footer>
      </article>
    </div>
  );
}

function Campo({ rot, val, largo }: { rot: string; val: string; largo?: boolean }) {
  return (
    <div className={`fl-campo${largo ? ' largo' : ''}`}>
      <div className="lw-rot fl-rot">{rot}</div>
      <div className="fl-val">{val}</div>
    </div>
  );
}

function Mapa({ f }: { f: Laudo }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || f.lat == null || f.lng == null) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, dragging: true });
    // O painel é servido com Referrer-Policy no-referrer e o OpenStreetMap recusa blocos sem Referer (mapa em branco no
    // portal): cada bloco manda só a origem. Igual ao mapa da Operação.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { referrerPolicy: 'strict-origin-when-cross-origin', maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const reg = L.latLng(f.lat, f.lng);
    const pts = [reg];
    if (f.imovel_lat != null && f.imovel_lng != null) {
      const im = L.latLng(f.imovel_lat, f.imovel_lng);
      pts.push(im);
      L.polyline([reg, im], { color: '#333', weight: 2, dashArray: '5 6', opacity: 0.7 }).addTo(m);
      L.circleMarker(im, { radius: 8, color: '#fff', weight: 3, fillColor: COR_IMOVEL, fillOpacity: 1 }).bindTooltip('Endereço do imóvel').addTo(m);
    }
    L.circleMarker(reg, { radius: 9, color: '#fff', weight: 3, fillColor: COR, fillOpacity: 1 }).bindTooltip('Registro da frustrada').addTo(m);
    if (pts.length > 1 && pts[0]!.distanceTo(pts[1]!) > 15) m.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 18 });
    else m.setView(reg, 17);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); };
  }, [f]);
  return <div ref={el} className="fl-mapa-el" role="img" aria-label="Mapa com o ponto do registro e o endereço do imóvel" />;
}
