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
    const dailySlugs = Array.from({ length: SCENARIOS.length }, (_, day) => dailyScenario(new Date(2026, 0, day + 1)).slug);
    expect(new Set(dailySlugs).size).toBe(SCENARIOS.length);
  });

  it('has eight distinct, short scenarios with stable slugs', () => {
    expect(SCENARIOS).toHaveLength(8);
    expect(new Set(SCENARIOS.map(s => s.slug)).size).toBe(SCENARIOS.length);
    expect(SCENARIOS.every(s => s.turns >= 3 && s.turns <= 6)).toBe(true);
  });

  it('judges a challenge from the final score', () => {
    expect(judge(SCENARIOS[0], { you: 2, them: 1 }).ok).toBe(true);
    expect(judge(SCENARIOS[2], { you: 1, them: 1 }).ok).toBe(true);
    expect(judge(SCENARIOS[3], { you: 1, them: 2 }).ok).toBe(false);
    expect(judge(bySlug('over-the-top')!, { you: 1, them: 0 }).ok).toBe(true);
    expect(judge(bySlug('late-equaliser')!, { you: 1, them: 1 }).ok).toBe(true);
    expect(judge(bySlug('protect-the-lead')!, { you: 2, them: 1 }).ok).toBe(true);
    expect(judge(bySlug('find-the-winner')!, { you: 1, them: 1 }).ok).toBe(false);
  });
});
