import { type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Keep user-facing routes clean while serving the existing HTML entry points in dev. */
const home: Plugin = {
  name: 'zap-home',
  configureServer(s) {
    s.middlewares.use((req, res, next) => {
      if (!req.url) return next();
      const url = new URL(req.url, 'http://localhost'), path = url.pathname;
      const legacy: Record<string, string> = {
        '/landing.html': '/',
        '/app.html': '/play',
        '/challenge.html': '/daily',
        '/play.html': '/match',
      };
      if (legacy[path]) { res.writeHead(308, { Location: `${legacy[path]}${url.search}` }); return res.end(); }
      if (path === '/') url.pathname = '/landing.html';
      else if (path === '/play' || /^\/play\/challenge\/[a-z0-9-]+\/?$/.test(path)) url.pathname = '/app.html';
      else if (path === '/match') url.pathname = '/play.html';
      else if (path === '/daily' || /^\/challenge\/[a-z0-9-]+\/?$/.test(path)) url.pathname = '/challenge.html';
      else if (/^\/vs\/[^/]+\/?$/.test(path)) url.pathname = '/vs.html';
      req.url = `${url.pathname}${url.search}`;
      next();
    });
  },
};

export default defineConfig({
  plugins: [home],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { rollupOptions: { input: { main: 'index.html', scene: 'scene.html', moment: 'moment.html', play: 'play.html', app: 'app.html', players: 'players.html', landing: 'landing.html', vs: 'vs.html', challenge: 'challenge.html' } }, chunkSizeWarningLimit: 1500 },
  test: { include: ['src/**/*.test.ts'] },
});
