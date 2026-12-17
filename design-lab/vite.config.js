// Serves the design lab on its own. Run from the repository root:
//   npx vite design-lab
// It does not read the app's vite.config.ts, Tailwind or PostCSS setup.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('.'),
  base: './',   // relative asset links, so the build works wherever it is served (the artifact serves it under a sub-path)
  css: { postcss: { plugins: [] } },
  server: { port: 5190, open: '/index.html' },
  preview: { port: 5191 },
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        ['index', 'home-a/index', 'home-b/index', 'home-c/index', 'dash-a/index', 'dash-b/index', 'dash-c/index',
          'home-d/index', 'home-e/index', 'dash-d/index', 'dash-e/index', 'dash-f/index', 'home-f/index', 'home-g/index', 'dash-g/index', 'home-h/index', 'home-i/index',
          'home-j/index', 'home-k/index', 'home-l/index',
          'match-a/index', 'match-b/index', 'room-a/index', 'room-b/index', 'room-c/index',
          'result-a/index', 'result-b/index', 'judge-a/index', 'judge-b/index',
          'match-c/index', 'room-d/index', 'room-e/index', 'room-f/index', 'result-c/index',
          'auth-a/index', 'reset-a/index', 'join-a/index', 'board-a/index', 'history-a/index', 'notfound-a/index', 'error-a/index', 'sheet-a/index', 'dash-h/index']
          .map((n) => [n.replace('/index', ''), here(`./${n}.html`)]),
      ),
    },
  },
});
