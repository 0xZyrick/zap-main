/** Pure view of one resolved turn: what the reveal cards, the dice meter and the screen change say. Display only. */
import { other, type Read, type Side, type TurnResult } from '../rules2/types';

export interface RevealModel {
  mine: Read; theirs: Read; carried: boolean;
  /** Who won the card clash (the read alone, before the dice). */
  clash: 'you' | 'them' | 'even';
  /** Your chance in percent, your mark on the same 0..100 scale, and whether it came off. */
  chance: number; mark: number; made: boolean;
  word: string; tone: 'win' | 'lose' | 'same';
}

const WORDS: Record<TurnResult['outcome'], { carry: [string, RevealModel['tone']]; defend: [string, RevealModel['tone']] }> = {
  // a goal is not announced here: the net does that, after the 3D play
  GOAL: { carry: ['SHOOTS!', 'win'], defend: ['THEY SHOOT!', 'lose'] },
  ADVANCE: { carry: ['THROUGH!', 'win'], defend: ['BEATEN!', 'lose'] },
  HOLD_ADVANTAGE: { carry: ['DRAWN OUT!', 'win'], defend: ['DRAWN IN!', 'lose'] },
  KEEP_MIDFIELD: { carry: ['KEPT IT', 'same'], defend: ['THEY KEEP IT', 'same'] },
  SURVIVED: { carry: ['HELD ON!', 'same'], defend: ['THEY HOLD ON', 'same'] },
  BLOCKED: { carry: ['BLOCKED!', 'same'], defend: ['BLOCKED!', 'win'] },
  WASTED: { carry: ['WASTED', 'same'], defend: ['THEY WASTE IT', 'same'] },
  TURNOVER: { carry: ['CUT OUT!', 'lose'], defend: ['STOLEN!', 'win'] },
};

export function revealModel(r: TurnResult, you: Side): RevealModel {
  const carried = r.carrier === you, winner = r.base === 'neutral' ? null : r.base === 'win' ? r.carrier : other(r.carrier);
  const [word, tone] = WORDS[r.outcome][carried ? 'carry' : 'defend'];
  const chance = Math.round(r.breakdown.chance), roll = r.roll;
  return { mine: carried ? r.atkRead : r.defRead, theirs: carried ? r.defRead : r.atkRead, carried,
    clash: winner === null ? 'even' : winner === you ? 'you' : 'them',
    chance: carried ? chance : 100 - chance, mark: carried ? roll : 100 - roll, made: carried ? r.passed : !r.passed, word, tone };
}

/** How the screen moves to the next moment. A jam means something changed; a blur means the same side plays on. */
export interface Change { kind: 'jam' | 'blur'; title: string; sub: string }
export function changeAfter(r: TurnResult, nextPossession: Side, you: Side): Change {
  const next = nextPossession === you ? 'You attack' : 'You defend';
  if (r.halfTime) return { kind: 'jam', title: 'SECOND HALF', sub: next };
  if (r.goal) return { kind: 'jam', title: 'KICK-OFF', sub: next };
  if (nextPossession !== r.carrier) return { kind: 'jam', title: nextPossession === you ? 'YOUR BALL!' : 'STOLEN!', sub: next };
  return { kind: 'blur', title: '', sub: '' };
}
