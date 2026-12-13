import { describe, expect, it } from 'vitest';
import { sideForActor } from './team-side';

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
