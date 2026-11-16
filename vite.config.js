import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        circuitDesigner: resolve(__dirname, 'circuit-designer.html'),
      },
    },
  },
});
