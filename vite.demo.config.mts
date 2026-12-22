import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import app from './vite.config.mts';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

// The desktop app's own page and build settings, with demo/main.ts loaded first.
export default mergeConfig(app, defineConfig({
  base: './',
  server: { port: 1421, fs: { allow: [path('.')] } },
  build: { outDir: path('./dist-demo') },
  plugins: [{
    name: 'journal-demo',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { server }) {
        // The dev server addresses files outside its root this way.
        const main = server ? `/@fs/${path('./demo/main.ts')}` : '../../demo/main.ts';
        return html.replace(
          '<script type="module" src="/index.tsx">',
          `<script type="module" src="${main}"></script>\n    $&`,
        );
      },
    },
  }],
}));
