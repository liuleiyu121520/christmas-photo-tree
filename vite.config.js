import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const scenes = readdirSync(resolve(root, 'scenes'), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => resolve(root, 'scenes', entry.name, 'index.html'))
  .filter(existsSync);

export default defineConfig({
  base: './',
  server: { port: 5180, strictPort: true, host: true },
  preview: { port: 5181, strictPort: true },
  build: { rollupOptions: { input: [resolve(root, 'index.html'), ...scenes] } },
});
