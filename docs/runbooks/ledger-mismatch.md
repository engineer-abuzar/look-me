# Ledger reconciliation mismatch

1. Confirm the mismatch in the reconciliation alert and the affected account IDs.
2. Pause payouts.
3. Compare `LedgerAccount.balance` with the sum of `LedgerEntry.amount` for affected accounts.
4. Do not edit ledger rows or balances.
5. Record the cause and create a reviewed reversing/admin adjustment transaction if authorized.
