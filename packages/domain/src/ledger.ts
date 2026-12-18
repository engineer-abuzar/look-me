export interface LedgerEntryInput {
  accountId: string;
  amount: bigint;
}

export function assertBalanced(entries: readonly LedgerEntryInput[]): void {
  const sum = entries.reduce((total, entry) => total + entry.amount, 0n);
  if (sum !== 0n) {
    throw new Error('Ledger transaction must sum to zero');
  }
  if (entries.some((entry) => entry.amount === 0n)) {
    throw new Error('Ledger entries must be non-zero');
  }
}
