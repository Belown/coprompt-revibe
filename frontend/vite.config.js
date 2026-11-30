import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The app page is app/index.html, so it is served at /app/; the blog (blog/, its own project) is served at /.
// base './' keeps every URL relative. Port 8000 for dev and preview: the local origin the backend allows by default.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { rollupOptions: { input: { app: 'app/index.html' } } },
  server: { port: 8000, strictPort: true },
  preview: { port: 8000, strictPort: true },
});
