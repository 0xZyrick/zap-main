import type { Club } from '../hud/crest';
import type { FormationId, Read } from '../rules2/types';
import clubsData from './clubs.json';

/** Starknet League, Season 01. Eight community-made game clubs: not official teams of the projects whose names they carry.
 *  Crests are original emblems (hud/crest.ts), not the projects' logos. Colours and kit patterns follow the league brief. */
export interface LeagueClub extends Club {
  id: string; secondary: string; accent: string; pattern: Pattern; identity: string; line: string;
  /** Stable rating used for every stat when this club is the opponent or plays an AI fixture. Keep under 80, which would unlock hidden reads. */
  strength: number; formation: FormationId;
  /** How this club likes to read. Higher weight = picked more often. */
  weights: Partial<Record<Read, number>>;
  /** How hard it chases your habits (1 = the standard opponent). */
  adapt: number;
}
export type Pattern = 'diagonal' | 'angular' | 'vertical' | 'chevron' | 'halves' | 'hoops' | 'sash' | 'blocks';

export const ECOSYSTEMS: LeagueClub[] = [
  { id: 'avnu', name: 'AVNU', code: 'AVN', color: '#2455D6', secondary: '#F5F5F5', accent: '#63B5FF', shape: 'shield', pattern: 'diagonal', identity: 'Aggressive', line: 'Clean, modern, technical.',
    strength: 73, formation: '4-3-3', adapt: 0.8, weights: { DRIVE: 5, LONG: 2, WIDE: 1, FINISH: 5, SPLIT: 2, HOLD: 1, PRESS: 5, COVER: 2, DROP: 1 } },
  { id: 'ready', name: 'READY', code: 'RDY', color: '#E66B32', secondary: '#202020', accent: '#F5EBDD', shape: 'roundel', pattern: 'angular', identity: 'Possession', line: 'Energetic and confident.',
    strength: 72, formation: '4-3-3', adapt: 1, weights: { WIDE: 5, DRIVE: 2, LONG: 1, SPLIT: 4, FINISH: 2, HOLD: 3, COVER: 3, PRESS: 3 } },
  { id: 'braavos', name: 'BRAAVOS', code: 'BRV', color: '#2454B8', secondary: '#FFFFFF', accent: '#B9C5D6', shape: 'shield', pattern: 'vertical', identity: 'Defensive', line: 'Strong, disciplined, traditional.',
    strength: 71, formation: '4-3-3', adapt: 1, weights: { WIDE: 4, LONG: 3, DRIVE: 1, FINISH: 1, COVER: 5, DROP: 4, PRESS: 1 } },
  { id: 'ekubo', name: 'EKUBO', code: 'EKB', color: '#5424A5', secondary: '#17131F', accent: '#B69AFF', shape: 'hex', pattern: 'chevron', identity: 'Counterattacking', line: 'Technical, creative, unpredictable.',
    strength: 70, formation: '4-3-3', adapt: 0.9, weights: { LONG: 5, WIDE: 2, FINISH: 4, SPLIT: 3, DROP: 4, PRESS: 2 } },
  { id: 'xverse', name: 'XVERSE', code: 'XVS', color: '#171717', secondary: '#F3F3F3', accent: '#F2A33A', shape: 'hex', pattern: 'halves', identity: 'Direct', line: 'Minimal, sharp, futuristic.',
    strength: 69, formation: '4-3-3', adapt: 0.7, weights: { LONG: 5, WIDE: 2, FINISH: 5, SPLIT: 2, PRESS: 3, DROP: 3 } },
  { id: 'paradex', name: 'PARADEX', code: 'PDX', color: '#28B9D0', secondary: '#102A3A', accent: '#F5FAFC', shape: 'roundel', pattern: 'hoops', identity: 'Analytical', line: 'Fast, analytical, composed.',
    strength: 70, formation: '4-3-3', adapt: 1.1, weights: { DRIVE: 3, WIDE: 3, LONG: 3, FINISH: 3, SPLIT: 3, HOLD: 2, PRESS: 3, COVER: 3 } },
  { id: 'bramble', name: 'BRAMBLE', code: 'BRM', color: '#E8E0CC', secondary: '#242424', accent: '#52735C', shape: 'shield', pattern: 'sash', identity: 'Patient', line: 'Organic, understated, distinctive.',
    strength: 68, formation: '4-3-3', adapt: 0.9, weights: { WIDE: 5, DRIVE: 2, HOLD: 4, SPLIT: 3, COVER: 4, PRESS: 2 } },
  { id: 'verse', name: 'VERSE', code: 'VRS', color: '#34383D', secondary: '#D4D7D9', accent: '#A8D94B', shape: 'roundel', pattern: 'blocks', identity: 'Wildcard', line: 'Contemporary, energetic, slightly unconventional.',
    strength: 68, formation: '4-3-3', adapt: 0.3, weights: { DRIVE: 1, WIDE: 1, LONG: 1, FINISH: 1, SPLIT: 1, HOLD: 1, PRESS: 1, COVER: 1 } },
];
export const clubById = (id: string | null | undefined): LeagueClub => ECOSYSTEMS.find(e => e.id === id) ?? ECOSYSTEMS[0];

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const dist = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
/** Hue in degrees, or null for greys and creams, which never clash by hue. */
const hue = (h: string): number | null => { const [r, g, b] = rgb(h), max = Math.max(r, g, b), d = max - Math.min(r, g, b); if (d < 45) return null; const x = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return (x * 60 + 360) % 360; };
const clashes = (a: string, b: string) => { const x = hue(a), y = hue(b); return dist(a, b) <= 90 || (x !== null && y !== null && Math.min(Math.abs(x - y), 360 - Math.abs(x - y)) < 32); };
/** The opponent keeps its primary unless it could be mistaken for yours, then it changes to its second or accent colour. */
export function opponentKit(e: LeagueClub, you: string): string { return [e.color, e.secondary, e.accent, '#E7E4DA', '#23262E', '#D6336C'].find(c => !clashes(c, you)) ?? '#E7E4DA'; }

/** The two clubs for a match, read from the page address (?club=avnu&opp=ready) so /play.html works alone and inside the app. */
export function resolveClubs(search = location.search): { you: Club; them: Club } {
  const q = new URLSearchParams(search), d = clubsData as unknown as { you: Club; them: Club };
  if (!q.has('club')) return { you: d.you, them: d.them };
  const a = clubById(q.get('club')), b = q.get('opp') ? clubById(q.get('opp')) : ECOSYSTEMS.find(e => e.id !== a.id)!;
  const as = (c: LeagueClub, color: string): Club => ({ name: c.name, code: c.code, color, shape: c.shape });
  return { you: as(a, a.color), them: as(b, opponentKit(b, a.color)) };
}
