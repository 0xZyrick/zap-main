import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { useGrid, V2_GRID, GRID } from './grid';
import { simulate, ai, random, fixed, dominance } from './sim';
import { createMatch, playTurn } from './engine';
import { chooseRead } from './ai';

// Guardrails: if a rules change brings back a dominant strategy or breaks the feel of a match, these fail.
describe('balance guardrails for the v1 slice (4-3-3, all stats 70)', () => {
  beforeAll(() => useGrid(V2_GRID)); afterAll(() => useGrid(V2_GRID));
  const N = 500;
  it('no read is dominated or duplicated for either side in the slice', () => { expect(dominance('4-3-3', { pace: 70, vision: 70, power: 70 })).toEqual([]); });
  it('the live grid has the intended Long and Split matchups, so nobody edits it by accident', () => {
    expect(GRID.LONG).toEqual({ PRESS: 'win', COVER: 'lose', DROP: 'lose' });
    expect(GRID.SPLIT.PRESS).toBe('win'); expect(GRID.SPLIT.COVER).toBe('lose');
  });
  it('AI vs AI scores a real-football amount and neither side has a built-in edge', () => {
    const a = simulate(N, ai, ai), goals = (a.goalsHome + a.goalsAway) / N; expect(goals).toBeGreaterThan(1.0); expect(goals).toBeLessThan(2.5);
    expect(Math.abs(a.homeWin - a.awayWin) / N).toBeLessThan(0.08); expect(a.draw / N).toBeLessThan(0.5);
  });
  it('no single defence wins: always PRESS or always COVER loses more often than it wins to the AI', () => {
    for (const d of ['PRESS', 'COVER'] as const) { const a = simulate(N, fixed(d), ai); expect(a.awayWin / N).toBeGreaterThan(0.5); }
  });
  it('no fixed attacking read beats the AI (the AI punishes habits)', () => {
    for (const r of ['DRIVE', 'WIDE', 'LONG', 'FINISH', 'SPLIT'] as const) { const a = simulate(N, fixed(r), ai); expect((a.homeWin - a.awayWin) / N).toBeLessThan(0.05); }
  });
  it('always playing LONG stays risky against an adaptive opponent', () => {
    const a = simulate(N, fixed('LONG'), ai);
    expect(a.homeWin).toBeLessThan(a.awayWin);
  });
  it('playing at random against the AI is close to even, so only reading it beats it', () => {
    const a = simulate(N, random, ai); expect(Math.abs(a.homeWin - a.awayWin) / N).toBeLessThan(0.1);
  });
  it('a match always ends: 14 turns, exactly one result, nothing throws, for 300 seeds', () => {
    for (let seed = 1; seed <= 300; seed++) { let s = createMatch(seed), n = 0; while (!s.finished) { s = playTurn(s, { home: chooseRead(s, 'home'), away: chooseRead(s, 'away') }).next; n++; } expect(n).toBe(14); }
  });
});
