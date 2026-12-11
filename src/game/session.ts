import captions from '../data/captions.json';
import timing from '../data/timing.json';
import { CLUBS, pickOpponentRead, type Club } from '../opponent/opponent';
import {
  SETTINGS, buildMatchPlan, createMatch, currentPhase, displayClock, lastReads, legalReads, other, playTurn,
  safeRead, startSecondHalf, type MatchEvent, type MatchPlan, type MatchState, type PlayResult, type Read, type Side,
} from '../rules';
import { describeTurn } from './describe';

export type Step = 'IDLE' | 'BROADCAST' | 'COMMIT' | 'REVEAL' | 'CONSEQUENCE' | 'HALF_TIME' | 'FULL_TIME';
export type Role = 'mid' | 'attack' | 'defend';

export interface Summary {
  score: { you: number; them: number };
  youReads: Record<string, number>;
  themReads: Record<string, number>;
  turns: number;
}

export interface View {
  step: Step;
  match: MatchState;
  minute: number;
  added: number;
  userSide: Side;
  youName: string;
  themName: string;
  themStyle: string;
  role: Role;
  caption: string;
  legal: Read[];
  locked: Read | null;
  timedOut: boolean;
  timeLeftMs: number;
  commitMs: number;
  intel: Read[]; // opponent's last 3 reads
  reveal: { you: Read; them: Read } | null;
  youWon: boolean | null;
  resultText: string;
  stamp: string | null;
  summary: Summary | null;
}

export interface SessionOptions { seed: number; club?: Club; userSide?: Side; fast?: boolean; turns?: number }

const TICK = 100;

export class Session {
  readonly seed: number;
  readonly club: Club;
  readonly userSide: Side;
  readonly plan: MatchPlan;
  private fast: number;
  private commitMs: number;
  private committed: MatchState;
  private shown: MatchState;
  private pending: PlayResult | null = null;
  private step: Step = 'IDLE';
  private ctx = { role: 'mid' as Role, caption: '', legal: [] as Read[] };
  private locked: Read | null = null;
  private timedOut = false;
  private elapsed = 0;
  private reveal: View['reveal'] = null;
  private youWon: boolean | null = null;
  private resultText = '';
  private stamp: string | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private wait: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(v: View) => void>();

  constructor(o: SessionOptions) {
    this.seed = o.seed;
    this.club = o.club ?? CLUBS[0];
    this.userSide = o.userSide ?? 'home';
    this.plan = buildMatchPlan(o.seed, o.turns ? { turns: o.turns } : {});
    this.fast = o.fast ? timing.fastFactor : 1;
    this.commitMs = SETTINGS.timer.commitSeconds * 1000;
    this.committed = createMatch(this.plan);
    this.shown = this.committed;
  }

  subscribe(fn: (v: View) => void): () => void {
    this.listeners.add(fn);
    fn(this.view());
    return () => this.listeners.delete(fn);
  }

  start(): void { if (this.step === 'IDLE') this.beginTurn(); }

  /** Lock the user's read. Only valid during COMMIT and only once. */
  pick(read: Read): boolean {
    if (this.step !== 'COMMIT' || this.locked) return false;
    if (!this.ctx.legal.includes(read)) return false;
    this.locked = read;
    this.stopTick();
    this.emit();
    this.later(timing.lockMs * this.fast, () => this.resolve(read));
    return true;
  }

  continueSecondHalf(): void {
    if (this.step !== 'HALF_TIME') return;
    this.committed = startSecondHalf(this.committed);
    this.shown = this.committed;
    this.beginTurn();
  }

  dispose(): void { this.stopTick(); if (this.wait) clearTimeout(this.wait); this.listeners.clear(); }

  view(): View {
    const c = displayClock(this.shown, this.plan);
    const them = other(this.userSide);
    return {
      step: this.step, match: this.shown, minute: c.minute, added: c.added, userSide: this.userSide,
      youName: 'ZAP FC', themName: this.club.name, themStyle: this.club.style,
      role: this.ctx.role, caption: this.ctx.caption, legal: this.ctx.legal, locked: this.locked, timedOut: this.timedOut,
      timeLeftMs: Math.max(0, this.commitMs - this.elapsed), commitMs: this.commitMs,
      intel: lastReads(this.shown, them, 3), reveal: this.reveal, youWon: this.youWon,
      resultText: this.resultText, stamp: this.stamp,
      summary: this.step === 'HALF_TIME' || this.step === 'FULL_TIME' ? this.summarise() : null,
    };
  }

  private summarise(): Summary {
    const count = (side: Side) => {
      const out: Record<string, number> = {};
      for (const h of this.shown.history) out[h.reads[side]] = (out[h.reads[side]] ?? 0) + 1;
      return out;
    };
    const them = other(this.userSide);
    return {
      score: { you: this.shown.score[this.userSide], them: this.shown.score[them] },
      youReads: count(this.userSide), themReads: count(them), turns: this.shown.turn,
    };
  }

  private beginTurn(): void {
    const phase = currentPhase(this.committed);
    const att = this.committed.attack;
    const role: Role = phase === 'ATTACK' && att ? (att.attacker === this.userSide ? 'attack' : 'defend') : 'mid';
    const list = captions[role];
    const caption = this.committed.turn === 0 ? 'Kick-off' : list[(this.committed.turn * 7 + this.committed.meter + 3) % list.length];
    this.ctx = { role, caption, legal: [...legalReads(this.committed)] };
    this.locked = null; this.timedOut = false; this.reveal = null; this.youWon = null;
    this.resultText = ''; this.stamp = null; this.elapsed = 0; this.pending = null;
    this.step = 'BROADCAST';
    this.emit();
    this.later(timing.broadcastMs * this.fast, () => this.enterCommit());
  }

  private enterCommit(): void {
    this.step = 'COMMIT';
    this.elapsed = 0;
    this.emit();
    this.tick = setInterval(() => {
      this.elapsed += TICK;
      if (this.elapsed >= this.commitMs) {
        this.stopTick();
        this.timedOut = true;
        this.locked = safeRead(this.committed) as Read;
        this.emit();
        this.resolve(this.locked);
      } else this.emit();
    }, TICK);
  }

  private resolve(userRead: Read): void {
    const them = other(this.userSide);
    const themRead = pickOpponentRead(this.club, this.seed, this.committed, them);
    const reads = { home: this.userSide === 'home' ? userRead : themRead, away: this.userSide === 'home' ? themRead : userRead };
    this.pending = playTurn(this.committed, this.plan, reads);
    const d = describeTurn(this.pending.result, this.pending.events as MatchEvent[], this.userSide);
    this.reveal = { you: userRead, them: themRead };
    this.youWon = d.youWon;
    this.step = 'REVEAL';
    this.emit();
    this.later(timing.revealMs * this.fast, () => this.consequence(d.text, d.stamp));
  }

  private consequence(text: string, stamp: string | null): void {
    const p = this.pending!;
    this.committed = p.state;
    this.shown = p.state;
    this.resultText = (this.timedOut ? 'Time ran out, safe read played. ' : '') + text;
    this.stamp = stamp;
    this.step = 'CONSEQUENCE';
    this.emit();
    this.later(timing.consequenceMs * this.fast, () => this.afterTurn());
  }

  private afterTurn(): void {
    if (this.committed.status === 'HALF_TIME') { this.step = 'HALF_TIME'; this.emit(); return; }
    if (this.committed.status === 'FULL_TIME') { this.step = 'FULL_TIME'; this.emit(); return; }
    this.beginTurn();
  }

  private later(ms: number, fn: () => void): void { this.wait = setTimeout(fn, ms); }
  private stopTick(): void { if (this.tick) { clearInterval(this.tick); this.tick = null; } }
  private emit(): void { const v = this.view(); this.listeners.forEach((f) => f(v)); }
}
