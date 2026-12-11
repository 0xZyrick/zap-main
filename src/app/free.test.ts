import { describe, it, expect } from 'vitest';
import { FREE_MATCHES, REFILL_MS, clock, current, draw, left, refillIn, spend } from './free';

describe('free play', () => {
  const t0 = 1_800_000_000_000;
  it('draws two matches with four different clubs', () => {
    for (let i = 0; i < 50; i++) { const m = draw(); expect(m).toHaveLength(FREE_MATCHES); expect(new Set(m.flatMap(x => [x.you, x.opp])).size).toBe(4); }
  });
  it('starts the countdown at the first kick-off, not at first visit', () => {
    const s = current(null, t0);
    expect(left(s)).toBe(2); expect(refillIn(s, t0)).toBe(0);
    const a = spend(s, t0 + 1000), b = spend(a, t0 + 5000);
    expect(left(b)).toBe(0); expect(b.since).toBe(t0 + 1000); expect(refillIn(b, t0 + 1000)).toBe(REFILL_MS);
  });
  it('keeps the same clubs until it refills, then draws again', () => {
    const used = spend(spend(current(null, t0), t0), t0);
    expect(current(used, t0 + REFILL_MS - 1)).toEqual(used);
    const fresh = current(used, t0 + REFILL_MS);
    expect(left(fresh)).toBe(2); expect(fresh.scores).toEqual([]);
  });
  it('never waits longer than a day if the clock goes backwards', () => {
    const used = spend(current(null, t0), t0);
    expect(refillIn(current(used, t0 - 10 * REFILL_MS), t0 - 10 * REFILL_MS)).toBe(REFILL_MS);
  });
  it('prints hours, minutes, seconds', () => { expect(clock(REFILL_MS)).toBe('24:00:00'); expect(clock(61_000)).toBe('00:01:01'); });
});
