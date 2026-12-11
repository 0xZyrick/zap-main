import { crest, type Club } from '../hud/crest';
import type { Pattern } from '../data/ecosystems';
export { crest };
export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const ICON = {
  home: 'M12 3 3 10v10h6v-6h6v6h6V10z', play: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 5 7 5-7 5z', club: 'M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z',
  ranks: 'M7 3h10v3h3v3c0 2-2 4-4 4-.8 1.5-2 2.5-3 2.8V18h3v3H8v-3h3v-2.2c-1-.3-2.2-1.3-3-2.8-2 0-4-2-4-4V6h3zM6 8H6v1c0 .8.5 1.5 1 1.8zm12 0v2.8c.5-.3 1-1 1-1.8z',
  gear: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9 5v-2l-2.2-.5-.6-1.4 1.2-1.9-1.4-1.4-1.9 1.2-1.4-.6L13 3h-2l-.5 2.2-1.4.6-1.9-1.2-1.4 1.4 1.2 1.9-.6 1.4L3 11v2l2.2.5.6 1.4-1.2 1.9 1.4 1.4 1.9-1.2 1.4.6L11 21h2l.5-2.2 1.4-.6 1.9 1.2 1.4-1.4-1.2-1.9.6-1.4z',
  lock: 'M7 10V8a5 5 0 0 1 10 0v2h2v11H5V10zm2 0h6V8a3 3 0 0 0-6 0z', people: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 13c-3 0-6 1.5-6 4v2h12v-2c0-2.5-3-4-6-4zm8 0c-.6 0-1.2.1-1.8.2 1.2.9 1.8 2.1 1.8 3.8v2h6v-2c0-2.5-3-4-6-4z',
  eye: 'M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z', back: 'M15 5 8 12l7 7', star: 'M12 2l3 6.5 7 .9-5.1 4.9 1.3 7L12 18l-6.2 3.3 1.3-7L2 9.4l7-.9z', check: 'M5 12l5 5 9-10',
};
export const icon = (k: keyof typeof ICON, size = 24, stroke = false) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ${stroke ? 'fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'}><path d="${ICON[k]}"/></svg>`;
export const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
export const onColour = (h: string) => (lum(h) > 150 ? '#0B1428' : '#FFFFFF');
export function toast(msg: string): void { document.querySelector('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); window.setTimeout(() => t.remove(), 1800); }
export const clubCrest = (c: Club, size: number) => crest(c, size);
/** Geometric pattern per club, drawn inside the shirt body on a 120 x 112 grid. `s` = second colour, `a` = accent. */
const PATTERN: Record<Pattern, (s: string, a: string) => string> = {
  diagonal: (s, a) => Array.from({ length: 9 }, (_, i) => `<path d="M${-40 + i * 22} 112L${30 + i * 22} 0" stroke="${i % 2 ? a : s}" stroke-width="4"/>`).join(''),
  angular: (s, a) => `<path d="M0 62 50 112H0zM120 62 70 112h50z" fill="${s}"/><path d="M0 52 60 112 120 52" fill="none" stroke="${a}" stroke-width="3"/>`,
  vertical: (_s, a) => Array.from({ length: 9 }, (_, i) => `<rect x="${30 + i * 8}" y="0" width="2.500" height="112" fill="${a}" opacity=".65"/>`).join(''),
  chevron: (s, a) => `<path d="M0 40 60 68 120 40v16L60 84 0 56z" fill="${s}"/><path d="M0 62 60 90 120 62" fill="none" stroke="${a}" stroke-width="3"/>`,
  halves: (s, a) => `<path d="M0 0h14l106 112H0z" fill="#000" opacity=".25"/><path d="M14 0l106 112" stroke="${a}" stroke-width="4"/><path d="M26 0l106 112" stroke="${s}" stroke-width="1.500"/>`,
  hoops: (s, a) => [44, 66, 88].map(y => `<rect x="0" y="${y}" width="120" height="9" fill="${s}"/><rect x="0" y="${y + 11}" width="120" height="1.500" fill="${a}"/>`).join(''),
  sash: (s, a) => `<path d="M28 0h20l64 112H92z" fill="${a}"/><path d="M52 0l64 112" stroke="${s}" stroke-width="2.500"/>`,
  blocks: (s, a) => Array.from({ length: 24 }, (_, i) => `<rect x="${28 + (i % 4) * 16 + (Math.floor(i / 4) % 2) * 8}" y="${40 + Math.floor(i / 4) * 11}" width="8" height="8" fill="${i % 5 === 0 ? a : s}" opacity="${0.25 + (Math.floor(i / 4) * 0.12)}"/>`).join(''),
};
/** A shirt, back view. Every club shares the construction (collar, sleeves, name and number placement); colours and pattern differ. */
export function shirt(c: { id: string; name: string; color: string; secondary: string; accent: string; pattern: Pattern }, no = 10): string {
  const ink = onColour(c.color), body = 'M30 8 48 3q12 9 24 0l18 5 22 22-16 12-8-10v66H32V37l-8 10L8 35z', clip = `kit-${c.id}`, fs = 13;
  const text = (y: number, size: number, t: string) => `<text x="60" y="${y}" text-anchor="middle" font-size="${size}" font-weight="800" font-style="italic" fill="${ink}" stroke="${c.color}" stroke-width="${size > 20 ? 4 : 3}" paint-order="stroke" style="font-family:var(--display)">${t}</text>`;
  return `<svg viewBox="0 0 120 112" width="100%" style="max-width:220px"><defs><clipPath id="${clip}"><path d="${body}"/></clipPath></defs><path d="${body}" fill="${c.color}"/><g clip-path="url(#${clip})">${PATTERN[c.pattern](c.secondary, c.accent)}</g><path d="M8 35l16 12 5-6-16-12zM112 35l-16 12-5-6 16-12z" fill="${c.secondary}"/><path d="M11 32l16 12M109 32L93 44" stroke="${c.accent}" stroke-width="2"/><path d="M48 3q12 9 24 0l-3 5q-9 8-18 0z" fill="${c.secondary}"/>${text(33, fs, c.name)}${text(82, 48, String(no))}</svg>`;
}
