import { describe, it, expect } from 'vitest';
import { buildMatchTurn, toneOf, LAYOUTS } from './match-director';
import { createMatch, playTurn } from '../rules2/engine';
import { chooseRead } from '../rules2/ai';
import type { TurnResult, Outcome, Side } from '../rules2/types';

// Every result the rules can actually produce, gathered from many seeded matches (with the hidden reads unlocked so HOLD and DROP appear too).
function reachable(): { r: TurnResult }[] {
  const out: { r: TurnResult }[] = [], seen = new Set<string>();
  for (let seed = 1; seed <= 400; seed++) {
    let s = createMatch(seed, seed % 2 ? {} : { home: { formation: '4-3-3', stats: { vision: 80 } }, away: { formation: '4-5-1', stats: { pace: 80 } } });
    while (!s.finished) { const reads = { home: chooseRead(s, 'home'), away: chooseRead(s, 'away') }, p = playTurn(s, reads); const k = `${p.result.atkRead}|${p.result.defRead}|${p.result.outcome}`; if (!seen.has(k)) { seen.add(k); out.push({ r: p.result }); } s = p.next; }
  }
  return out;
}
const all = reachable();

describe('match director (rules v2 -> shot list)', () => {
  it('covers a wide spread of results', () => { expect(all.length).toBeGreaterThan(30); });
  it('every reachable (read, read, outcome) builds a valid timeline from both sides of the ball', () => {
    for (const { r } of all) for (const you of ['home', 'away'] as Side[]) {
      const t = buildMatchTurn(r, you), b = t.beat, ids = Object.keys((LAYOUTS as any)[t.layout].actors);
      expect(b.shots[0].t).toBe(0); expect(b.dur).toBeGreaterThan(1.8); expect(b.stampAt).toBeLessThan(b.dur); expect(b.caption.length).toBeGreaterThan(8);
      for (const m of b.moves) { expect(ids).toContain(m.a); expect(m.t1).toBeGreaterThan(m.t0); expect(m.t1).toBeLessThanOrEqual(b.dur + 1e-9); }
      for (const s of b.ball) expect(s.t1).toBeLessThanOrEqual(b.dur + 1e-9);
      expect(b.ball[0].carry === 'C' || b.ball[0].fromActor === 'C').toBe(true);
      for (const s of b.ball) for (const a of [s.carry, s.fromActor, s.toActor]) if (a) expect(ids).toContain(a);
    }
  });
  it('layout follows the phase, camera follows who has the ball', () => {
    for (const { r } of all) {
      const mine = buildMatchTurn(r, r.carrier), theirs = buildMatchTurn(r, r.carrier === 'home' ? 'away' : 'home');
      expect(mine.layout).toBe(r.phase === 'MIDFIELD' ? 'mid' : 'attack'); expect(mine.youCarry).toBe(true); expect(theirs.youCarry).toBe(false);
      expect(mine.phases[2].shot).toBe('commit_creep'); expect(theirs.phases[2].shot).toBe('commit_defend2');
      expect(theirs.beat.shots.some(s => s.shot === 'behind_carrier')).toBe(false);
      expect(mine.reads.you).toBe(r.atkRead); expect(theirs.reads.you).toBe(r.defRead);
    }
  });
  it('tone is opposite for the two sides on a clear result, and a blocked win is a win for the defender', () => {
    for (const o of ['GOAL', 'ADVANCE', 'HOLD_ADVANTAGE', 'TURNOVER'] as Outcome[]) expect(toneOf(o, true)).not.toBe(toneOf(o, false));
    expect(toneOf('BLOCKED', true)).toBe('same'); expect(toneOf('BLOCKED', false)).toBe('win'); expect(toneOf('GOAL', false)).toBe('lose'); expect(toneOf('TURNOVER', false)).toBe('win');
  });
  it('a goal ends with the ball in the net; a turnover ends with the ball held by a defender', () => {
    const g = all.find(x => x.r.outcome === 'GOAL')!, gb = buildMatchTurn(g.r, g.r.carrier).beat.ball.filter(b => !b.carry).pop()!; expect(Math.abs(gb.to![0])).toBeGreaterThan(52.5);
    const t = all.find(x => x.r.outcome === 'TURNOVER')!, tb = buildMatchTurn(t.r, t.r.carrier).beat.ball.pop()!; expect(['dC', 'dW', 'dL']).toContain(tb.carry);
  });
  it('is pure: the same result gives the same timeline', () => { for (const { r } of all.slice(0, 30)) expect(JSON.stringify(buildMatchTurn(r, 'home'))).toBe(JSON.stringify(buildMatchTurn(r, 'home'))); });
});
