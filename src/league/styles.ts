/** Club playing identities. Only the choice of read changes: the grid, the odds and the dice are the rules engine's, untouched. */
import { breakdown, readsFor, unit } from '../rules2/engine';
import { recent } from '../rules2/ai';
import { S2 } from '../rules2/settings';
import { other, type CarrierRead, type DefRead, type Group, type MatchState, type Read, type Side } from '../rules2/types';
import type { LeagueClub } from '../data/ecosystems';

const BOLD: Read[] = ['DRIVE', 'FINISH', 'PRESS', 'LONG'], SAFE: Read[] = ['WIDE', 'HOLD', 'COVER', 'DROP'];

/** Club weights, bent by the scoreline: trailing late means more risk, leading late means protecting it. */
export function weightsFor(state: MatchState, side: Side, club: LeagueClub): [Read, number][] {
  const diff = state.score[side] - state.score[other(side)], late = state.turn / state.totalTurns > 0.5;
  const boost = club.identity === 'Aggressive' ? 2.2 : 1.6, shield = club.identity === 'Defensive' ? 2.2 : 1.5;
  return readsFor(state, side).map(r => {
    let w = club.weights[r] ?? 1;
    if (late && diff < 0 && BOLD.includes(r)) w *= boost;
    if (late && diff > 0 && SAFE.includes(r)) w *= shield;
    return [r, w];
  });
}
/** Sometimes answers your recent habit (more often for adaptive clubs), otherwise plays its own game. Never sees your current pick. */
export function clubRead(state: MatchState, side: Side, club: LeagueClub): Read {
  const key = `club:${side}:${state.turn}`, carrying = state.possession === side;
  const group: Group = carrying ? 'DEFEND' : state.phase === 'MIDFIELD' ? 'MIDFIELD' : 'ATTACK';
  const counts = new Map<Read, number>(); recent(state, other(side), group).forEach(r => counts.set(r, (counts.get(r) ?? 0) + 1));
  const [predicted, top] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  if (predicted && unit(state.seed, `${key}:follow`) < Math.min(0.9, S2.ai.follow[Math.min(3, top)] * club.adapt)) {
    const score = (r: Read) => (carrying ? breakdown(state, r as CarrierRead, predicted as DefRead).chance : -breakdown(state, predicted as CarrierRead, r as DefRead).chance);
    const mine = readsFor(state, side), best = Math.max(...mine.map(score)), ties = mine.filter(r => score(r) === best);
    return ties[Math.floor(unit(state.seed, `${key}:tie`) * ties.length)];
  }
  const w = weightsFor(state, side, club); let x = unit(state.seed, `${key}:mix`) * w.reduce((a, [, v]) => a + v, 0);
  for (const [r, v] of w) if ((x -= v) < 0) return r;
  return w[w.length - 1][0];
}
export const teamOf = (c: LeagueClub) => ({ formation: c.formation, stats: { pace: c.strength, vision: c.strength, power: c.strength } });
