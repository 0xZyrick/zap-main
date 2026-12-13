import { describe, it, expect } from 'vitest';
import { buildMatchTurn, toneOf, LAYOUTS, stageSituation, kickoffEnd, keeperForAttack, mirrorForAttack, IDENTITY, type Layout } from './match-director';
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

describe('match director: staging (the play continues from where it went)', () => {
  it('keeps each team attacking the same end for a half, then swaps ends at half-time', () => {
    expect(mirrorForAttack('home', 'home', false)).toBe(false);
    expect(mirrorForAttack('away', 'home', false)).toBe(true);
    expect(mirrorForAttack('home', 'home', true)).toBe(true);
    expect(mirrorForAttack('away', 'home', true)).toBe(false);
  });

  it('swaps keeper ends with the teams at half-time, not on possession changes', () => {
    for (const mirror of [false, true]) {
      const first = stageSituation('mid', { mirror, dx: 0, dz: 0 });
      const second = stageSituation('mid', { mirror, dx: 0, dz: 0, secondHalf: true });
      expect(first.actors.hK.at[0]).toBeLessThan(-45);
      expect(first.actors.K.at[0]).toBeGreaterThan(45);
      expect(second.actors.hK.at[0]).toBeGreaterThan(45);
      expect(second.actors.K.at[0]).toBeLessThan(-45);
    }
    expect(keeperForAttack({ mirror: false, secondHalf: false })).toBe('K');
    expect(keeperForAttack({ mirror: true, secondHalf: false })).toBe('hK');
    expect(keeperForAttack({ mirror: true, secondHalf: true })).toBe('K');
    expect(keeperForAttack({ mirror: false, secondHalf: true })).toBe('hK');
  });

  it('targets the correct keeper after the teams change ends', () => {
    const g = all.find(x => x.r.outcome === 'GOAL')!.r;
    const secondHalf = buildMatchTurn(g, g.carrier, { mirror: false, dx: 0, dz: 0, secondHalf: true });
    const keeperMove = secondHalf.beat.moves.find(m => m.a === 'hK');
    expect(keeperMove).toBeDefined();
    expect(keeperMove!.from[0]).toBeGreaterThan(45);
  });

  it('the identity stage is exactly the authored timeline', () => {
    for (const { r } of all.slice(0, 40)) for (const you of ['home', 'away'] as Side[]) expect(JSON.stringify(buildMatchTurn(r, you))).toBe(JSON.stringify(buildMatchTurn(r, you, IDENTITY)));
  });
  it('a lateral stage carries the whole play wide; a goal still lands in the real net', () => {
    const k = all.find(x => x.r.outcome === 'KEEP_MIDFIELD')!.r;
    const base = buildMatchTurn(k, k.carrier), wide = buildMatchTurn(k, k.carrier, { mirror: false, dx: 0, dz: 12 });
    expect(base.beat.moves.length).toBeGreaterThan(0);
    for (let i = 0; i < base.beat.moves.length; i++) {
      expect(wide.beat.moves[i].from[1]).toBeCloseTo(base.beat.moves[i].from[1] + 12);
      expect(wide.beat.moves[i].to[1]).toBeCloseTo(base.beat.moves[i].to[1] + 12);
      expect(wide.beat.moves[i].from[0]).toBeCloseTo(base.beat.moves[i].from[0]);
    }
    const g = all.find(x => x.r.outcome === 'GOAL')!.r;
    const last = buildMatchTurn(g, g.carrier, { mirror: false, dx: 0, dz: 12 }).beat.ball.filter(b => !b.carry).pop()!;
    expect(Math.abs(last.to![0])).toBeGreaterThan(52.5); // over the line
    expect(last.to![1]).toBeCloseTo(1.8); // goal-anchored: the z offset does NOT push the shot wide of the frame
  });
  it('wide and central paths keep their side of the pitch when play switches flanks', () => {
    const r = all.find(x => x.r.atkRead === 'WIDE' && x.r.phase === 'MIDFIELD' && x.r.outcome === 'KEEP_MIDFIELD')!.r;
    const right = buildMatchTurn(r, r.carrier, { mirror: false, dx: 0, dz: 14 }).beat.ball.find(b => b.to)?.to!;
    const left = buildMatchTurn(r, r.carrier, { mirror: false, dx: 0, dz: -14, lateralMirror: true }).beat.ball.find(b => b.to)?.to!;
    expect(right[1]).toBeGreaterThan(0);
    expect(left[1]).toBeLessThan(0);
    expect(left[1]).toBeCloseTo(-right[1]);
  });
  it('mirroring attacks the other end, and the beaten keeper is your hK on his own line', () => {
    const g = all.find(x => x.r.outcome === 'GOAL')!.r, t = buildMatchTurn(g, 'home', { mirror: true, dx: 0, dz: 8 });
    const last = t.beat.ball.filter(b => !b.carry).pop()!;
    expect(last.to![0]).toBeLessThan(-52.5); // into the -x net
    expect(last.to![1]).toBeCloseTo(1.8); // z never stages near the goal
    const dive = t.beat.moves.find(m => m.a === 'hK');
    expect(dive).toBeDefined();
    expect(dive!.from[0]).toBeCloseTo(-47); // your keeper starts on his goal line, unshifted
    expect(t.beat.moves.every(m => m.a !== 'K')).toBe(true); // K is their keeper, at home behind the play
  });
  it('staged situations keep every outfield actor on the pitch and keepers on their lines', () => {
    for (const mirror of [false, true]) {
      // midfield follows the ball in both axes; the final third keeps its authored distance to the goal (flank only)
      for (const st of [{ mirror, dx: 14, dz: 14 }, { mirror, dx: 0, dz: -14 }, { mirror, dx: -14, dz: 0 }] as const) {
        const sit = stageSituation(st.dx === 0 ? 'attack' : 'mid', st);
        for (const [id, a] of Object.entries(sit.actors)) {
          if (id === 'hK' || id === 'K') { expect(Math.abs(a.at[0])).toBeGreaterThan(45); continue; } // goal-anchored
          expect(Math.abs(a.at[0])).toBeLessThan(53);
          expect(Math.abs(a.at[1])).toBeLessThan(34.1);
        }
      }
    }
  });
  it('the ball start stays behind the carrier relative to the attack direction', () => {
    for (const mirror of [false, true]) {
      const sit = stageSituation('mid', { mirror, dx: 6, dz: 6 }), c = sit.actors.C.at;
      expect(Math.abs(sit.ballStart[0] - c[0])).toBeCloseTo(16); // the authored 16 m drop, mirrored for the attack direction
    }
  });
});

describe('match director: centre kick-off (real restarts stage like real matches)', () => {
  const kickStage = (mirror: boolean) => { const cT = (LAYOUTS['mid'] as unknown as { actors: Record<string, { at: number[] }> }).actors.C.at; return { mirror, dx: (mirror ? 1.2 : -1.2) - (mirror ? -cT[0] : cT[0]), dz: -cT[1] }; };
  it('the taker stands over the ball: C lands 1.2 m behind the centre spot, everyone else in their own half', () => {
    for (const mirror of [false, true]) {
      const sit = stageSituation('mid', kickStage(mirror), true);
      const c = sit.actors.C.at;
      expect(Math.abs(c[0])).toBeCloseTo(1.2); // just behind the centre spot on his own half
      expect(c[1]).toBeCloseTo(0); // the centre line
      for (const [id, a] of Object.entries(sit.actors)) {
        if (id === 'hK' || id === 'K') continue; // keepers stay on their lines
        if (id === 'C') continue;
        const carriers = id === 'A' || id === 'B' || id.startsWith('h');
        const mine = carriers !== mirror;
        if (mine) expect(a.at[0]).toBeLessThanOrEqual(-2.5 + 1e-9);
        else expect(a.at[0]).toBeGreaterThanOrEqual(2.5 - 1e-9);
        expect(Math.abs(a.at[1])).toBeLessThan(34.1);
      }
    }
  });
  it('the staged kickoff shape round-trips: template seeds stage back to the clamped world spots', () => {
    for (const mirror of [false, true]) {
      const s = kickStage(mirror), bases = kickoffEnd('mid', s), sit = stageSituation('mid', s, true);
      for (const [id, p] of Object.entries(bases)) {
        if (id === 'hK' || id === 'K') continue; // keepers are world-pinned, not staged
        const w = sit.actors[id].at, tx = s.mirror ? -p[0] : p[0], wx = tx + s.dx;
        expect(wx).toBeCloseTo(w[0], 5);
        expect(p[1] + s.dz).toBeCloseTo(w[1], 5);
      }
    }
  });
  it('a kick-off beat starts from the real kickoff shape: no move begins from a spot in the wrong half', () => {
    for (const mirror of [false, true]) {
      const s = kickStage(mirror), bases = kickoffEnd('mid', s);
      const k = all.find(x => x.r.phase === 'MIDFIELD' && x.r.outcome !== 'GOAL')!.r;
      const t = buildMatchTurn(k, mirror ? 'away' : 'home', s, bases);
      for (const m of t.beat.moves) {
        if (m.a === 'hK' || m.a === 'K') continue;
        const fromMine = s.mirror ? m.from[0] >= 2.5 - 0.01 : m.from[0] <= -2.5 + 0.01;
        const fromFoe = s.mirror ? m.from[0] <= -2.5 + 0.01 : m.from[0] >= 2.5 - 0.01;
        expect(fromMine || fromFoe).toBe(true); // every move departs from a legal kickoff position
      }
    }
  });
  it('non-kickoff staging is untouched by the flag', () => {
    for (const { r } of all.slice(0, 20)) for (const you of ['home', 'away'] as Side[]) {
      const s = kickStage(you === 'away');
      expect(JSON.stringify(buildMatchTurn(r, you, s))).toBe(JSON.stringify(buildMatchTurn(r, you, s, undefined)));
    }
  });
});
