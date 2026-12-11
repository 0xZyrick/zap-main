import type { TurnRecord } from './proto';

/** The signed turn transcript of the match being settled. Stored before settle_match is sent so a failed call or a closed tab can retry. */
const KEY = 'zap.unsettled';
export interface Unsettled { matchId: string; turns: { r: number; hs: string; a: number; as: string; sr: string; ss: string }[] }
export const pack = (matchId: bigint, turns: TurnRecord[]): Unsettled => ({ matchId: matchId.toString(), turns: turns.map(t => ({ r: t.homeRead, hs: t.homeSalt.toString(16), a: t.awayRead, as: t.awaySalt.toString(16), sr: t.sigR.toString(16), ss: t.sigS.toString(16) })) });
export const unpack = (u: Unsettled): { matchId: bigint; turns: TurnRecord[] } => ({ matchId: BigInt(u.matchId), turns: u.turns.map(t => ({ homeRead: t.r, homeSalt: BigInt('0x' + t.hs), awayRead: t.a, awaySalt: BigInt('0x' + t.as), sigR: BigInt('0x' + t.sr), sigS: BigInt('0x' + t.ss) })) });
export const clearStored = (): void => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
export const readStored = (): Unsettled | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export const hasUnsettled = (): boolean => readStored() !== null;
export function saveTranscript(matchId: bigint, turns: TurnRecord[]): void { try { localStorage.setItem(KEY, JSON.stringify(pack(matchId, turns))); } catch { /* storage blocked: settle still tries once */ } }
