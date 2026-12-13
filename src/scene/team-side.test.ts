import { describe, expect, it } from 'vitest';
import { sideForActor, swapRoles, ATTACK_ROLES, DEFEND_ROLES } from './team-side';

describe('match actor side assignment', () => {
  it('maps canonical attacking and defending formation roles to current possession', () => {
    expect(sideForActor('hD1', 'home')).toBe('home');
    expect(sideForActor('hD1', 'away')).toBe('away');
    expect(sideForActor('aD1', 'home')).toBe('away');
    expect(sideForActor('aD1', 'away')).toBe('home');
    expect(sideForActor('hK', 'away')).toBe('home');
    expect(sideForActor('K', 'home')).toBe('away');
  });

  it('maps beat roles to the current carrier and defending sides', () => {
    expect(sideForActor('C', 'away')).toBe('away');
    expect(sideForActor('dC', 'away')).toBe('home');
  });
});

describe('squads keep their shirts', () => {
  it('never moves a body to the other club across repeated turnovers', () => {
    const actors = Object.fromEntries([...ATTACK_ROLES, ...DEFEND_ROLES].map(id => [id, { name: id, club: ATTACK_ROLES.includes(id) ? 'home' : 'away' }]));
    for (const side of ['away', 'home', 'away', 'home', 'away']) {
      swapRoles(actors);
      for (const id of ATTACK_ROLES) expect(actors[id]).toMatchObject({ club: side, name: id });
      for (const id of DEFEND_ROLES) expect(actors[id].club).not.toBe(side);
    }
  });
});
