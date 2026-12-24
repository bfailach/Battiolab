import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Rutas relativas: la aplicación sirve build/ desde app://battiolab (electron/ui.js)
  base: './',
  plugins: [react()],
  // Mismo puerto que espera main.js y que el API acepta en desarrollo
  server: { port: 3000, strictPort: true },
  define: { 'process.env.REACT_APP_API_URL': JSON.stringify(process.env.REACT_APP_API_URL || '') },
  build: { outDir: 'build', target: 'chrome140', chunkSizeWarningLimit: 1500 }
});
