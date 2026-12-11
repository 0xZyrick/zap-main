import { SETTINGS, type Settings } from './settings';
import type { MidRead, MidfieldResult } from './types';

/** Pure. Same reads and same meter always give the same result. */
export function resolveMidfield(home: MidRead, away: MidRead, meter: number, s: Settings = SETTINGS): MidfieldResult {
  const max = s.meter.max;
  let winner: 'home' | 'away' | null = null;
  let winningRead: MidRead | null = null;
  if (home !== away) {
    if (s.midfield.beats[home] === away) { winner = 'home'; winningRead = home; }
    else { winner = 'away'; winningRead = away; }
  }
  const gain = winningRead ? s.midfield.gain[winningRead] : 0;
  const delta = winner === 'home' ? gain : winner === 'away' ? -gain : 0;
  const meterAfter = Math.max(-max, Math.min(max, meter + delta));
  const enteredAttack = meterAfter === max ? 'home' : meterAfter === -max ? 'away' : null;
  return { phase: 'MIDFIELD', reads: { home, away }, winner, winningRead, gain, meterBefore: meter, meterAfter, enteredAttack };
}
