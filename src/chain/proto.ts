import { ec, hash } from 'starknet';

/** Mirrors contracts/zap_game/src/{rules,game}.cairo and services/bot/src/protocol.ts. */
const hex = (x: bigint) => '0x' + x.toString(16);
export const poseidon = (xs: bigint[]): bigint => BigInt(hash.computePoseidonHashOnElements(xs.map(hex)));
export const TURN_DOMAIN = BigInt('0x' + [...new TextEncoder().encode('ZAP_TURN_V1')].map(b => b.toString(16).padStart(2, '0')).join(''));

export const randomFelt = (): bigint => { const b = new Uint8Array(31); crypto.getRandomValues(b); return BigInt('0x' + [...b].map(x => x.toString(16).padStart(2, '0')).join('')); };
export const commitHash = (read: number, salt: bigint, who: bigint, matchId: bigint, turn: number): bigint => poseidon([BigInt(read), salt, who, matchId, BigInt(turn)]);
export const turnMessage = (matchId: bigint, turn: number, hp: bigint, hb: bigint): bigint => poseidon([TURN_DOMAIN, matchId, BigInt(turn), hp, hb]);
export const rollFor = (homeSalt: bigint, awaySalt: bigint, matchId: bigint, turn: number): [number, number] => [
  Number(poseidon([homeSalt, awaySalt, matchId, BigInt(turn)]) % 1000n),
  Number(poseidon([homeSalt, awaySalt, matchId, BigInt(turn), 1n]) % 2n),
];
/** The contract checks the bot's key as an x coordinate only, so accept either point parity. */
export function verifyBot(msg: bigint, botKey: bigint, r: bigint, s: bigint): boolean {
  const compact = r.toString(16).padStart(64, '0') + s.toString(16).padStart(64, '0'), x = botKey.toString(16).padStart(64, '0');
  return ['02', '03'].some(pre => { try { return ec.starkCurve.verify(compact, hex(msg), pre + x); } catch { return false; } });
}
export interface TurnRecord { homeRead: number; homeSalt: bigint; awayRead: number; awaySalt: bigint; sigR: bigint; sigS: bigint }
/** Flat calldata for settle_match(match_id, turns): match_id, array length, then 6 felts per turn. */
export const settleCalldata = (matchId: bigint, turns: TurnRecord[]): string[] =>
  [hex(matchId), String(turns.length), ...turns.flatMap(t => [String(t.homeRead), hex(t.homeSalt), String(t.awayRead), hex(t.awaySalt), hex(t.sigR), hex(t.sigS)])];
