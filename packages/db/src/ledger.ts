import { Prisma, PrismaClient } from '../generated/client.js';
import { assertBalanced, type LedgerEntryInput } from '@creator/domain';

export interface LedgerPosting {
  type: string;
  idempotencyKey: string;
  refType: string;
  refId: string;
  memo?: string;
  entries: readonly LedgerEntryInput[];
}

export interface LedgerResult {
  txId: string;
  replayed: boolean;
}

export class LedgerService {
  constructor(private readonly prisma: PrismaClient) {}

  async post(tx: Prisma.TransactionClient, input: LedgerPosting): Promise<LedgerResult> {
    assertBalanced(input.entries);

    const existing = await tx.ledgerTransaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return { txId: existing.id, replayed: true };
    }

    const accountIds = [...new Set(input.entries.map((entry) => entry.accountId))].sort();
    await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM "LedgerAccount" WHERE id = ANY(${accountIds}) ORDER BY id FOR UPDATE`;

    let transaction;
    try {
      transaction = await tx.ledgerTransaction.create({
        data: {
          type: input.type,
          idempotencyKey: input.idempotencyKey,
          refType: input.refType,
          refId: input.refId,
          ...(input.memo === undefined ? {} : { memo: input.memo }),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const replayed = await tx.ledgerTransaction.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (replayed) {
          return { txId: replayed.id, replayed: true };
        }
      }
      throw error;
    }

    await tx.ledgerEntry.createMany({
      data: input.entries.map((entry) => ({
        txId: transaction.id,
        accountId: entry.accountId,
        amount: entry.amount,
      })),
    });

    return { txId: transaction.id, replayed: false };
  }

  async reconciliation(): Promise<{ balanced: boolean; accountMismatchCount: number }> {
    const mismatches = await this.prisma.$queryRaw<Array<{ accountId: string }>>`
      SELECT a.id AS "accountId"
      FROM "LedgerAccount" a
      WHERE a.balance <> COALESCE(
        (SELECT SUM(e.amount) FROM "LedgerEntry" e WHERE e."accountId" = a.id),
        0
      )
    `;
    return { balanced: mismatches.length === 0, accountMismatchCount: mismatches.length };
  }
}
