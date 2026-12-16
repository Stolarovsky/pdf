import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { pdfjsFixes } from './scripts/vite-pdfjs-fixes.mjs';

export default defineConfig({
  // Ścieżki względne: ta sama paczka działa w przeglądarce i w aplikacji desktopowej (protokół app://).
  base: './',
  plugins: [pdfjsFixes(), react()],
  optimizeDeps: {
    // pdfjs-dist bez wstępnego pakowania, żeby poprawki z pdfjsFixes działały też w `npm run dev`.
    exclude: ['@mssio/qpdf-wasm', 'pdfjs-dist'],
  },
  build: {
    chunkSizeWarningLimit: 2000,
  },
});
