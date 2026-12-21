import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { FakeClock } from './clock.js';
import { assertBalanced } from './ledger.js';

describe('assertBalanced', () => {
  it('accepts a zero-sum integer-credit posting', () => {
    expect(() =>
      assertBalanced([
        { accountId: 'from', amount: -100n },
        { accountId: 'to', amount: 100n },
      ]),
    ).not.toThrow();
  });

  it('rejects an unbalanced posting', () => {
    expect(() =>
      assertBalanced([
        { accountId: 'from', amount: -100n },
        { accountId: 'to', amount: 99n },
      ]),
    ).toThrow('Ledger transaction must sum to zero');
  });

  it('accepts every generated zero-sum integer-credit posting', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: 1n, max: 1_000_000n }), (amount) => {
        expect(() =>
          assertBalanced([
            { accountId: 'from', amount },
            { accountId: 'to', amount: -amount },
          ]),
        ).not.toThrow();
      }),
      { numRuns: 250 },
    );
  });

  it('rejects every generated non-zero sum', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: 1n, max: 1_000_000n }), (amount) => {
        expect(() =>
          assertBalanced([
            { accountId: 'from', amount },
            { accountId: 'to', amount },
          ]),
        ).toThrow('Ledger transaction must sum to zero');
      }),
      { numRuns: 250 },
    );
  });
});

describe('FakeClock', () => {
  it('returns isolated dates and advances by the requested duration', () => {
    const clock = new FakeClock(new Date('2026-01-01T00:00:00.000Z'));
    const first = clock.now();
    first.setFullYear(1990);
    clock.advance(1_500);
    expect(clock.now().toISOString()).toBe('2026-01-01T00:00:01.500Z');
  });

  it('supports setting a specific time and rejects invalid values', () => {
    const clock = new FakeClock(0);
    clock.set(new Date('2026-12-21T00:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(() => clock.advance(Number.NaN)).toThrow(RangeError);
    expect(() => new FakeClock(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
