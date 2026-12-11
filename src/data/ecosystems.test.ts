import { describe, expect, it } from 'vitest';
import { ECOSYSTEMS, opponentKit, resolveClubs } from './ecosystems';

describe('league clubs', () => {
  it('has eight distinct clubs with distinct kit patterns, all below the unlock stat', () => {
    expect(ECOSYSTEMS).toHaveLength(8);
    for (const k of ['id', 'name', 'code', 'pattern'] as const) expect(new Set(ECOSYSTEMS.map(e => e[k])).size).toBe(8);
    for (const e of ECOSYSTEMS) expect(e.strength).toBeLessThan(80);
  });
  it('never dresses the opponent in your colour', () => { for (const a of ECOSYSTEMS) for (const b of ECOSYSTEMS) if (a !== b) expect(opponentKit(b, a.color)).not.toBe(a.color); });
});
describe('resolveClubs', () => {
  it('reads both clubs from the address', () => { const r = resolveClubs('?club=ekubo&opp=ready'); expect(r.you.name).toBe('EKUBO'); expect(r.them.name).toBe('READY'); });
  it('falls back to the default clubs', () => { expect(resolveClubs('').you.name).toBeTruthy(); });
});
