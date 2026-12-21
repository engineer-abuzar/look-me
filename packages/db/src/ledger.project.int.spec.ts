import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakeClock } from '@creator/domain';
import { createPrismaClient } from './client.js';
import { LedgerService } from './ledger.js';

const prisma = createPrismaClient();
const rollback = new Error('rollback project database ledger test');

describe('LedgerService on the configured project database', () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is required for project PostgreSQL integration tests');
    }
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('serializes concurrent identical postings and rolls all fixture rows back', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: `ledger-project-${randomUUID()}@example.invalid`,
            displayName: 'Ledger Project Integration',
            adultConfirmedAt: new FakeClock(Date.UTC(2026, 11, 21)).now(),
          },
        });
        const [source, target] = await Promise.all([
          tx.ledgerAccount.create({
            data: { kind: 'USER_SPENDABLE', balance: 100n, userId: user.id },
          }),
          tx.ledgerAccount.create({ data: { kind: 'PLATFORM_FEE', balance: 0n, userId: null } }),
        ]);
        const service = new LedgerService(prisma);
        const posting = {
          type: 'PROJECT_CONCURRENCY_TEST',
          idempotencyKey: `project-test:${randomUUID()}`,
          refType: 'ADJUSTMENT',
          refId: user.id,
          entries: [
            { accountId: source.id, amount: -100n },
            { accountId: target.id, amount: 100n },
          ],
        } as const;
        const results = await Promise.all([service.post(tx, posting), service.post(tx, posting)]);
        const [first, second] = results;
        if (!first || !second) throw new Error('Expected two ledger posting results');

        expect(second.txId).toBe(first.txId);
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(
          await tx.ledgerTransaction.count({ where: { idempotencyKey: posting.idempotencyKey } }),
        ).toBe(1);
        expect(await tx.ledgerEntry.count({ where: { txId: first.txId } })).toBe(2);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
