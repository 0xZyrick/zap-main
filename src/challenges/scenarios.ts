import type { FormationId } from '../rules2/types';

/** Config-driven short scenarios: a challenge is DATA, never a fork of the match engine.
 *
 *  A scenario spins up a 3-6 read match that starts mid-story (minute, score, possession, momentum)
 *  and has one win condition judged from the full-time score alone, so it can be shared, replayed and
 *  sponsored without touching gameplay code. Add a JSON-shaped object to SCENARIOS and the board,
 *  the app shell and the share card all pick it up.
 *
 *  Schema (all fields required unless marked optional):
 *  - slug           stable id used in links (/challenge/[slug]) and payloads
 *  - title          display headline, e.g. "THE HIGH PRESS"
 *  - tagline        one sharp line under the title
 *  - brief          two sentences on the board card explaining the setup
 *  - formation      your formation for this challenge ('4-3-3' | '4-4-2' | '4-5-1' | '3-5-2')
 *  - opponent       league club id you face (see src/data/ecosystems.ts)
 *  - pace           board tag: FAST | PRESS | GRIND | LATE
 *  - stars          difficulty 1-3, shown as the seal dots on the board
 *  - turns          number of reads in this short scenario (3-6, before the regular turn-7 half-time)
 *  - start          startingState: minute, you/them score, possession (you|them), phase (MIDFIELD|ATTACK), momentum (-5..5, optional)
 *  - opponentStyle  how the AI reads you: press | balanced | counter | deep-block
 *  - win            winCondition: kind + the label shown on cards and the result
 *  - sponsor?       sponsorTag: optional { name, tagline, badge? } — the sponsor owns this slot (see sponsorFor)
 */
export interface SponsorTag { name: string; tagline: string; badge?: string }
export type OpponentStyle = 'press' | 'balanced' | 'counter' | 'deep-block';
export type WinKind = 'win' | 'unbeaten' | 'winBy2' | 'hold' | 'comeback';
export interface Scenario {
  slug: string; title: string; tagline: string; brief: string;
  formation: FormationId; opponent: string; pace: 'FAST' | 'PRESS' | 'GRIND' | 'LATE'; stars: 1 | 2 | 3;
  turns: number;
  start: { minute: number; you: number; them: number; possession: 'you' | 'them'; phase?: 'MIDFIELD' | 'ATTACK'; momentum?: number };
  opponentStyle: OpponentStyle;
  win: { kind: WinKind; label: string };
  sponsor?: SponsorTag;
}

/** Scenarios are compact tests of different reads, match states and win conditions. */
export const SCENARIOS: Scenario[] = [
  {
    slug: 'counter-attack', title: 'COUNTER-ATTACK', tagline: 'Absorb the press, hit them on the break', brief: 'They press everything and leave space behind. Sit, pick your moment, punish the rush.',
    formation: '4-4-2', opponent: 'ekubo', pace: 'FAST', stars: 2, turns: 6,
    start: { minute: 58, you: 0, them: 1, possession: 'you', phase: 'MIDFIELD', momentum: -1 },
    opponentStyle: 'press', win: { kind: 'win', label: 'Come back from 0–1 down and win' },
    sponsor: { name: 'ZYRICK', tagline: 'Presents the challenge board', badge: '/sponsors/zyrick.png' },
  },
  {
    slug: 'the-high-press', title: 'THE HIGH PRESS', tagline: 'Win the ball high, finish the job', brief: 'Half an hour gone, nothing split. Squeeze them and take the lead before the clock runs out.',
    formation: '4-3-3', opponent: 'avnu', pace: 'PRESS', stars: 2, turns: 6,
    start: { minute: 28, you: 0, them: 0, possession: 'you', phase: 'MIDFIELD' },
    opponentStyle: 'counter', win: { kind: 'winBy2', label: 'Win by 2 goals or more' },
    sponsor: { name: 'WIPPO', tagline: 'Matchday sponsor' },
  },
  {
    slug: 'deep-block', title: 'THE DEEP BLOCK', tagline: 'Bank something from a bad night', brief: 'A goal up away from home and the legs are gone. Protect the box, keep your shape.',
    formation: '4-5-1', opponent: 'xverse', pace: 'GRIND', stars: 1, turns: 4,
    start: { minute: 55, you: 1, them: 0, possession: 'them', phase: 'MIDFIELD' },
    opponentStyle: 'balanced', win: { kind: 'unbeaten', label: 'Keep the lead or at least draw' },
  },
  {
    slug: 'final-minutes', title: 'FINAL MINUTES', tagline: 'One nose in front, six minutes left', brief: 'Everything they have comes at you now. Read the rush, kill the clock, hear the whistle in front.',
    formation: '4-4-2', opponent: 'braavos', pace: 'LATE', stars: 3, turns: 3,
    start: { minute: 84, you: 2, them: 1, possession: 'them', phase: 'MIDFIELD' },
    opponentStyle: 'press', win: { kind: 'hold', label: 'Protect your 2–1 lead until full time' },
    sponsor: { name: 'STARKNET', tagline: 'Official league sponsor' },
  },
  {
    slug: 'over-the-top', title: 'OVER THE TOP', tagline: 'Their press leaves room behind', brief: 'They squeeze high and hard. Pick the right moment to go long, then turn the opening into a winning finish.',
    formation: '4-3-3', opponent: 'avnu', pace: 'PRESS', stars: 2, turns: 6,
    start: { minute: 34, you: 0, them: 0, possession: 'you', phase: 'MIDFIELD' },
    opponentStyle: 'press', win: { kind: 'win', label: 'Break the press and finish ahead' },
  },
  {
    slug: 'late-equaliser', title: 'LATE EQUALISER', tagline: 'One goal gets you back in it', brief: 'You trail by one with the clock running down. Find a way through their shape and leave with at least a point.',
    formation: '3-5-2', opponent: 'bramble', pace: 'LATE', stars: 3, turns: 6,
    start: { minute: 76, you: 0, them: 1, possession: 'you', phase: 'MIDFIELD', momentum: -1 },
    opponentStyle: 'deep-block', win: { kind: 'unbeaten', label: 'Get back into the match without losing' },
  },
  {
    slug: 'protect-the-lead', title: 'PROTECT THE LEAD', tagline: 'Four reads between you and the whistle', brief: 'You have the advantage, but they have the ball and a counter-ready front line. Keep your shape and see it out.',
    formation: '4-5-1', opponent: 'xverse', pace: 'GRIND', stars: 2, turns: 4,
    start: { minute: 78, you: 2, them: 1, possession: 'them', phase: 'MIDFIELD', momentum: 1 },
    opponentStyle: 'counter', win: { kind: 'hold', label: 'Keep your 2–1 lead until full time' },
  },
  {
    slug: 'find-the-winner', title: 'FIND THE WINNER', tagline: 'Level late, one opening left', brief: 'It is even with six reads to play. Stay brave against a balanced side and make the next clear chance count.',
    formation: '4-4-2', opponent: 'paradex', pace: 'FAST', stars: 3, turns: 6,
    start: { minute: 68, you: 1, them: 1, possession: 'you', phase: 'MIDFIELD' },
    opponentStyle: 'balanced', win: { kind: 'win', label: 'Score the winner before full time' },
  },
];

export const bySlug = (slug: string | null): Scenario | null => SCENARIOS.find(s => s.slug === slug) ?? null;
/** Today's challenge: rotates through the list by day of year, so every scenario gets its day. */
export function dailyIndex(d = new Date()): number {
  const start = new Date(d.getFullYear(), 0, 0), day = Math.floor((d.getTime() - start.getTime()) / 86400000);
  return day % SCENARIOS.length;
}
export const dailyScenario = (d = new Date()): Scenario => SCENARIOS[dailyIndex(d)];

/** Judge a finished challenge from the full-time score alone — nothing else is needed to verify it. */
export function judge(sc: Scenario, ft: { you: number; them: number }): { ok: boolean; word: 'WON' | 'LOST'; line: string } {
  const { you, them } = ft, ahead = you > them, level = you === them;
  switch (sc.win.kind) {
    case 'win': return ahead ? ok(sc) : level ? lost(sc, 'All that work, one point') : lost(sc, 'They held you off');
    case 'unbeaten': return ahead ? ok(sc, 'And it got better') : level ? ok(sc, 'Held on. That counts') : lost(sc, 'The lead slipped');
    case 'winBy2': return you - them >= 2 ? ok(sc) : ahead ? lost(sc, 'A win, but not by two') : lost(sc, 'Never got clear');
    case 'hold': return ahead ? ok(sc, 'Whistle blown, lead kept') : lost(sc, level ? 'Pegged back at the death' : 'It slipped away');
    case 'comeback': return ahead ? ok(sc) : lost(sc, 'No way back this time');
  }
}
const ok = (sc: Scenario, extra?: string) => ({ ok: true, word: 'WON' as const, line: `${sc.win.label}${extra ? ` — ${extra}` : ''}` });
const lost = (sc: Scenario, why: string) => ({ ok: false, word: 'LOST' as const, line: `${sc.win.label} — ${why.trim()}` });

/** Sponsors that can own a slot. The names match the pitch-side LED boards (scripts/make-ads.py) and
 *  /sponsors/zyrick.png; a tag with no badge file renders as a clean text chip. */
const SPONSORS: Record<string, SponsorTag> = {
  ZYRICK: { name: 'ZYRICK', tagline: 'Presents the challenge board', badge: '/sponsors/zyrick.png' },
  WIPPO: { name: 'WIPPO', tagline: 'Matchday sponsor' },
  STARKNET: { name: 'STARKNET', tagline: 'Official league sponsor' },
  ZAP: { name: 'ZAP', tagline: 'Play · Plan · Win' },
};
export const sponsorFor = (name: string): SponsorTag => SPONSORS[name] ?? { name, tagline: 'Matchday sponsor' };
/** Chip HTML shared by the board, the app and the report cards. Rendered small, never over the pitch. */
export function sponsorChip(sp?: SponsorTag): string {
  if (!sp) return '';
  const badge = sp.badge ? `<img src="${sp.badge}" alt="" draggable="false">` : '';
  return `<span class="sponsor-chip">${badge}<span class="sn">${sp.name}</span><span class="st">${sp.tagline}</span></span>`;
}
