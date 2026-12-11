import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Session, type View } from './session';
import { CLUBS } from '../opponent/opponent';
import { mulberry32 } from '../rules';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function drive(s: Session, rng = mulberry32(5), maxMs = 20 * 60 * 1000): View {
  let v = s.view();
  const un = s.subscribe((x) => { v = x; });
  s.start();
  for (let t = 0; t < maxMs && v.step !== 'FULL_TIME'; t += 100) {
    vi.advanceTimersByTime(100);
    if (v.step === 'COMMIT' && !v.locked) s.pick(v.legal[Math.floor(rng() * v.legal.length)]);
    if (v.step === 'HALF_TIME') s.continueSecondHalf();
  }
  un();
  return v;
}

describe('session turn flow', () => {
  it('plays a full match to full time with a half-time', () => {
    const s = new Session({ seed: 11, club: CLUBS[0], turns: 20 });
    let sawHalf = false;
    s.subscribe((v) => { if (v.step === 'HALF_TIME') sawHalf = true; });
    const end = drive(s);
    expect(end.step).toBe('FULL_TIME');
    expect(sawHalf).toBe(true);
    expect(end.match.turn).toBeGreaterThanOrEqual(20);
    expect(end.match.history.length).toBe(end.match.turn);
    expect(end.summary?.turns).toBe(end.match.turn);
  });

  it('runs the steps in order: broadcast, commit, reveal, consequence', () => {
    const s = new Session({ seed: 3, turns: 20 });
    const seen: string[] = [];
    s.subscribe((v) => { if (seen[seen.length - 1] !== v.step) seen.push(v.step); });
    s.start();
    vi.advanceTimersByTime(2000);
    const v = s.view();
    expect(v.step).toBe('COMMIT');
    s.pick(v.legal[0]);
    vi.advanceTimersByTime(400 + 1000 + 3000);
    expect(seen.slice(0, 5)).toEqual(['IDLE', 'BROADCAST', 'COMMIT', 'REVEAL', 'CONSEQUENCE']);
    expect(s.view().step).toBe('BROADCAST');
  });

  it('plays the safe read (WIDE) when the 5 second timer runs out', () => {
    const s = new Session({ seed: 3, turns: 20 });
    s.start();
    vi.advanceTimersByTime(2000);
    expect(s.view().step).toBe('COMMIT');
    vi.advanceTimersByTime(5000);
    const v = s.view();
    expect(v.step).toBe('REVEAL');
    expect(v.reveal?.you).toBe('WIDE');
    expect(v.timedOut).toBe(true);
  });

  it('locks once: a second pick is ignored', () => {
    const s = new Session({ seed: 3, turns: 20 });
    s.start();
    vi.advanceTimersByTime(2000);
    expect(s.pick('DRIVE')).toBe(true);
    expect(s.pick('LONG')).toBe(false);
    vi.advanceTimersByTime(400);
    expect(s.view().reveal?.you).toBe('DRIVE');
  });

  it('rejects reads that are not legal for the phase', () => {
    const s = new Session({ seed: 3, turns: 20 });
    s.start();
    vi.advanceTimersByTime(2000);
    expect(s.pick('FINISH')).toBe(false);
    expect(s.view().locked).toBeNull();
  });

  it('shows the new meter only after the reveal, at the consequence', () => {
    const s = new Session({ seed: 8, turns: 20 });
    s.start();
    vi.advanceTimersByTime(2000);
    s.pick('DRIVE');
    vi.advanceTimersByTime(400);
    const reveal = s.view();
    expect(reveal.step).toBe('REVEAL');
    expect(reveal.match.turn).toBe(0);
    vi.advanceTimersByTime(1000);
    const cons = s.view();
    expect(cons.step).toBe('CONSEQUENCE');
    expect(cons.match.turn).toBe(1);
    expect(cons.resultText.length).toBeGreaterThan(0);
  });

  it('the opponent read does not depend on what the user picks', () => {
    const first = (pick: 'DRIVE' | 'WIDE' | 'LONG') => {
      const s = new Session({ seed: 21, club: CLUBS[1], turns: 20 });
      s.start();
      vi.advanceTimersByTime(2000);
      s.pick(pick);
      vi.advanceTimersByTime(400);
      return s.view().reveal!.them;
    };
    expect(first('DRIVE')).toBe(first('LONG'));
    expect(first('WIDE')).toBe(first('LONG'));
  });

  it('gives the opponent\'s last 3 reads as intel', () => {
    const s = new Session({ seed: 4, turns: 20 });
    s.start();
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(2000);
      s.pick(s.view().legal[1]);
      vi.advanceTimersByTime(400 + 1000 + 3000);
    }
    const v = s.view();
    expect(v.intel.length).toBe(Math.min(3, v.match.history.length));
    expect(v.intel).toEqual(v.match.history.slice(-3).map((h) => h.reads[v.userSide === 'home' ? 'away' : 'home']));
  });

  it('is repeatable: same seed and same choices give the same match', () => {
    const run = () => { const s = new Session({ seed: 77, club: CLUBS[2], turns: 20 }); return JSON.stringify(drive(s, mulberry32(9)).match); };
    expect(run()).toBe(run());
  });
});
