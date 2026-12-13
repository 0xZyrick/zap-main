import { describe, expect, it } from 'vitest';
import { activeCarrier, offBallPosition, outfieldClip } from './beat-player';

describe('carrier locomotion', () => {
  it('uses a jog instead of a walk when the carrier moves slowly with the ball', () => {
    expect(outfieldClip(1, true)).toBe('jog');
  });

  it('keeps short off-ball shuffles as walks and fast carries as runs', () => {
    expect(outfieldClip(1)).toBe('walk');
    expect(outfieldClip(5, true)).toBe('run');
  });
});

describe('match support movement', () => {
  it('lets midfielders support the ball while keeping the striker high', () => {
    const base = [0, 0] as const, ball = [20, 10] as const;
    const midfielder = offBallPosition('hM1', base, ball, 1);
    const striker = offBallPosition('hS1', base, ball, 1);
    expect(midfielder[0]).toBeGreaterThan(striker[0]);
    expect(striker[0]).toBeLessThanOrEqual(1);
    expect(offBallPosition('hK', base, ball, 1)).toEqual(base);
  });

  it('mirrors support movement with the attack direction and tracks carrier handoffs', () => {
    expect(offBallPosition('hM1', [0, 0], [-20, 0], -1)[0]).toBeLessThan(0);
    const segments: { t0: number; carry?: string }[] = [
      { t0: 0, carry: 'C' },
      { t0: 1 },
      { t0: 2, carry: 'A' },
    ];
    expect(activeCarrier(segments, 0.8)).toBe('C');
    expect(activeCarrier(segments, 1.5)).toBeNull();
    expect(activeCarrier(segments, 2)).toBe('A');
  });
});
