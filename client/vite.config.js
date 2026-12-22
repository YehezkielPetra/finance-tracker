import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Hasil build ke ../public: Vercel menyajikan folder ini lewat CDN, server lokal menyajikannya lewat express.static
export default defineConfig({ plugins: [react()], build: { outDir: '../public', emptyOutDir: true }, server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } } });
