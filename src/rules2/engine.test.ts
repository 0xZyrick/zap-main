import { describe, it, expect } from 'vitest';
import { PDF_GRID as GRID, V2_GRID, zoneMod } from './grid';
import { availableReads, FORMATIONS } from './formations';
import { createMatch, breakdown, resolveTurn, playTurn, readsFor, safeRead, clockPlan, minuteOf, stoppageOf } from './engine';
import { chooseRead } from './ai';
import { MID_READS, ATT_READS, DEF_READS, type CarrierRead, type DefRead, type MatchState, type Read, type Stats } from './types';

const st = (p: Partial<Stats>): Stats => ({ pace: 70, vision: 70, power: 70, ...p });
const withTeam = (s: MatchState, side: 'home' | 'away', t: Partial<MatchState['teams']['home']>): MatchState => ({ ...s, teams: { ...s.teams, [side]: { ...s.teams[side], ...t } } });
const attackState = (o: Partial<MatchState> = {}): MatchState => ({ ...createMatch(1, { home: { stats: { vision: 80 } }, away: { formation: '4-5-1', stats: { pace: 80 } } }), phase: 'ATTACK', ...o });

describe('grid and zones (PDF sections 5 and 6)', () => {
  it('PDF_GRID matches every cell of the printed grid', () => {
    const want: Record<string, string> = { DRIVE: 'lose,win,win', WIDE: 'win,lose,neutral', LONG: 'neutral,win,lose', FINISH: 'lose,win,win', SPLIT: 'lose,win,lose', HOLD: 'lose,win,neutral' };
    for (const [r, v] of Object.entries(want)) expect(DEF_READS.map(d => GRID[r as CarrierRead][d]).join(',')).toBe(v);
  });
  it('Long beats Press and loses to Cover and Drop', () => {
    expect(V2_GRID.LONG).toEqual({ PRESS: 'win', COVER: 'lose', DROP: 'lose' });
  });
  it('zone modifiers: left wing, centre and right wing exactly as printed, on the attacker only', () => {
    const all: CarrierRead[] = [...MID_READS, ...ATT_READS];
    const sum = (z: 'LEFT' | 'CENTER' | 'RIGHT') => all.map(r => `${r}:${zoneMod(z, r)}`).filter(x => !x.endsWith(':0')).join(' ');
    expect(sum('LEFT')).toBe('DRIVE:10 WIDE:10 FINISH:-10 SPLIT:10 HOLD:-10');
    expect(sum('CENTER')).toBe('LONG:10 FINISH:10'); expect(sum('RIGHT')).toBe('WIDE:10 HOLD:10');
  });
});

describe('success chance formula (PDF section 6 worked examples)', () => {
  it('in the centre FINISH gets +10 from the zone, so the same example hits the 95 cap', () => {
    let s = withTeam(attackState(), 'home', { stats: st({ power: 90 }), momentum: 2, fatigue: 10 }); s = withTeam(s, 'away', { stats: st({ vision: 50 }) });
    expect(breakdown(s, 'FINISH', 'COVER').chance).toBe(95);
  });
  it('FINISH (Power 90) vs COVER (Vision 50), momentum +2, fatigue 10 -> exactly 91 in a zone with no FINISH modifier (right wing)', () => {
    let s = withTeam(attackState({ zone: 'RIGHT' }), 'home', { stats: st({ power: 90 }), momentum: 2, fatigue: 10 }); s = withTeam(s, 'away', { stats: st({ vision: 50 }) });
    expect(breakdown(s, 'FINISH', 'COVER').chance).toBeCloseTo(91, 5);
  });
  it('SPLIT vs DROP, Pace 90 vs Power 40 -> 55;  FINISH vs PRESS, Power 90 vs Pace 50 -> 50;  momentum +3 -> 36', () => {
    let s = withTeam(attackState({ zone: 'RIGHT' }), 'home', { stats: st({ pace: 90, power: 90 }) }); s = withTeam(s, 'away', { stats: st({ power: 40, pace: 50 }) });
    expect(breakdown(s, 'SPLIT', 'DROP').chance).toBeCloseTo(55, 5); expect(breakdown(s, 'FINISH', 'PRESS').chance).toBeCloseTo(50, 5);
    expect(breakdown(withTeam(withTeam(attackState({ zone: 'RIGHT' }), 'away', { stats: st({}) }), 'home', { momentum: 3 }), 'FINISH', 'PRESS').chance).toBeCloseTo(36, 5);
  });
  it('is capped between 5% and 95%', () => {
    let s = withTeam(attackState({ zone: 'RIGHT' }), 'home', { stats: st({ power: 100 }), momentum: 5 }); s = withTeam(s, 'away', { stats: st({ pace: 10 }) });
    expect(breakdown(s, 'FINISH', 'COVER').chance).toBe(95);
    let w = withTeam(attackState({ zone: 'RIGHT' }), 'home', { stats: st({ power: 0 }), momentum: -5, fatigue: 100 }); w = withTeam(w, 'away', { stats: st({ pace: 100 }) });
    expect(breakdown(w, 'FINISH', 'PRESS').chance).toBe(5);
  });
  it('fatigue and momentum are the attacker\'s own', () => {
    const s = withTeam(attackState({ zone: 'RIGHT' }), 'away', { momentum: 5, fatigue: 100 });
    expect(breakdown(s, 'FINISH', 'COVER').chance).toBe(70);
  });
});

describe('roll outcomes and momentum (PDF section 6 tables)', () => {
  const run = (s: MatchState, a: Read, d: Read, roll: number) => resolveTurn(s, { home: a, away: d } as never, { roll });
  const mid = createMatch(3);
  it('win + pass in midfield enters attack; win + fail loses the ball to the opponent (no momentum change)', () => {
    let r = run(mid, 'DRIVE', 'COVER', 0); expect(r.outcome).toBe('ADVANCE'); expect(r.nextPhase).toBe('ATTACK'); expect(r.nextPossession).toBe('home'); expect(r.momentumDelta).toEqual({ home: 2, away: -2 });
    r = run(mid, 'DRIVE', 'COVER', 99.9); expect(r.outcome).toBe('TURNOVER'); expect(r.nextPossession).toBe('away'); expect(r.nextPhase).toBe('MIDFIELD'); expect(r.momentumDelta).toEqual({ home: 0, away: 0 });
  });
  it('win + pass with a FINISH or SPLIT in attack is a goal; the conceding side kicks off in midfield; momentum resets', () => {
    for (const [a, d] of [['FINISH', 'COVER'], ['SPLIT', 'PRESS']] as [Read, Read][]) {
      const { result, next } = playTurn({ ...attackState({ zone: 'RIGHT' }), teams: { home: { ...createMatch(1).teams.home, momentum: 3 }, away: { ...createMatch(1).teams.away, momentum: -2 } } }, { home: a, away: d }, { roll: 0 });
      expect(result.goal).toBe(true); expect(next.score).toEqual({ home: 1, away: 0 }); expect(next.possession).toBe('away'); expect(next.phase).toBe('MIDFIELD'); expect(next.teams.home.momentum).toBe(0); expect(next.teams.away.momentum).toBe(0);
    }
  });
  it('HOLD that beats COVER stays in attack with an advantage; the advantage is spent after the next turn', () => {
    const a = playTurn(attackState({ zone: 'RIGHT' }), { home: 'HOLD', away: 'COVER' }, { roll: 0 }); expect(a.result.outcome).toBe('HOLD_ADVANTAGE'); expect(a.next.phase).toBe('ATTACK'); expect(a.next.advantage).toBe(true);
    expect(breakdown(a.next, 'FINISH', 'COVER').advantage).toBe(10);
    const b = playTurn(a.next, { home: 'FINISH', away: 'COVER' }, { roll: 99 }); expect(b.next.advantage).toBe(false);
  });
  it('neutral: pass keeps the ball and stays in attack (+1); fail loses the ball to the opponent (-1)', () => {
    let r = run(attackState(), 'HOLD', 'DROP', 0); expect(r.outcome).toBe('KEEP_MIDFIELD'); expect(r.nextPhase).toBe('ATTACK'); expect(r.nextPossession).toBe('home'); expect(r.momentumDelta).toEqual({ home: 1, away: 0 });
    r = run(attackState(), 'HOLD', 'DROP', 99); expect(r.outcome).toBe('TURNOVER'); expect(r.nextPhase).toBe('MIDFIELD'); expect(r.nextPossession).toBe('away'); expect(r.momentumDelta).toEqual({ home: -1, away: 0 });
  });
  it('lose: pass survives and keeps the phase, no momentum; fail loses the ball (-3 / +3) and the opponent starts in midfield', () => {
    let r = run(attackState(), 'FINISH', 'PRESS', 0); expect(r.outcome).toBe('SURVIVED'); expect(r.nextPhase).toBe('ATTACK'); expect(r.nextPossession).toBe('home'); expect(r.momentumDelta).toEqual({ home: 0, away: 0 });
    r = run(attackState(), 'FINISH', 'PRESS', 99); expect(r.outcome).toBe('TURNOVER'); expect(r.nextPossession).toBe('away'); expect(r.nextPhase).toBe('MIDFIELD'); expect(r.momentumDelta).toEqual({ home: -3, away: 3 });
  });
  it('a successful WIDE win lands in the left or right zone, DRIVE and LONG in the centre; momentum is held at +/-5', () => {
    expect(['LEFT', 'RIGHT']).toContain(run(mid, 'WIDE', 'PRESS', 0).nextZone); expect(run(mid, 'DRIVE', 'COVER', 0).nextZone).toBe('CENTER');
    const s = withTeam(withTeam(mid, 'home', { momentum: 5 }), 'away', { momentum: -5 }); const { next } = playTurn(s, { home: 'DRIVE', away: 'COVER' }, { roll: 0 });
    expect(next.teams.home.momentum).toBe(5); expect(next.teams.away.momentum).toBe(-5);
  });
});

describe('fatigue, clock and match flow', () => {
  it('intense reads raise fatigue, WIDE/COVER/HOLD lower it a little, and it stays in 0..100', () => {
    const { next } = playTurn(createMatch(5), { home: 'DRIVE', away: 'COVER' }, { roll: 99 }); expect(next.teams.home.fatigue).toBeGreaterThan(0); expect(next.teams.away.fatigue).toBe(0);
    let s = createMatch(5); for (let i = 0; i < 12; i++) { if (s.finished) break; const r: Record<'home' | 'away', Read> = s.possession === 'home' ? { home: 'DRIVE', away: 'PRESS' } : { home: 'PRESS', away: 'DRIVE' }; s = playTurn(s, r, { roll: 99 }).next; }
    expect(Math.max(s.teams.home.fatigue, s.teams.away.fatigue)).toBeLessThanOrEqual(100);
  });
  it('the clock is random per match: strictly rising, half-time after turn 7 at 45, ends on 90', () => {
    const firsts = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const { minutes, halfTurn } = clockPlan(seed); firsts.add(minutes[0]);
      for (let i = 1; i < minutes.length; i++) expect(minutes[i]).toBeGreaterThan(minutes[i - 1]);
      expect(minutes[0]).toBeGreaterThanOrEqual(1); expect(minutes[minutes.length - 1]).toBe(90);
      expect(halfTurn).toBe(7); expect(minutes[halfTurn - 1]).toBe(45);
      expect(stoppageOf(seed, 1)).toBeGreaterThanOrEqual(1); expect(stoppageOf(seed, 2)).toBeLessThanOrEqual(4);
    }
    expect(firsts.size).toBeGreaterThan(3); expect(clockPlan(7)).toEqual(clockPlan(7)); expect(minuteOf(7, 14)).toBe(90);
  });
  it('the clock never depends on the roll or the reads, and one match has exactly one half-time with away kicking off', () => {
    const s0 = createMatch(11), a = playTurn(s0, { home: 'WIDE', away: 'COVER' }, { roll: 0 }).result.minute, b = playTurn(s0, { home: 'LONG', away: 'PRESS' }, { roll: 99 }).result.minute; expect(a).toBe(b);
    let s = createMatch(9), halfs = 0, halfMinute = 0;
    while (!s.finished) {
      const p = playTurn(s, { home: safeRead(s, 'home'), away: safeRead(s, 'away') });
      if (p.result.halfTime) { halfs++; halfMinute = p.result.minute; expect(p.result.turn).toBe(7); expect(p.next.possession).toBe('away'); expect(p.next.phase).toBe('MIDFIELD'); }
      s = p.next;
    }
    expect(halfs).toBe(1); expect(s.turn).toBe(14); expect(halfMinute).toBe(45);
    expect(() => playTurn(s, { home: 'WIDE', away: 'COVER' })).toThrow();
  });
  it('short challenge matches finish before the regular half-time on turn 7', () => {
    let s = createMatch(9, { totalTurns: 6 }), halfs = 0;
    while (!s.finished) {
      const p = playTurn(s, { home: safeRead(s, 'home'), away: safeRead(s, 'away') });
      if (p.result.halfTime) halfs++;
      s = p.next;
    }
    expect(s.turn).toBe(6);
    expect(halfs).toBe(0);
  });
  it('rejects reads that do not exist right now (HOLD without 80 Vision, an attack read for the defender)', () => {
    expect(() => resolveTurn({ ...createMatch(1), phase: 'ATTACK' }, { home: 'HOLD', away: 'COVER' })).toThrow(); expect(() => resolveTurn(createMatch(1), { home: 'WIDE', away: 'DRIVE' })).toThrow();
  });
  it('a full match is deterministic for a seed and different across seeds', () => {
    const play = (seed: number) => { let s = createMatch(seed); const log: string[] = []; while (!s.finished) { const r = { home: chooseRead(s, 'home'), away: chooseRead(s, 'away') }; const p = playTurn(s, r); log.push(`${r.home}${r.away}${p.result.outcome}`); s = p.next; } return JSON.stringify([log, s.score]); };
    expect(play(42)).toBe(play(42)); expect(new Set([1, 2, 3, 4, 5, 6].map(play)).size).toBeGreaterThan(3);
  });
});

describe('formations and hidden unlocks (PDF sections 3 and 4)', () => {
  it('the four formations give the printed buttons', () => {
    const f = (id: keyof typeof FORMATIONS) => availableReads(id, st({}));
    expect(f('4-3-3')).toEqual({ mid: ['DRIVE', 'WIDE', 'LONG'], att: ['FINISH', 'SPLIT'], def: ['PRESS', 'COVER'] });
    expect(f('4-5-1')).toEqual({ mid: ['DRIVE', 'WIDE', 'LONG'], att: ['FINISH'], def: ['COVER', 'DROP'] });
    expect(f('4-4-2')).toEqual({ mid: ['WIDE', 'LONG'], att: ['FINISH', 'SPLIT'], def: ['PRESS', 'DROP'] });
    expect(f('3-5-2')).toEqual({ mid: ['WIDE', 'DRIVE'], att: ['SPLIT', 'HOLD'], def: ['PRESS', 'COVER'] });
  });
  it('a hidden read unlocks at 80 on its governing stat, not 79, and only the right stat counts', () => {
    expect(availableReads('4-3-3', st({ vision: 79 })).att).not.toContain('HOLD'); expect(availableReads('4-3-3', st({ vision: 80 })).att).toContain('HOLD'); expect(availableReads('4-3-3', st({ pace: 90 })).att).not.toContain('HOLD');
    expect(availableReads('4-5-1', st({ pace: 80 }))).toMatchObject({ att: ['FINISH', 'SPLIT'], def: ['COVER', 'DROP', 'PRESS'] });
    expect(availableReads('4-4-2', st({ pace: 80, vision: 80 })).mid).toContain('DRIVE'); expect(availableReads('3-5-2', st({ power: 80 })).att).toContain('FINISH');
  });
});

describe('opponent AI: tracks your last three reads and never sees the current one', () => {
  it('after three WIDE passes in midfield the AI defends with COVER (the reply that beats WIDE) most of the time', () => {
    let covers = 0, n = 200;
    for (let seed = 1; seed <= n; seed++) {
      let s = createMatch(seed); s = { ...s, possession: 'home' };
      for (let i = 0; i < 3; i++) s = { ...s, history: { ...s.history, home: [...s.history.home, { read: 'WIDE', group: 'MIDFIELD', turn: i + 1 }] } };
      if (chooseRead(s, 'away') === 'COVER') covers++;
    }
    expect(covers / n).toBeGreaterThan(0.8);
  });
  it('is deterministic: same state, same pick; with no history it mixes its reads', () => {
    const s = createMatch(7); expect(chooseRead(s, 'away')).toBe(chooseRead(s, 'away'));
    const picks = new Set(Array.from({ length: 60 }, (_, i) => chooseRead({ ...createMatch(100 + i), possession: 'away' }, 'away'))); expect(picks.size).toBeGreaterThan(1);
  });
  it('picks only reads it actually has', () => {
    for (let seed = 1; seed < 80; seed++) { const s = createMatch(seed); for (const side of ['home', 'away'] as const) expect(readsFor(s, side)).toContain(chooseRead(s, side)); }
  });
});
