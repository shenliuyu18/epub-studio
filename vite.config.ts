import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 让产物可以被 Electron(file://) 与 Capacitor(WebView) 直接加载
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5273, strictPort: true, host: '127.0.0.1' },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
  },
});
