import { clockAdvance, displayClock } from './clock';
import { resolveAttack } from './attack';
import { resolveMidfield } from './midfield';
import type { MatchPlan } from './plan';
import { SETTINGS, type Settings } from './settings';
import {
  ATTACK_READS, MID_READS, isAttackRead, isMidRead, other,
  type AttackRead, type MatchEvent, type MatchState, type Phase, type PlayResult,
  type Read, type Side, type TurnResult,
} from './types';

export function createMatch(plan: MatchPlan, s: Settings = SETTINGS): MatchState {
  const kick = s.match.kickoffFirstHalf;
  void plan;
  return {
    turn: 0, half: 1, turnsInHalf: 0, clock: 0, score: { home: 0, away: 0 },
    meter: 0, possession: kick, lastWinner: kick, attack: null, status: 'LIVE', history: [],
  };
}

export function currentPhase(state: MatchState): Phase {
  if (state.status === 'HALF_TIME') return 'HALF_TIME';
  if (state.status === 'FULL_TIME') return 'FULL_TIME';
  return state.attack ? 'ATTACK' : 'MIDFIELD';
}

export function legalReads(state: MatchState): readonly Read[] {
  return currentPhase(state) === 'ATTACK' ? ATTACK_READS : MID_READS;
}

/** Read chosen when the 5 second commit timer runs out. */
export function safeRead(state: MatchState, s: Settings = SETTINGS): Read {
  return currentPhase(state) === 'ATTACK' ? s.safeRead.attack : s.safeRead.midfield;
}

export function possessionOf(state: Pick<MatchState, 'attack' | 'meter' | 'lastWinner'>): Side {
  if (state.attack) return state.attack.attacker;
  if (state.meter > 0) return 'home';
  if (state.meter < 0) return 'away';
  return state.lastWinner;
}

/** A side's last n reads, oldest first. These feed the opponent intel icons. */
export function lastReads(state: MatchState, side: Side, n = 3): Read[] {
  return state.history.slice(-n).map((h) => h.reads[side]);
}

export function playTurn(
  state: MatchState,
  plan: MatchPlan,
  reads: { home: Read; away: Read },
  s: Settings = SETTINGS,
): PlayResult {
  if (state.status !== 'LIVE') throw new Error(`Cannot play a turn while ${state.status}`);
  const phase = currentPhase(state);
  const events: MatchEvent[] = [];
  const next: MatchState = { ...state, score: { ...state.score }, history: [...state.history] };
  let result: TurnResult;

  if (phase === 'MIDFIELD') {
    if (!isMidRead(reads.home) || !isMidRead(reads.away)) {
      throw new Error(`Midfield reads must be DRIVE, WIDE or LONG, got ${reads.home} and ${reads.away}`);
    }
    const r = resolveMidfield(reads.home, reads.away, state.meter, s);
    result = r;
    next.meter = r.meterAfter;
    if (r.winner) next.lastWinner = r.winner;
    if (r.enteredAttack) {
      next.attack = { attacker: r.enteredAttack, points: 0, turnsUsed: 0 };
      events.push('ENTERED_ATTACK');
    }
  } else {
    const att = state.attack as NonNullable<MatchState['attack']>;
    const defender = other(att.attacker);
    const aRead = reads[att.attacker];
    const dRead = reads[defender];
    if (!isAttackRead(aRead) || !isAttackRead(dRead)) {
      throw new Error(`Attack reads must be SPLIT, FINISH or HOLD, got ${aRead} and ${dRead}`);
    }
    const r = resolveAttack(att.attacker, aRead as AttackRead, dRead as AttackRead, att.points, att.turnsUsed, s);
    result = r;
    if (r.outcome === 'CONTINUES') {
      next.attack = { attacker: att.attacker, points: r.pointsTotal, turnsUsed: r.turnsUsed };
    } else {
      next.attack = null;
      next.meter = 0;
      next.lastWinner = defender;
      if (r.outcome === 'GOAL') { next.score[att.attacker] += 1; events.push('GOAL'); }
      else if (r.outcome === 'STOPPED') events.push('ATTACK_STOPPED');
      else events.push('ATTACK_FAILED');
    }
  }

  const weight = phase === 'MIDFIELD' ? s.match.weights.midfield : s.match.weights.attack;
  next.clock = state.clock + clockAdvance(state, plan, weight, s);
  next.turn = state.turn + 1;
  next.turnsInHalf = state.turnsInHalf + 1;
  next.possession = possessionOf(next);

  const halfIdx = state.half - 1;
  const midfieldNow = !next.attack && Math.abs(next.meter) < s.meter.max;
  if (midfieldNow && next.turnsInHalf >= plan.halfTurns[halfIdx]) {
    const end = s.match.halfMinutes * state.half;
    const cap = end + plan.stoppage[halfIdx];
    next.clock = Math.min(Math.max(next.clock, end), cap);
    next.status = state.half === 1 ? 'HALF_TIME' : 'FULL_TIME';
    events.push(next.status);
  } else {
    const cap = s.match.halfMinutes * state.half + plan.stoppage[halfIdx];
    next.clock = Math.min(next.clock, cap);
  }

  const shown = displayClock(next, plan, s);
  next.history.push({ turn: state.turn, half: state.half, minute: shown.minute, added: shown.added, reads: { ...reads }, result });
  return { state: next, result, events };
}

/** Second half: away kicks off, meter back to 0. */
export function startSecondHalf(state: MatchState, s: Settings = SETTINGS): MatchState {
  if (state.status !== 'HALF_TIME') throw new Error('Second half can only start at half-time');
  const kick = other(s.match.kickoffFirstHalf);
  return {
    ...state, half: 2, turnsInHalf: 0, clock: s.match.halfMinutes, meter: 0, attack: null,
    lastWinner: kick, possession: kick, status: 'LIVE',
  };
}

