import type { FormationId } from '../rules2/types';
import type { Score } from '../league/season';

/** On-device save. A plain stand-in for the account: your club, the season and its results live in local storage on this device only. */
export interface Result { opp: string; you: number; them: number; at: number; season: number; round: number; id: string; tx?: string; early?: boolean;
  /** Two signals + the verdict ingredients for the hub's MATCH REPORT slot (reads won/total, momentum peak %, key read, late deciding goal). */
  sig?: { rw: number; rt: number; mp: number; kr?: string; late?: boolean } }
export interface Season { no: number; seed: number; rounds: Score[][] }
export interface Save { club?: string; season: Season; results: Result[]; titles: number; saved: boolean; skips: number; form: FormationId; formSet: boolean; mute: boolean;
  /** Set once you hold a season pass (signed in). `address` is the Starkzap wallet; absent in demo mode or until it is ready. */
  pass?: { demo: boolean; address?: string } }
const KEY = 'zap.league', newSeed = () => 1 + Math.floor(Math.random() * 1e9);
const blank = (): Save => ({ season: { no: 1, seed: newSeed(), rounds: [] }, results: [], titles: 0, saved: false, skips: 0, form: '4-3-3', formSet: false, mute: false });
let cache: Save | null = null;
const write = (s: Save) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: keep playing from memory */ } };
export function load(): Save { if (cache) return cache; try { cache = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { cache = blank(); } write(cache!); return cache!; }
export function update(fn: (s: Save) => void): Save { const s = load(); fn(s); write(s); return s; }
export function reset(): void { cache = blank(); try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
export const nextSeason = (): Save => update(s => { s.season = { no: s.season.no + 1, seed: newSeed(), rounds: [] }; });
