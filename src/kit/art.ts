/** Original vector art for the ZAP kit: pitch, stadium and trophy. */
const P = '#FFFFFF';

/** Horizontal full pitch on a 100x64 grid, with mow stripes and proper markings. */
export function pitchFull(): string {
  const stripes = Array.from({ length: 10 }, (_, i) => `<rect x="${i * 10}" width="10" height="64" fill="${i % 2 ? '#1D5A36' : '#256A40'}"/>`).join('');
  return `${stripes}<g fill="none" stroke="${P}" stroke-width=".7" opacity=".75"><path d="M3 3h94v58H3zM50 3v58M3 16h15v32H3M97 16H82v32h15M3 24h6v16H3M97 24h-6v16h6M18 25q7 7 0 14M82 25q-7 7 0 14M3 6q3 0 3-3M94 3q0 3 3 3M97 58q-3 0-3 3M6 61q0-3-3-3"/><circle cx="50" cy="32" r="9"/><path d="M3 28H1v8h2M97 28h2v8h-2"/></g><circle cx="50" cy="32" r="1.1" fill="${P}"/>`;
}
/** Attacking half, goal at the top, on an 80x52 grid: the base of every decision card. */
export function pitchHalf(): string {
  const stripes = Array.from({ length: 6 }, (_, i) => `<rect class="${i % 2 ? 'pitch' : 'pitch2'}" y="${i * 8.67}" width="80" height="8.7"/>`).join('');
  return `${stripes}<path class="mark" d="M4 4h72v48M4 4v48M20 4v13h40V4M31 4v5h18V4M32 17q8 7 16 0M30 52a10 10 0 0 1 20 0M34 4V1.500h12V4M4 7q3 0 3-3M73 4q0 3 3 3"/>`;
}

/** Matchday stadium at dusk, drawn flat. `a` and `b` are the two supporter colours. */
export function stadium(a: string, b: string): string {
  let seed = 11; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const crowd: string[] = [];
  for (let row = 0; row < 6; row++) for (let x = 4 + (row % 2) * 4; x < 400; x += 8) {
    const r = rnd(), side = x < 200 ? a : b, c = r < 0.55 ? side : r < 0.7 ? P : r < 0.85 ? '#59606E' : '#8A8F98';
    crowd.push(`<rect x="${x}" y="${88 + row * 8 + rnd() * 2}" width="4.5" height="5.500" rx="2" fill="${c}"/>`);
  }
  const lamp = (x: number) => `<path d="M${x - 2} 88V34h4v54z" fill="#2C313B"/><rect x="${x - 17}" y="18" width="34" height="18" rx="3" fill="#2C313B"/>${[0, 1, 2, 3].map(i => [0, 1].map(j => `<circle cx="${x - 11 + i * 7.3}" cy="${23 + j * 8}" r="2.300" fill="${P}"/>`).join('')).join('')}`;
  const mow = Array.from({ length: 9 }, (_, i) => `<path d="M${i * 50 - 25} 220L${110 + i * 20} 142h20L${i * 50 + 25} 220z" fill="#37773F"/>`).join('');
  return `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="400" height="220" fill="#2A2440"/><rect y="38" width="400" height="22" fill="#43304F"/><rect y="60" width="400" height="16" fill="#8A4F55"/><rect y="74" width="400" height="12" fill="#D58A57"/>${lamp(44)}${lamp(356)}<path d="M0 66Q200 40 400 66v12Q200 56 0 78z" fill="#E4DFD2"/><path d="M0 78Q200 56 400 78v62H0z" fill="#171A21"/>${crowd.join('')}<rect y="136" width="400" height="9" fill="#0B1428"/>${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 70 + 6}" y="138" width="44" height="5" fill="${i % 2 ? '#A3F522' : '#8A8F98'}"/>`).join('')}<rect y="145" width="400" height="75" fill="#2F6B3A"/>${mow}<g fill="none" stroke="${P}" stroke-width="1.600" opacity=".8"><path d="M0 150h400M120 150l-22 32h204l-22-32M160 150l-7 12h94l-7-12"/><ellipse cx="200" cy="236" rx="80" ry="30"/></g><path d="M166 150v-20h68v20" fill="none" stroke="${P}" stroke-width="3"/><path d="M174 131v18M184 131v18M194 131v18M204 131v18M214 131v18M224 131v18M168 138h64M168 144h64" stroke="${P}" stroke-width=".6" opacity=".6"/></svg>`;
}

export const trophy = (size = 40, colour = '#FFC93C') => `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><path fill="${colour}" d="M13 5h22v4h8v5c0 6-4 10-9.500 10.500A11 11 0 0 1 27 29.500V35h5v4h3v5H13v-5h3v-4h5v-5.500a11 11 0 0 1-6.500-5C9 24 5 20 5 14V9h8zm0 8H9v1c0 3 1.500 5.500 4.300 6.300A18 18 0 0 1 13 17zm22 0v4q0 1.700-.3 3.300C37.500 19.500 39 17 39 14v-1z"/></svg>`;
