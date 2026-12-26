import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Leaves a .gz next to each script and stylesheet, which the game server then serves. */
const precompress = (): Plugin => ({
  name: 'precompress',
  apply: 'build',
  writeBundle({ dir: out }) {
    const dir = join(out!, 'assets');
    for (const f of readdirSync(dir)) if (/\.(js|css)$/.test(f)) writeFileSync(join(dir, `${f}.gz`), gzipSync(readFileSync(join(dir, f)), { level: 9 }));
  },
});

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), !isSsrBuild && precompress()],
  // public/ belongs to the client bundle only.
  publicDir: isSsrBuild ? false : 'public',
  build: {
    outDir: 'dist/client',
    target: isSsrBuild ? 'node20' : 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5173,
    proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true } },
  },
}));
