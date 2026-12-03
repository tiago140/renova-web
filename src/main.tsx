import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './estilo.css';
import { Carregando, ProvedorAvisos } from './ui/comum';

// Páginas externas (/l/:token) e painel interno em pacotes separados:
// quem abre o link no celular não baixa o painel nem o cliente do Supabase.
const Externo = lazy(() => import('./externo/Externo'));
const Interno = lazy(() => import('./Interno'));
// Agendamento externo (/agendar): público, sem login, para clientes avulsos.
const Agendar = lazy(() => import('./externo/Agendar'));

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <ProvedorAvisos>
        <Suspense fallback={<Carregando />}>
          <Routes>
            <Route path="/l/:token" element={<Externo />} />
            <Route path="/agendar" element={<Agendar />} />
            <Route path="/*" element={<Interno />} />
          </Routes>
        </Suspense>
      </ProvedorAvisos>
    </BrowserRouter>
  </StrictMode>,
);
