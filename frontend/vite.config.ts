import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In sviluppo (npm run dev) Vite fa lo stesso lavoro di nginx/nginx.conf:
// /api e /socket.io vanno al backend avviato in locale con npm run start:dev.
const backend = 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': backend,
      '/socket.io': { target: backend, ws: true },
    },
  },
});
