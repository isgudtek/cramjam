import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' keeps every asset path relative so the static SPA deploys
// cleanly on GitHub Pages, Vercel, Netlify, or any sub-folder.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'esnext',
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext',
    },
  },
});
