import { describe, expect, it } from 'vitest';
import { createMatch, playTurn, readsFor } from '../rules2/engine';
import { changeAfter, revealModel } from './reveal';
import { goalDone, MATCH_GOALS, newGoals, trackGoals } from './goals';
import type { Read, Side, TurnResult } from '../rules2/types';

const turns = () => {
  const out: TurnResult[] = [];
  for (let seed = 1; seed <= 300; seed++) {
    let s = createMatch(seed), i = seed;
    while (!s.finished) {
      const pick = (side: Side): Read => { const r = readsFor(s, side); return r[(i = (i * 31 + 7) % 997) % r.length]; };
      const t = playTurn(s, { home: pick('home'), away: pick('away') }); out.push(t.result); s = t.next;
    }
  }
  return out;
};
const all = turns();

describe('reveal', () => {
  it('the meter agrees with the dice from either side of the ball', () => {
    for (const r of all) for (const side of ['home', 'away'] as Side[]) {
      const m = revealModel(r, side);
      if (Math.abs(m.mark - m.chance) > 1) expect(m.mark < m.chance).toBe(m.made);
      expect(m.made).toBe(r.carrier === side ? r.passed : !r.passed);
    }
  });
  it('can win the card clash and still miss, and lose it and still hold on', () => {
    const m = all.map(r => revealModel(r, 'home'));
    expect(m.some(x => x.clash === 'you' && !x.made)).toBe(true);
    expect(m.some(x => x.clash === 'them' && x.made)).toBe(true);
  });
  it('blurs only when the same side plays on', () => {
    for (const r of all) {
      const c = changeAfter(r, r.halfTime ? 'away' : r.nextPossession, 'home');
      expect(c.kind === 'blur').toBe(!r.goal && !r.halfTime && r.nextPossession === r.carrier);
    }
  });
});

describe('match goals', () => {
  it('picks three distinct goals deterministically and varies them between matches', () => {
    const first = newGoals(1), same = newGoals(1);
    expect(first.goals).toHaveLength(3);
    expect(new Set(first.goals.map(g => g.id)).size).toBe(3);
    expect(first.goals.map(g => g.id)).toEqual(same.goals.map(g => g.id));
    const combinations = new Set(Array.from({ length: 20 }, (_, seed) => newGoals(seed).goals.map(g => g.id).sort().join(',')));
    expect(combinations.size).toBeGreaterThan(1);
    expect(first.goals.every(g => MATCH_GOALS.some(pool => pool.id === g.id))).toBe(true);
  });

  it('tracks a selected objective and completes it once its target is reached', () => {
    let s = newGoals(7);
    const goal = s.goals[0], event = all.find(r => goal.counts(r, 'home'));
    expect(event).toBeDefined();
    for (let i = 0; i < goal.need; i++) {
      const t = trackGoals(s, event!, 'home');
      expect(t.done.includes(goal.id)).toBe(i === goal.need - 1);
      s = t.state;
    }
    expect(goalDone(s, goal.id)).toBe(true);
  });
});
