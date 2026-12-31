// Vite config for web app
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@profitable/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@profitable/mcp-client': path.resolve(__dirname, '../../packages/mcp-client/src'),
      '@profitable/db': path.resolve(__dirname, '../../packages/db/src'),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://api:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});