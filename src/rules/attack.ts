import { SETTINGS, type Settings } from './settings';
import { other, type AttackRead, type AttackResult, type Side } from './types';

/**
 * The defender picks from the same three reads. The same read as the attacker stops the attack.
 * Otherwise the attacker banks that read's chance points. Goal at goalPoints, failure after maxTurns.
 */
export function resolveAttack(
  attacker: Side,
  attackRead: AttackRead,
  defendRead: AttackRead,
  prevPoints: number,
  prevTurns: number,
  s: Settings = SETTINGS,
): AttackResult {
  const stopped = attackRead === defendRead;
  const pointsGained = stopped ? 0 : s.attack.points[attackRead];
  const pointsTotal = prevPoints + pointsGained;
  const turnsUsed = prevTurns + 1;
  let outcome: AttackResult['outcome'];
  if (stopped) outcome = 'STOPPED';
  else if (pointsTotal >= s.attack.goalPoints) outcome = 'GOAL';
  else if (turnsUsed >= s.attack.maxTurns) outcome = 'FAILED';
  else outcome = 'CONTINUES';
  return { phase: 'ATTACK', attacker, defender: other(attacker), attackRead, defendRead, stopped, pointsGained, pointsTotal, turnsUsed, outcome };
}
