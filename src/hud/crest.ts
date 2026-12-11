/** ZAP crest system. Original emblems only (no real logos). Same call as before, so official art can still replace this one function. */
export interface Club { name: string; code: string; color: string; shape: 'roundel' | 'hex' | 'shield' }

const INK = '#0B1428', PAPER = '#FFFFFF';
const light = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };

/** Outer silhouette and the inset field, per shape, on a 64x64 grid. */
const SHAPE = {
  shield: ['M5 4h54v32c0 13-12 21-27 26C17 57 5 49 5 36z', 'M9 8h46v28c0 10-9 17-23 22C18 53 9 46 9 36z'],
  hex: ['M32 1l28 16v30L32 63 4 47V17z', 'M32 6l23.5 13.5v25L32 58 8.5 44.5v-25z'],
  roundel: ['M32 2a30 30 0 1 1 0 60 30 30 0 0 1 0-60z', 'M32 6.5a25.5 25.5 0 1 1 0 51 25.5 25.5 0 0 1 0-51z'],
};

/** One original emblem per league club, themed on how it plays (not on any project's logo). Drawn around (32,28); `$` is the emblem colour. */
const EMBLEM: Record<string, string> = {
  AVNU: '<path fill="$" d="M33 12c2 8 13 11 13 22a14 14 0 0 1-28 0c0-6 3-9 6-12 0 5 2 7 4 8-1-7 1-13 5-18z"/>',
  READY: '<path fill="none" stroke="$" stroke-width="4" stroke-linecap="round" d="M32 14a14 14 0 0 1 14 14M46 31a14 14 0 0 1-20 10M20 38a14 14 0 0 1 8-23"/><circle fill="$" cx="32" cy="28" r="5"/>',
  BRAAVOS: '<path fill="$" d="M19 44V16h6v5h4v-5h6v5h4v-5h6v28H36v-8a4 4 0 0 0-8 0v8z"/>',
  EKUBO: '<path fill="none" stroke="$" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" d="M22 42V25a10 10 0 0 1 20 0v13M35 33l7 7 7-7"/>',
  XVERSE: '<path fill="$" d="M14 22h19v-8l17 14-17 14v-8H14l6-6z"/>',
  PARADEX: '<path fill="$" d="M16 32h7v12h-7zM28.500 24h7v20h-7zM41 14h7v30h-7z"/>',
  BRAMBLE: '<path fill="$" d="M45 13C27 14 18 23 21 38c15 3 25-7 24-25z"/><path fill="none" stroke="$" stroke-width="3" stroke-linecap="round" d="M16 45l8-9"/>',
  VERSE: '<path fill="none" stroke="$" stroke-width="4" stroke-linecap="round" d="M32 28a3 3 0 0 1 6 0a7 7 0 0 1-14 0a11 11 0 0 1 22 0a15 15 0 0 1-30 0"/>',
};
const BASE: Record<string, string> = { EKUBO: '#5424a5', XVERSE: '#171717', BRAMBLE: '#e8e0cc', VERSE: '#34383d' };
/** Emblem colour per club, where the brief's accent reads better than plain white or navy. */
const MARK: Record<string, string> = { EKUBO: '#B69AFF', XVERSE: '#F2A33A', BRAMBLE: '#52735C', VERSE: '#A8D94B' };

export function crest(c: Club, size = 36): string {
  const [outer, inner] = SHAPE[c.shape] ?? SHAPE.shield, lt = light(c.color), edge = lt ? INK : PAPER, on = lt ? INK : PAPER;
  const emblem = EMBLEM[c.name], big = size >= 44;
  const text = (y: number, fs: number, fill: string) => `<text x="32" y="${y}" text-anchor="middle" font-size="${fs}" font-weight="800" font-style="italic" fill="${fill}" style="font-family:var(--display)">${c.code}</text>`;
  let art: string;
  const mark = c.color.toLowerCase() === (BASE[c.name] ?? '') ? MARK[c.name] ?? on : on;
  if (emblem) art = big ? `<g transform="translate(32 24) scale(.82) translate(-32 -28)">${emblem.split('$').join(mark)}</g>${text(51, 11, on)}` : emblem.split('$').join(mark);
  else {
    // your club: the ZAP lightning cut across the field, then the three-letter code
    art = `<path fill="${on}" opacity=".2" d="M39 4L20 33h11L24 62l22-35H35l9-23z"/>${text(big ? 39 : 40, big ? 22 : 25, on)}`;
  }
  return `<svg class="crest" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><path fill="${edge}" d="${outer}"/><path fill="${c.color}" d="${inner}"/>${art}</svg>`;
}
