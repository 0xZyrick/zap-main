import { type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The landing page is the site root ("/"); the game itself opens at /app.html. */
const home: Plugin = {
  name: 'zap-home',
  configureServer(s) { s.middlewares.use((req, _res, next) => { if (req.url === '/' || req.url?.startsWith('/?')) req.url = '/landing.html' + req.url.slice(1); next(); }); },
};

export default defineConfig({
  plugins: [home],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { rollupOptions: { input: { main: 'index.html', scene: 'scene.html', moment: 'moment.html', play: 'play.html', app: 'app.html', players: 'players.html', landing: 'landing.html', vs: 'vs.html', challenge: 'challenge.html' } }, chunkSizeWarningLimit: 1500 },
  test: { include: ['src/**/*.test.ts'] },
});
