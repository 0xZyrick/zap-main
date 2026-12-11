import { chooseRead } from './ai';
import { createMatch, playTurn, readsFor, unit } from './engine';
import { GRID } from './grid';
import { availableReads } from './formations';
import type { CarrierRead, DefRead, FormationId, MatchState, Read, Side, Stats } from './types';

export type Strat = (s: MatchState, side: Side) => Read;
export const ai: Strat = chooseRead;
export const random: Strat = (s, side) => { const r = readsFor(s, side); return r[Math.floor(unit(s.seed, `rnd:${side}:${s.turn}`) * r.length)]; };
/** Fixed read whenever it is available, otherwise a random one. */
export const fixed = (read: Read): Strat => (s, side) => (readsFor(s, side).includes(read) ? read : random(s, side));

export interface Agg { matches: number; goalsHome: number; goalsAway: number; homeWin: number; draw: number; awayWin: number; turnsMid: number; turnsAtt: number; outcomes: Record<string, number>; goalsFromAttackTurns: number; readsUsed: Record<string, number> }
export function simulate(n: number, home: Strat, away: Strat, o: { home?: { formation?: FormationId; stats?: Partial<Stats> }; away?: { formation?: FormationId; stats?: Partial<Stats> } } = {}): Agg {
  const a: Agg = { matches: n, goalsHome: 0, goalsAway: 0, homeWin: 0, draw: 0, awayWin: 0, turnsMid: 0, turnsAtt: 0, outcomes: {}, goalsFromAttackTurns: 0, readsUsed: {} };
  for (let seed = 1; seed <= n; seed++) {
    let s = createMatch(seed, o);
    while (!s.finished) {
      const reads = { home: home(s, 'home'), away: away(s, 'away') }, { result, next } = playTurn(s, reads);
      if (result.phase === 'MIDFIELD') a.turnsMid++; else a.turnsAtt++;
      a.outcomes[result.outcome] = (a.outcomes[result.outcome] ?? 0) + 1; if (result.goal) a.goalsFromAttackTurns++;
      a.readsUsed[reads.home] = (a.readsUsed[reads.home] ?? 0) + 1; a.readsUsed[reads.away] = (a.readsUsed[reads.away] ?? 0) + 1;
      s = next;
    }
    a.goalsHome += s.score.home; a.goalsAway += s.score.away;
    if (s.score.home > s.score.away) a.homeWin++; else if (s.score.home < s.score.away) a.awayWin++; else a.draw++;
  }
  return a;
}

const RANK = { win: 2, neutral: 1, lose: 0 } as const;
/** A read is weakly dominated if another read is at least as good against every reply and better against one. */
export function dominance(f: FormationId, stats: Stats) {
  const av = availableReads(f, stats), out: string[] = [];
  const groups: [string, CarrierRead[]][] = [['midfield', av.mid], ['attack', av.att]];
  for (const [name, reads] of groups) for (const r of reads) for (const q of reads) if (r !== q) {
    const defs = av.def, ge = defs.every(d => RANK[GRID[q][d]] >= RANK[GRID[r][d]]), gt = defs.some(d => RANK[GRID[q][d]] > RANK[GRID[r][d]]);
    if (ge && gt) out.push(`${name}: ${q} is at least as good as ${r} against every defence (${r} is dominated)`);
  }
  for (const [name, reads] of groups) for (const d of av.def) for (const e of av.def) if (d !== e) {
    const ge = reads.every(r => RANK[GRID[r][e]] <= RANK[GRID[r][d]]), gt = reads.some(r => RANK[GRID[r][e]] < RANK[GRID[r][d]]);
    if (ge && gt) out.push(`${name}: defending with ${e} is at least as good as ${d} against every attack (${d} is dominated)`);
  }
  return out;
}
export const pct = (x: number, n: number) => `${((100 * x) / n).toFixed(1)}%`;
export function report(label: string, a: Agg): string {
  const t = a.turnsMid + a.turnsAtt, oc = Object.entries(a.outcomes).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${pct(v, t)}`).join(', ');
  return `${label}\n  goals/match  home ${(a.goalsHome / a.matches).toFixed(2)}  away ${(a.goalsAway / a.matches).toFixed(2)}  total ${((a.goalsHome + a.goalsAway) / a.matches).toFixed(2)}\n  result       home win ${pct(a.homeWin, a.matches)}  draw ${pct(a.draw, a.matches)}  away win ${pct(a.awayWin, a.matches)}\n  turns        midfield ${pct(a.turnsMid, t)}  attack ${pct(a.turnsAtt, t)}\n  outcomes     ${oc}`;
}
