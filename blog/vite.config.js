import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './': every URL relative, so the built blog works from any folder (the course repo, or / on our site)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 8001, strictPort: true },
  preview: { port: 8001, strictPort: true },
});
