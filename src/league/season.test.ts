import { describe, expect, it } from 'vitest';
import { ECOSYSTEMS } from '../data/ecosystems';
import { ROUNDS, commentary, playRound, positionOf, schedule, table, type Score } from './season';

const season = (seed: number, you: string, res = { you: 1, them: 0 }) => Array.from({ length: ROUNDS }, (_, r) => playRound(seed, r, you, res));

describe('Starknet League', () => {
  it('has 7 rounds, 28 fixtures, every pair once', () => {
    for (const seed of [1, 7, 999]) {
      const s = schedule(seed), pairs = s.flat().map(f => [f.home, f.away].sort().join('-'));
      expect(s).toHaveLength(7); expect(pairs).toHaveLength(28); expect(new Set(pairs).size).toBe(28);
      for (const r of s) expect(new Set(r.flatMap(f => [f.home, f.away])).size).toBe(8);
    }
  });
  it('changes your path between seasons', () => { expect(schedule(1)).not.toEqual(schedule(2)); });
  it('keeps the other fixtures the same whatever you did', () => {
    const others = (rs: Score[][]) => rs.flat().filter(s => s.home !== 'avnu' && s.away !== 'avnu');
    expect(others(season(5, 'avnu', { you: 4, them: 0 }))).toEqual(others(season(5, 'avnu', { you: 0, them: 4 })));
  });
  it('builds a consistent table', () => {
    const t = table(season(11, 'ready'));
    expect(t.every(r => r.p === 7 && r.pts === r.w * 3 + r.d && r.w + r.d + r.l === 7)).toBe(true);
    expect(t.reduce((a, r) => a + r.gf, 0)).toBe(t.reduce((a, r) => a + r.ga, 0));
    expect(positionOf(t, 'ready')).toBe(1);
  });
  it('writes commentary that matches the table', () => { const rs = season(3, 'verse'); expect(commentary(rs.slice(0, 4), 'verse')).toContain('3 fixtures remaining'); });
  it('lets no AI club run away with it or never compete', () => {
    const titles = new Map<string, number>(ECOSYSTEMS.map(e => [e.id, 0])), N = 300;
    for (let seed = 1; seed <= N; seed++) { const rs = Array.from({ length: ROUNDS }, (_, r) => playRound(seed, r, 'none', { you: 0, them: 0 })); const w = table(rs)[0].id; titles.set(w, titles.get(w)! + 1); }
    for (const n of titles.values()) { expect(n / N).toBeGreaterThan(0.02); expect(n / N).toBeLessThan(0.4); }
  }, 60000);
});
