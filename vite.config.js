import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { scenes } from './src/shell/scenes.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const entries = Object.fromEntries(
  scenes.map(({ path }) => [path, resolve(root, 'scenes', path, 'index.html')]),
);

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
