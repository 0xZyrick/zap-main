import { other, type Side } from '../rules2/types';

/** Formation role IDs follow the canonical attack; keeper IDs stay pinned to their real goals. */
export function sideForActor(id: string, carrierSide: Side): Side {
  if (id === 'hK') return 'home';
  if (id === 'K') return 'away';
  if (id === 'C' || id === 'A' || id === 'B' || id.startsWith('h')) return carrierSide;
  return other(carrierSide);
}

/** Outfield roles of the side with the ball, and of the side without it, paired by index. */
export const ATTACK_ROLES = ['C', 'A', 'B', 'hD1', 'hD2', 'hD3', 'hD4', 'hM1', 'hM2', 'hS1'];
export const DEFEND_ROLES = ['dC', 'dW', 'dL', 'aD1', 'aD2', 'aD3', 'aD4', 'aF1', 'aF2', 'aF3'];
/** On a change of possession the two squads trade ROLES, never shirts: every body keeps its own club. */
export function swapRoles<T extends { name: string }>(actors: Record<string, T>): void {
  ATTACK_ROLES.forEach((a, i) => {
    const d = DEFEND_ROLES[i];
    [actors[a], actors[d]] = [actors[d], actors[a]];
    actors[a].name = a; actors[d].name = d;
  });
}
