import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    allowedHosts: ['.trycloudflare.com'],
    proxy: Object.fromEntries(
      ['/auth', '/users', '/drivers', '/routes', '/calendar', '/driver', '/locations', '/special-collections', '/notifications']
        .map((path) => [path, { target: 'http://127.0.0.1:8000', changeOrigin: true }]),
    ),
  },
});
