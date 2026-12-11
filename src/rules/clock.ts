import { SETTINGS, type Settings } from './settings';
import type { MatchPlan } from './plan';
import type { MatchState } from './types';

/** Minutes this turn takes. Regular turns land the half exactly on 45 or 90; extra turns add stoppage time. */
export function clockAdvance(state: MatchState, plan: MatchPlan, weight: number, s: Settings = SETTINGS): number {
  const idx = state.half - 1;
  const end = s.match.halfMinutes * state.half;
  const j = plan.jitter[state.turn % plan.jitter.length];
  const w = weight * j;
  const remaining = plan.halfTurns[idx] - state.turnsInHalf; // regular turns left, this one included
  if (remaining >= 1 && state.clock < end) {
    const left = end - state.clock;
    if (remaining === 1) return left;
    return (left * w) / (w + (remaining - 1) * s.match.avgTurnWeight);
  }
  return w * 0.8; // overrun turn: stoppage time
}

export function displayClock(state: MatchState, plan: MatchPlan, s: Settings = SETTINGS): { minute: number; added: number } {
  const end = s.match.halfMinutes * state.half;
  if (state.clock <= end) return { minute: Math.floor(state.clock), added: 0 };
  const added = Math.min(Math.ceil(state.clock - end), plan.stoppage[state.half - 1]);
  return { minute: end, added };
}
