import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    __dirname: JSON.stringify('/'),
  },
  resolve: {
    alias: {
      path: 'path-browserify',
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        quietDeps: true,
        silenceDeprecations: ['import', 'if-function', 'global-builtin', 'color-functions'],
      },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        circuitDesigner: resolve(__dirname, 'circuit-designer.html'),
        templateMaker: resolve(__dirname, 'template-maker.html'),
      },
    },
  },
});
