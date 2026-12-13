/** Three match goals, selected per match and ticked off as the moments that earn them happen. */
import { unit } from '../rules2/engine';
import type { Side, TurnResult } from '../rules2/types';

export interface MatchGoal { id: string; label: string; need: number; counts: (r: TurnResult, you: Side) => boolean }
const keep = (r: TurnResult) => ['KEEP_MIDFIELD', 'HOLD_ADVANTAGE', 'SURVIVED'].includes(r.outcome);
export const MATCH_GOALS = [
  { id: 'steal', label: 'Win the ball 5 times', need: 5, counts: (r, you) => r.carrier !== you && r.outcome === 'TURNOVER' },
  { id: 'score', label: 'Score a goal', need: 1, counts: (r, you) => r.carrier === you && r.goal },
  { id: 'box', label: 'Break into their box 3 times', need: 3, counts: (r, you) => r.carrier === you && r.outcome === 'ADVANCE' },
  { id: 'long', label: 'Play over the press twice', need: 2, counts: (r, you) => r.carrier === you && r.phase === 'MIDFIELD' && r.atkRead === 'LONG' && r.defRead === 'PRESS' && r.outcome === 'ADVANCE' },
  { id: 'wide', label: 'Create 2 wide advances', need: 2, counts: (r, you) => r.carrier === you && r.phase === 'MIDFIELD' && r.atkRead === 'WIDE' && r.outcome === 'ADVANCE' },
  { id: 'keep', label: 'Keep possession 4 times', need: 4, counts: (r, you) => r.carrier === you && keep(r) },
] satisfies readonly MatchGoal[];
export type GoalId = (typeof MATCH_GOALS)[number]['id'];
export interface GoalState { goals: MatchGoal[]; count: Record<GoalId, number> }

/** Selects three distinct objectives deterministically, so a replay of the same match keeps its goals. */
export function newGoals(seed: number): GoalState {
  const goals = [...MATCH_GOALS]
    .sort((a, b) => unit(seed, `match-goal:${a.id}`) - unit(seed, `match-goal:${b.id}`))
    .slice(0, 3);
  return { goals, count: Object.fromEntries(MATCH_GOALS.map(g => [g.id, 0])) as Record<GoalId, number> };
}

/** Returns the new state and the goals this turn completed. */
export function trackGoals(s: GoalState, r: TurnResult, you: Side): { state: GoalState; done: GoalId[] } {
  const count = { ...s.count };
  for (const goal of s.goals) if (goal.counts(r, you)) count[goal.id] += 1;
  const done = s.goals.filter(g => s.count[g.id] < g.need && count[g.id] >= g.need).map(g => g.id);
  return { state: { goals: s.goals, count }, done };
}
export const goalDone = (s: GoalState, id: GoalId): boolean => {
  const goal = s.goals.find(g => g.id === id);
  return !!goal && s.count[id] >= goal.need;
};
