import { describe, expect, it } from 'vitest';
import { SCENARIOS, bySlug, dailyIndex, dailyScenario, judge } from './scenarios';

describe('challenge scenarios', () => {
  it('finds scenarios by their stable slug', () => {
    expect(bySlug('counter-attack')).toBe(SCENARIOS[0]);
    expect(bySlug('missing')).toBeNull();
  });

  it('keeps the daily scenario inside the scenario list', () => {
    expect(dailyIndex(new Date(2026, 0, 1))).toBeGreaterThanOrEqual(0);
    expect(SCENARIOS).toContain(dailyScenario(new Date(2026, 0, 1)));
  });

  it('judges a challenge from the final score', () => {
    expect(judge(SCENARIOS[0], { you: 2, them: 1 }).ok).toBe(true);
    expect(judge(SCENARIOS[2], { you: 1, them: 1 }).ok).toBe(true);
    expect(judge(SCENARIOS[3], { you: 1, them: 2 }).ok).toBe(false);
  });
});
