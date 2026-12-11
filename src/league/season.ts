/** One season: eight clubs, single round robin, 7 rounds, 28 fixtures. The three fixtures without you are simulated from their own seeds,
 *  so nothing you do changes them. */
import { createMatch, playTurn, unit } from '../rules2/engine';
import { ECOSYSTEMS, clubById, type LeagueClub } from '../data/ecosystems';
import { clubRead, teamOf } from './styles';

export const ROUNDS = ECOSYSTEMS.length - 1;
export interface Fixture { home: string; away: string }
export interface Score extends Fixture { hg: number; ag: number }
export interface Row { id: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number }

const shuffle = <T>(list: T[], seed: number, key: string): T[] => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(unit(seed, `${key}:${i}`) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Circle method on a shuffled club list, then shuffled round order: a different path every season. */
export function schedule(seed: number): Fixture[][] {
  const [fixed, ...rest] = shuffle(ECOSYSTEMS.map(e => e.id), seed, 'draw');
  const rounds = Array.from({ length: ROUNDS }, (_, r) => {
    const ring = [fixed, ...rest.slice(r), ...rest.slice(0, r)];
    return Array.from({ length: ring.length / 2 }, (_, i) => (r % 2 ? { home: ring[ring.length - 1 - i], away: ring[i] } : { home: ring[i], away: ring[ring.length - 1 - i] }));
  });
  return shuffle(rounds, seed, 'order');
}

export function simFixture(f: Fixture, seed: number): Score {
  const h = clubById(f.home), a = clubById(f.away);
  let s = createMatch(seed, { home: teamOf(h), away: teamOf(a) });
  while (!s.finished) s = playTurn(s, { home: clubRead(s, 'home', h), away: clubRead(s, 'away', a) }).next;
  return { ...f, hg: s.score.home, ag: s.score.away };
}
const fixtureSeed = (season: number, round: number, f: Fixture) => 1 + Math.floor(unit(season, `fx:${round}:${f.home}:${f.away}`) * 1e9);

export const yourFixture = (seed: number, round: number, you: string): Fixture => schedule(seed)[round].find(f => f.home === you || f.away === you)!;
export const opponentOf = (seed: number, round: number, you: string): LeagueClub => { const f = yourFixture(seed, round, you); return clubById(f.home === you ? f.away : f.home); };

/** All four scores of a round: yours as played, the other three simulated. */
export function playRound(seed: number, round: number, you: string, mine: { you: number; them: number }): Score[] {
  return schedule(seed)[round].map(f => {
    if (f.home === you) return { ...f, hg: mine.you, ag: mine.them };
    if (f.away === you) return { ...f, hg: mine.them, ag: mine.you };
    return simFixture(f, fixtureSeed(seed, round, f));
  });
}

/** 3 for a win, 1 for a draw. Level clubs are split by goal difference, goals scored, then name. */
export function table(rounds: Score[][]): Row[] {
  const rows = new Map<string, Row>(ECOSYSTEMS.map(e => [e.id, { id: e.id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  const add = (id: string, gf: number, ga: number) => { const r = rows.get(id)!; r.p++; r.gf += gf; r.ga += ga; if (gf > ga) { r.w++; r.pts += 3; } else if (gf === ga) { r.d++; r.pts++; } else r.l++; };
  for (const round of rounds) for (const s of round) { add(s.home, s.hg, s.ag); add(s.away, s.ag, s.hg); }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.id.localeCompare(b.id));
}
export const positionOf = (rows: Row[], id: string) => rows.findIndex(r => r.id === id) + 1;
export const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** One or two true sentences about the round just played. */
export function commentary(rounds: Score[][], you: string): string {
  const now = table(rounds), before = table(rounds.slice(0, -1)), pos = positionOf(now, you), was = rounds.length > 1 ? positionOf(before, you) : 0, left = ROUNDS - rounds.length;
  const name = (id: string) => clubById(id).name, leader = now[0];
  const move = !was ? `You open the season in ${ordinal(pos)}` : pos < was ? `You climb to ${ordinal(pos)}` : pos > was ? `You drop to ${ordinal(pos)}` : `You stay ${ordinal(pos)}`;
  const tail = left ? ` with ${left} ${left === 1 ? 'fixture' : 'fixtures'} remaining.` : ' as the season ends.';
  const rival = was ? now.slice(0, pos - 1).find(r => r.id !== you && positionOf(before, r.id) > was) : undefined;
  const other = rival ? `${name(rival.id)} moves above you. ` : leader.id !== you ? `${name(leader.id)} leads on ${leader.pts}. ` : '';
  return `${other}${move}${tail}`;
}
