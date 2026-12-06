import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: process.env.POPFRONT_BASE ?? (command === 'build' ? './' : '/'),
  build: { target: 'es2022', chunkSizeWarningLimit: 2000, sourcemap: false },
  server: { port: 5174 },
  preview: { port: 5173, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
