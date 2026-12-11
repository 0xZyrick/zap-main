import { describe, expect, it } from 'vitest';
import {
  ATTACK_READS, MID_READS, buildMatchPlan, createMatch, currentPhase, lastReads, legalReads,
  mulberry32, playTurn, safeRead, startSecondHalf, displayClock, SETTINGS,
  type AttackRead, type MatchState, type MidRead, type Read,
} from './index';

const plan20 = buildMatchPlan(1, { turns: 20 });
const live = (over: Partial<MatchState> = {}): MatchState => ({ ...createMatch(plan20), ...over });
const inAttack = (attacker: 'home' | 'away', over: Partial<MatchState> = {}): MatchState =>
  live({ meter: attacker === 'home' ? 3 : -3, attack: { attacker, points: 0, turnsUsed: 0 }, possession: attacker, ...over });

describe('midfield: every read pairing', () => {
  // [home, away, winner, gain]
  const table: [MidRead, MidRead, 'home' | 'away' | null, number][] = [
    ['DRIVE', 'DRIVE', null, 0], ['WIDE', 'WIDE', null, 0], ['LONG', 'LONG', null, 0],
    ['DRIVE', 'LONG', 'home', 3], ['WIDE', 'DRIVE', 'home', 1], ['LONG', 'WIDE', 'home', 2],
    ['LONG', 'DRIVE', 'away', 3], ['DRIVE', 'WIDE', 'away', 1], ['WIDE', 'LONG', 'away', 2],
  ];
  for (const [h, a, winner, gain] of table) {
    it(`${h} vs ${a} -> ${winner ?? 'no movement'}`, () => {
      const { state, result } = playTurn(live(), plan20, { home: h, away: a });
      expect(result.phase).toBe('MIDFIELD');
      if (result.phase !== 'MIDFIELD') return;
      expect(result.winner).toBe(winner);
      expect(result.gain).toBe(gain);
      const dir = winner === 'home' ? 1 : winner === 'away' ? -1 : 0;
      expect(state.meter).toBe(dir * gain);
    });
  }

  it('same read on both sides moves nothing, from any meter', () => {
    for (const m of [-2, -1, 0, 1, 2]) for (const r of MID_READS) {
      expect(playTurn(live({ meter: m }), plan20, { home: r, away: r }).state.meter).toBe(m);
    }
  });

  it('meter clamps at +3 and -3 and a winning side enters attack', () => {
    const up = playTurn(live({ meter: 2 }), plan20, { home: 'DRIVE', away: 'LONG' });
    expect(up.state.meter).toBe(3);
    expect(up.state.attack?.attacker).toBe('home');
    expect(up.events).toContain('ENTERED_ATTACK');
    const down = playTurn(live({ meter: -2 }), plan20, { home: 'WIDE', away: 'LONG' });
    expect(down.state.meter).toBe(-3);
    expect(down.state.attack?.attacker).toBe('away');
  });

  it('a one-point win from 2 reaches 3 and starts an attack', () => {
    const r = playTurn(live({ meter: 2 }), plan20, { home: 'WIDE', away: 'DRIVE' });
    expect(r.state.meter).toBe(3);
    expect(currentPhase(r.state)).toBe('ATTACK');
  });
});

describe('attack: every read pairing', () => {
  const pts: Record<AttackRead, number> = { FINISH: 3, SPLIT: 2, HOLD: 1 };
  for (const a of ATTACK_READS) for (const d of ATTACK_READS) {
    it(`attacker ${a} vs defender ${d}`, () => {
      const { state, result, events } = playTurn(inAttack('home'), plan20, { home: a, away: d });
      if (result.phase !== 'ATTACK') throw new Error('expected attack');
      if (a === d) {
        expect(result.stopped).toBe(true);
        expect(result.outcome).toBe('STOPPED');
        expect(result.pointsGained).toBe(0);
        expect(events).toContain('ATTACK_STOPPED');
        expect(state.meter).toBe(0);
        expect(state.attack).toBeNull();
        expect(state.possession).toBe('away');
      } else {
        expect(result.stopped).toBe(false);
        expect(result.pointsGained).toBe(pts[a]);
        if (a === 'FINISH') {
          expect(result.outcome).toBe('GOAL');
          expect(state.score.home).toBe(1);
        } else {
          expect(result.outcome).toBe('CONTINUES');
          expect(state.attack?.points).toBe(pts[a]);
          expect(state.meter).toBe(3);
        }
      }
    });
  }

  it('an away attacker uses the away read as the attack', () => {
    const { result } = playTurn(inAttack('away'), plan20, { home: 'HOLD', away: 'FINISH' });
    if (result.phase !== 'ATTACK') throw new Error();
    expect(result.attacker).toBe('away');
    expect(result.outcome).toBe('GOAL');
  });

  it('SPLIT then HOLD makes 3 points and scores on turn two', () => {
    const t1 = playTurn(inAttack('home'), plan20, { home: 'SPLIT', away: 'HOLD' });
    expect(t1.state.attack?.points).toBe(2);
    const t2 = playTurn(t1.state, plan20, { home: 'HOLD', away: 'FINISH' });
    expect(t2.events).toContain('GOAL');
    expect(t2.state.score).toEqual({ home: 1, away: 0 });
  });

  it('a block on turn two ends the attack with no goal', () => {
    const t1 = playTurn(inAttack('home'), plan20, { home: 'SPLIT', away: 'HOLD' });
    const t2 = playTurn(t1.state, plan20, { home: 'SPLIT', away: 'SPLIT' });
    expect(t2.events).toContain('ATTACK_STOPPED');
    expect(t2.state.score.home).toBe(0);
    expect(t2.state.meter).toBe(0);
  });

  it('two turns without reaching 3 points fails the attack', () => {
    const t1 = playTurn(inAttack('home'), plan20, { home: 'HOLD', away: 'FINISH' });
    const t2 = playTurn(t1.state, plan20, { home: 'HOLD', away: 'SPLIT' });
    expect(t2.events).toContain('ATTACK_FAILED');
    expect(t2.state.attack).toBeNull();
    expect(t2.state.meter).toBe(0);
    expect(t2.state.score.home).toBe(0);
  });

  it('SPLIT twice scores (4 points)', () => {
    const t1 = playTurn(inAttack('home'), plan20, { home: 'SPLIT', away: 'HOLD' });
    const t2 = playTurn(t1.state, plan20, { home: 'SPLIT', away: 'FINISH' });
    expect(t2.events).toContain('GOAL');
  });
});

describe('goals, meter reset and kick-offs', () => {
  it('after a goal the meter is 0 and the conceding side has the ball', () => {
    const { state } = playTurn(inAttack('home'), plan20, { home: 'FINISH', away: 'HOLD' });
    expect(state.meter).toBe(0);
    expect(state.possession).toBe('away');
    expect(state.score).toEqual({ home: 1, away: 0 });
  });

  it('home kicks off first half, away kicks off second half', () => {
    const s = createMatch(plan20);
    expect(s.possession).toBe('home');
    const ht = { ...s, status: 'HALF_TIME' as const, meter: 2, clock: 45 };
    const second = startSecondHalf(ht);
    expect(second.half).toBe(2);
    expect(second.possession).toBe('away');
    expect(second.meter).toBe(0);
    expect(second.status).toBe('LIVE');
    expect(second.clock).toBe(45);
  });

  it('at a 0 meter possession follows the last read won', () => {
    const s = playTurn(live({ meter: 1 }), plan20, { home: 'LONG', away: 'DRIVE' }); // away wins 3 -> meter -2
    expect(s.state.meter).toBe(-2);
    expect(s.state.possession).toBe('away');
    const back = playTurn(s.state, plan20, { home: 'WIDE', away: 'WIDE' });
    expect(back.state.possession).toBe('away');
  });
});

describe('guards and helpers', () => {
  it('rejects illegal reads for the phase', () => {
    expect(() => playTurn(live(), plan20, { home: 'FINISH', away: 'DRIVE' })).toThrow();
    expect(() => playTurn(inAttack('home'), plan20, { home: 'DRIVE', away: 'HOLD' })).toThrow();
  });
  it('rejects a turn after full time', () => {
    expect(() => playTurn(live({ status: 'FULL_TIME' }), plan20, { home: 'WIDE', away: 'WIDE' })).toThrow();
  });
  it('safe read is WIDE in midfield and HOLD in attack', () => {
    expect(safeRead(live())).toBe('WIDE');
    expect(safeRead(inAttack('home'))).toBe('HOLD');
  });
  it('legal reads follow the phase', () => {
    expect(legalReads(live())).toEqual(MID_READS);
    expect(legalReads(inAttack('away'))).toEqual(ATTACK_READS);
  });
  it('lastReads returns the last 3 reads, oldest first', () => {
    let s = live();
    const seq: MidRead[] = ['WIDE', 'WIDE', 'LONG', 'LONG'];
    for (const r of seq) s = playTurn(s, plan20, { home: r, away: r }).state; // same read, no movement
    expect(lastReads(s, 'home', 3)).toEqual(['WIDE', 'LONG', 'LONG']);
  });
});

describe('plan and clock', () => {
  it('turn count is 20 to 25 and deterministic per seed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const p = buildMatchPlan(seed);
      expect(p.totalTurns).toBeGreaterThanOrEqual(20);
      expect(p.totalTurns).toBeLessThanOrEqual(25);
      expect(buildMatchPlan(seed)).toEqual(p);
    }
  });
  it('all turn counts from 20 to 25 occur across seeds', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 300; seed++) seen.add(buildMatchPlan(seed).totalTurns);
    expect([...seen].sort()).toEqual([20, 21, 22, 23, 24, 25]);
  });
  it('minute display never passes the half plus its stoppage', () => {
    const p = buildMatchPlan(7, { turns: 20 });
    const d = displayClock({ ...createMatch(p), clock: 47.4 }, p);
    expect(d.minute).toBe(45);
    expect(d.added).toBeLessThanOrEqual(p.stoppage[0]);
  });
});

// scripted choices from a seeded stream, separate from the plan RNG
function playFull(seed: number, turns?: number) {
  const plan = buildMatchPlan(seed, turns ? { turns } : {});
  const rng = mulberry32(seed * 7919 + 13);
  let s = createMatch(plan);
  let halfTimes = 0;
  let guard = 0;
  while (s.status !== 'FULL_TIME') {
    if (s.status === 'HALF_TIME') { halfTimes++; s = startSecondHalf(s); continue; }
    const list = legalReads(s) as readonly Read[];
    const pick = () => list[Math.floor(rng() * list.length)];
    const prevClock = s.clock;
    s = playTurn(s, plan, { home: pick(), away: pick() }).state;
    expect(s.clock).toBeGreaterThanOrEqual(prevClock);
    expect(Math.abs(s.meter)).toBeLessThanOrEqual(3);
    expect(s.score.home).toBeGreaterThanOrEqual(0);
    if (++guard > 80) throw new Error('match did not end');
  }
  return { plan, s, halfTimes };
}

describe('full matches', () => {
  it('a full 20-turn match runs to full time with one half-time', () => {
    const { s, halfTimes } = playFull(42, 20);
    expect(s.status).toBe('FULL_TIME');
    expect(halfTimes).toBe(1);
    expect(s.turn).toBeGreaterThanOrEqual(20);
    expect(s.turn).toBeLessThanOrEqual(24);
    expect(s.clock).toBeGreaterThanOrEqual(90);
    expect(s.clock).toBeLessThanOrEqual(90 + SETTINGS.match.stoppage.secondHalfMax);
    expect(s.history).toHaveLength(s.turn);
  });

  it('same plan and same reads give the identical match', () => {
    const a = playFull(99, 20).s;
    const b = playFull(99, 20).s;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('300 random matches always finish within the turn bound and keep the invariants', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { plan, s, halfTimes } = playFull(seed);
      expect(halfTimes).toBe(1);
      expect(s.turn).toBeGreaterThanOrEqual(plan.totalTurns);
      expect(s.turn).toBeLessThanOrEqual(plan.totalTurns + 4);
    }
  });
});
