import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replace(/\\/g, '/');
          if (!path.includes('node_modules')) return undefined;
          if (path.includes('/react-router') || /\/react(-dom)?\//.test(path) || path.includes('/scheduler/')) {
            return 'react-vendor';
          }
          if (path.includes('/lucide-react/')) return 'icons';
          return undefined;
        },
      },
    },
  },
});
