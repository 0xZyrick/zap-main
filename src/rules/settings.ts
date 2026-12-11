import raw from '../data/settings.json';
import type { AttackRead, MidRead, Side } from './types';

export interface Settings {
  midfield: { beats: Record<MidRead, MidRead>; gain: Record<MidRead, number> };
  attack: { points: Record<AttackRead, number>; goalPoints: number; maxTurns: number };
  meter: { max: number };
  match: {
    minTurns: number;
    maxTurns: number;
    halfMinutes: number;
    avgTurnWeight: number;
    weights: { midfield: number; attack: number };
    stoppage: { firstHalfMax: number; secondHalfMin: number; secondHalfMax: number };
    kickoffFirstHalf: Side;
  };
  timer: { commitSeconds: number };
  safeRead: { midfield: MidRead; attack: AttackRead };
}

export const SETTINGS = raw as Settings;
