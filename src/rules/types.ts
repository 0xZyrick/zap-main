export type Side = 'home' | 'away';
export type MidRead = 'DRIVE' | 'WIDE' | 'LONG';
export type AttackRead = 'SPLIT' | 'FINISH' | 'HOLD';
export type Read = MidRead | AttackRead;
export type Phase = 'MIDFIELD' | 'ATTACK' | 'HALF_TIME' | 'FULL_TIME';

export const MID_READS: readonly MidRead[] = ['DRIVE', 'WIDE', 'LONG'];
export const ATTACK_READS: readonly AttackRead[] = ['SPLIT', 'FINISH', 'HOLD'];
export const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
export const isMidRead = (r: string): r is MidRead => (MID_READS as readonly string[]).includes(r);
export const isAttackRead = (r: string): r is AttackRead => (ATTACK_READS as readonly string[]).includes(r);

export interface MidfieldResult {
  phase: 'MIDFIELD';
  reads: { home: MidRead; away: MidRead };
  winner: Side | null; // null when both sides picked the same read
  winningRead: MidRead | null;
  gain: number;
  meterBefore: number;
  meterAfter: number;
  enteredAttack: Side | null;
}

export type AttackOutcome = 'GOAL' | 'STOPPED' | 'CONTINUES' | 'FAILED';

export interface AttackResult {
  phase: 'ATTACK';
  attacker: Side;
  defender: Side;
  attackRead: AttackRead;
  defendRead: AttackRead;
  stopped: boolean;
  pointsGained: number;
  pointsTotal: number;
  turnsUsed: number;
  outcome: AttackOutcome;
}

export type TurnResult = MidfieldResult | AttackResult;
export type MatchEvent = 'ENTERED_ATTACK' | 'GOAL' | 'ATTACK_STOPPED' | 'ATTACK_FAILED' | 'HALF_TIME' | 'FULL_TIME';

export interface AttackState { attacker: Side; points: number; turnsUsed: number }

export interface TurnRecord {
  turn: number;
  half: 1 | 2;
  minute: number;
  added: number;
  reads: { home: Read; away: Read };
  result: TurnResult;
}

export interface MatchState {
  turn: number;
  half: 1 | 2;
  turnsInHalf: number;
  clock: number; // minutes since kick-off, float
  score: { home: number; away: number };
  meter: number; // home perspective: +max means home is in the opponent's box
  possession: Side;
  lastWinner: Side;
  attack: AttackState | null;
  status: 'LIVE' | 'HALF_TIME' | 'FULL_TIME';
  history: TurnRecord[];
}

export interface PlayResult {
  state: MatchState;
  result: TurnResult;
  events: MatchEvent[];
}
