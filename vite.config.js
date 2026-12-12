import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Ścieżki względne: ta sama paczka działa w przeglądarce i w aplikacji desktopowej (protokół app://).
  base: './',
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@mssio/qpdf-wasm'],
  },
  build: {
    chunkSizeWarningLimit: 2000,
  },
});
