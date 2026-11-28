import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const API_TARGET = process.env['DEVLANCE_API_PROXY'] ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // Only variables with this prefix are ever exposed to browser code (Octacer check 5).
  envPrefix: 'VITE_PUBLIC_',
  resolve: { conditions: ['development'] },
  server: {
    port: 5173,
    strictPort: true,
    // Local development: the browser talks to one origin; Vite forwards API and socket traffic.
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: false },
      '/socket.io': { target: API_TARGET, ws: true, changeOrigin: false },
    },
  },
  build: {
    // Source maps are generated for error monitoring upload but not deployed (see scripts).
    sourcemap: 'hidden',
    target: 'es2022',
  },
});
