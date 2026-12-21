import { randomUUID } from 'node:crypto';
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

    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "LedgerTransaction" ("id", "type", "idempotencyKey", "refType", "refId", "memo")
      VALUES (
        ${randomUUID()},
        ${input.type},
        ${input.idempotencyKey},
        ${input.refType},
        ${input.refId},
        ${input.memo ?? null}
      )
      ON CONFLICT ("idempotencyKey") DO NOTHING
      RETURNING id
    `;
    const transactionId = inserted[0]?.id;
    if (!transactionId) {
      const replayed = await tx.ledgerTransaction.findUniqueOrThrow({
        where: { idempotencyKey: input.idempotencyKey },
      });
      return { txId: replayed.id, replayed: true };
    }

    await tx.ledgerEntry.createMany({
      data: input.entries.map((entry) => ({
        txId: transactionId,
        accountId: entry.accountId,
        amount: entry.amount,
      })),
    });

    return { txId: transactionId, replayed: false };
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
