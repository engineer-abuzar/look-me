import { describe, expect, it } from 'vitest';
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
});
