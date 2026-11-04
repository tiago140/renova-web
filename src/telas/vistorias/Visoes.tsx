// Visões rápidas e visões salvas da tela Vistorias (Tiago, 03/11/2026): um toque abre a lista já filtrada.
// As salvas ficam neste navegador (cada pessoa guarda as suas); a visão é o próprio endereço da tela.
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icone } from '../../ui/Icone';

interface Visao { nome: string; busca: string }

const CHAVE = 'rv.vt.visoes';
const PRONTAS_GESTOR: Visao[] = [
  { nome: 'Prontas para liberar', busca: '?alerta=prontas' },
  { nome: 'Aguardando revisão há mais de 24 h', busca: '?alerta=aguardando_24h' },
  { nome: 'Em revisão', busca: '?etapa=revisao' },
  { nome: 'Paradas no app', busca: '?alerta=parada_app' },
  { nome: 'Contestações', busca: '?etapa=contestacao' },
  { nome: 'Hoje', busca: '?periodo=hoje' },
];
const PRONTAS_IMOB: Visao[] = [
  { nome: 'Laudos prontos', busca: '?etapa=liberada' },
  { nome: 'Agendadas', busca: '?etapa=agendada' },
  { nome: 'Hoje', busca: '?periodo=hoje' },
];

function lerSalvas(): Visao[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.nome === 'string' && typeof x.busca === 'string') : [];
  } catch {
    return [];
  }
}
function gravarSalvas(l: Visao[]) {
  try { localStorage.setItem(CHAVE, JSON.stringify(l)); } catch { /* sem armazenamento */ }
}

/** Busca sem as chaves que só mudam a aparência (gráfico aberto, cor das barras). */
function normal(b: string): string {
  const q = new URLSearchParams(b);
  for (const k of ['vista', 'cor']) q.delete(k);
  q.sort();
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function VisoesSalvas({ imob }: { imob: boolean }) {
  const local = useLocation();
  const navegar = useNavigate();
  const [salvas, setSalvas] = useState<Visao[]>(lerSalvas);
  const atual = normal(local.search);
  const prontas = imob ? PRONTAS_IMOB : PRONTAS_GESTOR;
  const ir = (v: Visao) => navegar(`/vistorias${normal(v.busca) === atual ? '' : v.busca}`);

  function salvar() {
    const nome = prompt('Nome desta visão (os filtros de agora):')?.trim();
    if (!nome) return;
    const nova = [...salvas.filter((v) => v.nome !== nome), { nome, busca: atual }];
    setSalvas(nova);
    gravarSalvas(nova);
  }
  function tirar(v: Visao) {
    const nova = salvas.filter((x) => x.nome !== v.nome);
    setSalvas(nova);
    gravarSalvas(nova);
  }

  return (
    <div className="vt-visoes" role="group" aria-label="Visões rápidas">
      {prontas.map((v) => (
        <button key={v.nome} type="button" className="vt-visao" aria-pressed={normal(v.busca) === atual} onClick={() => ir(v)}>{v.nome}</button>
      ))}
      {salvas.map((v) => (
        <span key={`s-${v.nome}`} className="vt-visao salva" aria-pressed={normal(v.busca) === atual}>
          <button type="button" onClick={() => ir(v)}>{v.nome}</button>
          <button type="button" className="tirar" aria-label={`Apagar a visão ${v.nome}`} title="Apagar esta visão" onClick={() => tirar(v)}><Icone nome="fechar" tam={12} /></button>
        </span>
      ))}
      {atual && !prontas.some((v) => normal(v.busca) === atual) && !salvas.some((v) => normal(v.busca) === atual) && (
        <button type="button" className="vt-visao nova" onClick={salvar}><Icone nome="mais_" tam={14} />Salvar esta visão</button>
      )}
    </div>
  );
}
