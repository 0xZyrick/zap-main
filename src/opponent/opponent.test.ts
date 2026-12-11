import { describe, expect, it } from 'vitest';
import { CLUBS, COUNTER, counterRead, pickOpponentRead } from './opponent';
import { buildMatchPlan, createMatch, resolveAttack, resolveMidfield, type AttackRead, type MatchState, type MidRead, type Read, type TurnRecord } from '../rules';

const club = CLUBS[0];
const base = (): MatchState => createMatch(buildMatchPlan(1, { turns: 20 }));
const midRec = (turn: number, home: MidRead, away: MidRead): TurnRecord => ({ turn, half: 1, minute: turn, added: 0, reads: { home, away }, result: resolveMidfield(home, away, 0) });
const atkRec = (turn: number, attacker: 'home' | 'away', a: AttackRead, d: AttackRead): TurnRecord => {
  const home = attacker === 'home' ? a : d; const away = attacker === 'home' ? d : a;
  return { turn, half: 1, minute: turn, added: 0, reads: { home, away }, result: resolveAttack(attacker, a, d, 0, 0) };
};
const withHistory = (history: TurnRecord[], over: Partial<MatchState> = {}): MatchState => ({ ...base(), history, turn: history.length, ...over });
const share = (n: number, f: (seed: number) => Read, target: Read) => { let c = 0; for (let s = 1; s <= n; s++) if (f(s) === target) c++; return c / n; };

describe('opponent', () => {
  it('is deterministic for the same club, seed and state', () => {
    const s = base();
    for (let seed = 1; seed < 50; seed++) expect(pickOpponentRead(club, seed, s, 'away')).toBe(pickOpponentRead(club, seed, s, 'away'));
  });

  it('follows its personality before turn 6', () => {
    const s = base();
    const f = (seed: number) => pickOpponentRead(club, seed, s, 'away');
    expect(share(6000, f, 'WIDE')).toBeGreaterThan(0.46);
    expect(share(6000, f, 'WIDE')).toBeLessThan(0.54);
    expect(share(6000, f, 'LONG')).toBeLessThan(0.21);
  });

  it('after 6 turns it leans toward countering the user\'s most frequent midfield read', () => {
    const h = Array.from({ length: 6 }, (_, i) => midRec(i, 'DRIVE', 'WIDE')); // user (home) always DRIVE
    const s = withHistory(h);
    expect(counterRead(s, 'away', 'mid')).toBe('WIDE'); // WIDE beats DRIVE
    const f = (seed: number) => pickOpponentRead(club, seed, s, 'away');
    expect(share(6000, f, 'WIDE')).toBeGreaterThan(0.62); // base 0.50 -> about 0.675
  });

  it('counter lean applies only from turn 6', () => {
    const h = Array.from({ length: 5 }, (_, i) => midRec(i, 'DRIVE', 'WIDE'));
    expect(counterRead(withHistory(h), 'away', 'mid')).toBeNull();
  });

  it('when defending it blocks the user\'s favourite attack read', () => {
    const h = [
      ...Array.from({ length: 4 }, (_, i) => midRec(i, 'DRIVE', 'LONG')),
      atkRec(4, 'home', 'FINISH', 'HOLD'), atkRec(5, 'home', 'FINISH', 'SPLIT'),
    ];
    const s = withHistory(h, { meter: 3, attack: { attacker: 'home', points: 0, turnsUsed: 0 } });
    expect(counterRead(s, 'away', 'defend')).toBe('FINISH');
  });

  it('when attacking it uses the read the user blocks least', () => {
    const h = [
      ...Array.from({ length: 3 }, (_, i) => midRec(i, 'DRIVE', 'LONG')),
      atkRec(3, 'away', 'SPLIT', 'FINISH'), atkRec(4, 'away', 'HOLD', 'FINISH'), atkRec(5, 'away', 'SPLIT', 'FINISH'),
    ];
    const s = withHistory(h, { meter: -3, attack: { attacker: 'away', points: 0, turnsUsed: 0 } });
    const c = counterRead(s, 'away', 'attack');
    expect(['SPLIT', 'HOLD']).toContain(c); // user never blocks these
    expect(c).toBe('SPLIT'); // tie goes to higher points
  });

  it('every club has a valid weight table', () => {
    for (const c of CLUBS) for (const t of [c.weights.midfield, c.weights.attack, c.weights.defend]) {
      expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    }
    expect(COUNTER.afterTurns).toBe(6);
  });
});
