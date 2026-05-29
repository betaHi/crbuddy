import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// `npm run dev` starts both:
//   - this vite dev server on :5173 (GUI)
//   - an express API on :5174 (real backend, see src/server/)
// /api/* requests are proxied from vite → express.
export default defineConfig({
  root: resolve(__dirname, 'src/gui/web'),
  publicDir: false,
  server: {
    port: 5173,
    open: true,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://localhost:5174',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: resolve(__dirname, 'dist/web'),
    emptyOutDir: true,
    sourcemap: true,
  },
});
