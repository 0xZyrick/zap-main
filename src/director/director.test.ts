import { describe, it, expect } from 'vitest';
import { build, SITUATION, SITUATIONS } from './director';
import { resolveAttack } from '../rules/attack';
import { ATTACK_READS } from '../rules/types';
import { resolveMidfield } from '../rules/midfield';
import { MID_READS } from '../rules/types';
import { lanePoint, type V2 } from './curve';

describe('director', () => {
  const pairs = MID_READS.flatMap(h => MID_READS.map(a => [h, a] as const));
  it('has a beat for every one of the 9 pairings, and the beat tone matches the rules', () => {
    for (const [h, a] of pairs) {
      const r = resolveMidfield(h, a, 0), t = build(r);
      expect(t.tone).toBe(t.beat.tone);
      expect(t.tone).toBe(r.winner === 'home' ? 'win' : r.winner === 'away' ? 'lose' : 'same');
    }
  });
  it('is deterministic: same result gives an identical timeline', () => {
    for (const [h, a] of pairs) { const r = resolveMidfield(h, a, 1); expect(JSON.stringify(build(r))).toBe(JSON.stringify(build(r))); }
  });
  it('phases run broadcast, freeze, commit, lock, reveal, consequence, reset', () => {
    const t = build(resolveMidfield('DRIVE', 'LONG', 0));
    expect(t.phases.map(p => p.name)).toEqual(['broadcast', 'freeze', 'commit', 'lock', 'reveal', 'consequence', 'reset']);
    expect(t.phases.find(p => p.name === 'commit')!.dur).toBe(10);
  });
  it('every beat: ball starts at the carrier, moves are ordered, shots start at 0, and fit the duration', () => {
    for (const [h, a] of pairs) {
      const b = build(resolveMidfield(h, a, 0)).beat;
      expect(b.shots[0].t).toBe(0);
      expect(b.ball[0].carry === 'C' || b.ball[0].fromActor === 'C').toBe(true);
      for (const m of b.moves) { expect(m.t1).toBeGreaterThan(m.t0); expect(m.t1).toBeLessThanOrEqual(b.dur); }
      for (const s of b.ball) expect(s.t1).toBeLessThanOrEqual(b.dur);
      expect(b.caption.length).toBeGreaterThan(5);
    }
  });
  it('a won pairing leaves the ball with your side; a lost one leaves it with theirs', () => {
    const holder = (h: string, a: string) => { const b = build(resolveMidfield(h as never, a as never, 0)).beat; const l = b.ball[b.ball.length - 1]; return l.carry ?? l.toActor; };
    expect(['C', 'A', 'B']).toContain(holder('DRIVE', 'LONG')); expect(['C', 'A', 'B']).toContain(holder('WIDE', 'DRIVE')); expect(['C', 'A', 'B']).toContain(holder('LONG', 'WIDE'));
    expect(['dC', 'dW', 'dL']).toContain(holder('LONG', 'DRIVE')); expect(['dC', 'dW', 'dL']).toContain(holder('DRIVE', 'WIDE')); expect(['dC', 'dW', 'dL']).toContain(holder('WIDE', 'LONG'));
  });
  it('lane curves start at the carrier and end at the lane target', () => {
    for (const r of MID_READS) { const pts = SITUATION.lanes[r].points as V2[]; expect(lanePoint(pts, 0)).toEqual(pts[0]); const e = lanePoint(pts, 1); expect(e[0]).toBeCloseTo(pts[pts.length - 1][0]); expect(e[1]).toBeCloseTo(pts[pts.length - 1][1]); }
  });
});

describe('director: attack and defend', () => {
  const pairs = ATTACK_READS.flatMap(a => ATTACK_READS.map(d => [a, d] as const));
  const states: [number, number][] = [[0, 0], [2, 1], [1, 1], [1, 0]];
  it('every pairing in every attack state has a beat, with the right tail for the outcome', () => {
    for (const [a, d] of pairs) for (const [pts, turns] of states) {
      const r = resolveAttack('home', a, d, pts, turns), t = build(r, 'attack');
      expect(t.outcome).toBe(r.outcome);
      if (r.outcome === 'GOAL') expect(t.beat.key.includes('+GOAL') || a === 'FINISH').toBe(true);
      if (r.outcome === 'FAILED') expect(t.beat.key.endsWith('+FAILED')).toBe(true);
      expect(t.beat.dur).toBeGreaterThan(1.5);
      for (const m of t.beat.moves) expect(m.t1).toBeLessThanOrEqual(t.beat.dur + 1e-9);
      for (const s of t.beat.ball) expect(s.t1).toBeLessThanOrEqual(t.beat.dur + 1e-9);
    }
  });
  it('attacker and defender see opposite tones for the same result', () => {
    for (const [a, d] of pairs) { const r = resolveAttack('home', a, d, 0, 0); expect(build(r, 'attack').tone).not.toBe(build(r, 'defend').tone); }
  });
  it('defend turns open from behind the defender and the commit camera is the reverse one', () => {
    const t = build(resolveAttack('away', 'SPLIT', 'FINISH', 0, 0), 'defend');
    expect(t.phases[1].shot).toBe('behind_defender'); expect(t.phases[2].shot).toBe('commit_defend');
    expect(t.beat.shots.some(s => s.shot === 'behind_carrier')).toBe(false);
  });
  it('a goal timeline ends with the ball in the net and deterministic output', () => {
    const r = resolveAttack('home', 'FINISH', 'SPLIT', 0, 0), t = build(r, 'attack'), last = t.beat.ball.filter(b => !b.carry).pop()!;
    expect(Math.abs(last.to![0])).toBeGreaterThan(52.5); expect(JSON.stringify(build(r, 'attack'))).toBe(JSON.stringify(t));
  });
  it('lanes start at the carrier', () => { for (const r of ATTACK_READS) expect(SITUATIONS.attack.lanes[r as 'FINISH'].points[0]).toEqual(SITUATIONS.attack.actors.C.at); });
});
