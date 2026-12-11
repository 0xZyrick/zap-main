import { mulberry32 } from './rng';
import { SETTINGS, type Settings } from './settings';

export interface MatchPlan {
  seed: number;
  totalTurns: number; // nominal; a running attack always plays out
  halfTurns: [number, number];
  jitter: number[]; // per-turn clock jitter, 0.9 to 1.1
  stoppage: [number, number]; // added minutes allowed per half
}

export function buildMatchPlan(seed: number, opts: { turns?: number } = {}, s: Settings = SETTINGS): MatchPlan {
  const rng = mulberry32(seed);
  const span = s.match.maxTurns - s.match.minTurns + 1;
  const drawn = s.match.minTurns + Math.floor(rng() * span);
  const totalTurns = opts.turns ?? drawn;
  const first = Math.ceil(totalTurns / 2);
  const jitter = Array.from({ length: totalTurns + 8 }, () => 0.9 + rng() * 0.2);
  const st = s.match.stoppage;
  const stoppage: [number, number] = [
    Math.floor(rng() * (st.firstHalfMax + 1)),
    st.secondHalfMin + Math.floor(rng() * (st.secondHalfMax - st.secondHalfMin + 1)),
  ];
  return { seed, totalTurns, halfTurns: [first, totalTurns - first], jitter, stoppage };
}
