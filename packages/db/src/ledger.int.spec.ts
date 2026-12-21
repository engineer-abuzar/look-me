import type { PrismaClient } from '../generated/client.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { LedgerService } from './ledger.js';
import { IdempotencyService } from './idempotency.js';
import { createPrismaClient } from './client.js';

let container: StartedPostgreSqlContainer;
let prisma: PrismaClient;

describe('LedgerService with PostgreSQL', () => {
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:19.0-alpine')
      .withDatabase('creator_test')
      .withUsername('creator')
      .withPassword('creator')
      .withStartupTimeout(60_000)
      .start();
    const migrationPath = '../../prisma/migrations/20261217000000_init/migration.sql';
    await container.copyFilesToContainer([{ source: migrationPath, target: '/tmp/migration.sql' }]);
    const migration = await container.exec([
      'psql',
      '-U',
      'creator',
      '-d',
      'creator_test',
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      '/tmp/migration.sql',
    ]);
    if (migration.exitCode !== 0) {
      throw new Error(`Migration failed: ${migration.stderr}`);
    }
    prisma = createPrismaClient(container.getConnectionUri());
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "LedgerEntry", "LedgerTransaction", "LedgerAccount", "IdempotencyKey", "User" CASCADE',
    );
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    if (container) {
      await container.stop();
    }
  });

  it('posts once for the same idempotency key and returns replay result', async () => {
    const user = await prisma.user.create({
      data: {
        email: 'ledger-one@example.invalid',
        displayName: 'Ledger One',
        adultConfirmedAt: new Date(),
      },
    });
    const source = await prisma.ledgerAccount.create({
      data: { kind: 'USER_SPENDABLE', balance: 100n, userId: user.id },
    });
    const target = await prisma.ledgerAccount.create({
      data: { kind: 'PLATFORM_FEE', balance: 0n, userId: null },
    });
    const service = new LedgerService(prisma);

    const first = await prisma.$transaction((tx) =>
      service.post(tx, {
        type: 'TEST_POST',
        idempotencyKey: 'test:one',
        refType: 'ADJUSTMENT',
        refId: 'test',
        entries: [
          { accountId: source.id, amount: -100n },
          { accountId: target.id, amount: 100n },
        ],
      }),
    );
    const second = await prisma.$transaction((tx) =>
      service.post(tx, {
        type: 'TEST_POST',
        idempotencyKey: 'test:one',
        refType: 'ADJUSTMENT',
        refId: 'test',
        entries: [
          { accountId: source.id, amount: -100n },
          { accountId: target.id, amount: 100n },
        ],
      }),
    );

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(await prisma.ledgerTransaction.count({ where: { idempotencyKey: 'test:one' } })).toBe(1);
  });

  it('stores and replays an idempotency record without a hash conflict', async () => {
    const service = new IdempotencyService(prisma);
    const first = await service.check('checkout', 'key-one', 'user-one', 'hash-one');
    await service.storeResponse('checkout', 'key-one', 'user-one', 200, { ok: true });
    const replay = await service.check('checkout', 'key-one', 'user-one', 'hash-one');

    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(replay.responseStatus).toBe(200);

    await expect(
      service.check('checkout', 'key-one', 'user-one', 'different-hash'),
    ).rejects.toThrow('IDEMPOTENCY_CONFLICT');
  });

  it('rejects an unbalanced posting without changing accounts', async () => {
    const user = await prisma.user.create({
      data: {
        email: 'ledger-two@example.invalid',
        displayName: 'Ledger Two',
        adultConfirmedAt: new Date(),
      },
    });
    const source = await prisma.ledgerAccount.create({
      data: { kind: 'USER_SPENDABLE', balance: 100n, userId: user.id },
    });
    const service = new LedgerService(prisma);

    await expect(
      prisma.$transaction((tx) =>
        service.post(tx, {
          type: 'TEST_UNBALANCED',
          idempotencyKey: 'test:unbalanced',
          refType: 'ADJUSTMENT',
          refId: 'test',
          entries: [{ accountId: source.id, amount: 100n }],
        }),
      ),
    ).rejects.toThrow();

    expect(await prisma.ledgerTransaction.count()).toBe(0);
  });

  it('enforces zero-sum and append-only constraints in PostgreSQL', async () => {
    const user = await prisma.user.create({
      data: {
        email: 'ledger-constraints@example.invalid',
        displayName: 'Ledger Constraints',
        adultConfirmedAt: new Date(),
      },
    });
    const account = await prisma.ledgerAccount.create({
      data: { kind: 'USER_SPENDABLE', balance: 0n, userId: user.id },
    });
    const tx = await prisma.ledgerTransaction.create({
      data: {
        type: 'CONSTRAINT_TEST',
        idempotencyKey: 'test:constraints',
        refType: 'ADJUSTMENT',
        refId: 'test',
      },
    });

    await prisma.$transaction(async (database) => {
      await database.ledgerEntry.create({
        data: { txId: tx.id, accountId: account.id, amount: 1n },
      });
      await database.ledgerEntry.create({
        data: { txId: tx.id, accountId: account.id, amount: -1n },
      });
    });

    const entry = await prisma.ledgerEntry.findFirst({ where: { txId: tx.id } });
    expect(entry).not.toBeNull();
    await expect(
      prisma.ledgerEntry.update({
        where: { id: entry!.id },
        data: { amount: 2n },
      }),
    ).rejects.toThrow();

    const unbalancedTx = await prisma.ledgerTransaction.create({
      data: {
        type: 'UNBALANCED_CONSTRAINT_TEST',
        idempotencyKey: 'test:unbalanced-constraints',
        refType: 'ADJUSTMENT',
        refId: 'test',
      },
    });
    await expect(
      prisma.$transaction(async (database) => {
        await database.ledgerEntry.create({
          data: { txId: unbalancedTx.id, accountId: account.id, amount: 1n },
        });
      }),
    ).rejects.toThrow();
  });
});
