import type { MatchEvent, Side, TurnResult } from '../rules';

export interface Described { text: string; youWon: boolean | null; stamp: string | null }

/** Plain-language result from the user's point of view. The scene and HUD only display this, never decide it. */
export function describeTurn(result: TurnResult, events: MatchEvent[], user: Side): Described {
  if (result.phase === 'MIDFIELD') {
    const you = result.reads[user];
    const them = result.reads[user === 'home' ? 'away' : 'home'];
    let text: string; let youWon: boolean | null;
    if (!result.winner) { text = `Same read. Nothing moves.`; youWon = null; }
    else if (result.winner === user) { text = `${you} beats ${them}. You push ${result.gain} forward.`; youWon = true; }
    else { text = `${them} beats ${you}. They push ${result.gain} forward.`; youWon = false; }
    if (result.enteredAttack === user) text += ' You are in their box.';
    else if (result.enteredAttack) text += ' They are in your box.';
    return { text, youWon, stamp: null };
  }
  const youAttack = result.attacker === user;
  const goal = result.outcome === 'GOAL';
  const stamp = goal ? (youAttack ? 'GOAL!' : 'CONCEDED') : null;
  if (youAttack) {
    switch (result.outcome) {
      case 'GOAL': return { text: `Unblocked. ${result.pointsTotal} chance points. Goal.`, youWon: true, stamp };
      case 'STOPPED': return { text: 'Blocked. Your attack is over.', youWon: false, stamp };
      case 'CONTINUES': return { text: `Unblocked. +${result.pointsGained}, ${result.pointsTotal} of 3. One more turn.`, youWon: true, stamp };
      default: return { text: `Not enough. ${result.pointsTotal} of 3. The chance fades.`, youWon: false, stamp };
    }
  }
  switch (result.outcome) {
    case 'GOAL': return { text: 'They get through and score.', youWon: false, stamp };
    case 'STOPPED': return { text: 'You read it. Attack stopped.', youWon: true, stamp };
    case 'CONTINUES': return { text: `They get through. ${result.pointsTotal} of 3. Read the next one.`, youWon: false, stamp };
    default: return { text: 'They run out of chances. Attack over.', youWon: true, stamp };
  }
}
