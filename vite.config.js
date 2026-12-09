import { readdirSync, existsSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const scenes = readdirSync(resolve(root, 'scenes'), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => resolve(root, 'scenes', entry.name, 'index.html'))
  .filter(existsSync);
const entries = Object.fromEntries(scenes.map(entry => [basename(dirname(entry)), entry]));

export default defineConfig({
  base: './',
  server: { port: 5180, strictPort: true, host: true },
  preview: { port: 5181, strictPort: true },
  build: {
    rolldownOptions: {
      input: { shell: resolve(root, 'index.html'), ...entries },
    },
  },
});
