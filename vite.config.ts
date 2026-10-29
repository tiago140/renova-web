import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O painel é servido dentro do portal Gestão Renova, em /painel/.
// (PAINEL_BASE=/ permite gerar uma versão na raiz, se algum dia for preciso.)
export default defineConfig({
  base: process.env.PAINEL_BASE || '/painel/',
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false },
});
