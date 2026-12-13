import { other, type Side } from '../rules2/types';

/** Formation role IDs follow the canonical attack; keeper IDs stay pinned to their real goals. */
export function sideForActor(id: string, carrierSide: Side): Side {
  if (id === 'hK') return 'home';
  if (id === 'K') return 'away';
  if (id === 'C' || id === 'A' || id === 'B' || id.startsWith('h')) return carrierSide;
  return other(carrierSide);
}
