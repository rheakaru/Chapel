import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        rewrite: (path) => `/chapel-59b48/us-central1/api${path}`,
      },
    },
  },
  build: { outDir: 'dist' },
});
