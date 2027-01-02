import { defineConfig } from 'vite';

// Relative base: the built folder works from any path (static host, artifact, file server).
export default defineConfig({
  base: './',
  build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
