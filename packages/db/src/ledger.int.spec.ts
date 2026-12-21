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
    const migrations = [
      '../../prisma/migrations/20261217000000_init/migration.sql',
      '../../prisma/migrations/20261221000000_m0_http_idempotency/migration.sql',
    ];
    for (const [index, migrationPath] of migrations.entries()) {
      const target = `/tmp/migration-${index}.sql`;
      await container.copyFilesToContainer([{ source: migrationPath, target }]);
      const migration = await container.exec([
        'psql',
        '-U',
        'creator',
        '-d',
        'creator_test',
        '-v',
        'ON_ERROR_STOP=1',
        '-f',
        target,
      ]);
      if (migration.exitCode !== 0) {
        throw new Error(`Migration failed: ${migration.stderr}`);
      }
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
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT', status: 422 });
  });

  it('reclaims an expired processing lease and fences the previous reservation owner', async () => {
    const service = new IdempotencyService(prisma);
    const first = await service.reserve('POST:/test', 'lease-key', 'user-lease', 'request-hash');
    expect(first.kind).toBe('owner');
    if (first.kind !== 'owner') throw new Error('Expected first request to own reservation');

    const row = await prisma.idempotencyKey.findUniqueOrThrow({
      where: { scope_key: { scope: first.scope, key: first.scopedKey } },
    });
    await prisma.idempotencyKey.update({
      where: { id: row.id },
      data: { reservationExpiresAt: new Date(Date.now() - 1) },
    });
    const recovered = await service.reserve(
      'POST:/test',
      'lease-key',
      'user-lease',
      'request-hash',
    );
    expect(recovered.kind).toBe('owner');
    if (recovered.kind !== 'owner') throw new Error('Expected expired reservation to be reclaimed');
    expect(recovered.reservationToken).not.toBe(first.reservationToken);

    await service.release(first);
    expect(await service.complete(recovered, 201, { id: 'stored' }, true)).toBe(true);
    const replay = await service.reserve('POST:/test', 'lease-key', 'user-lease', 'request-hash');
    expect(replay).toMatchObject({
      kind: 'replay',
      responseStatus: 201,
      responseBody: { id: 'stored' },
    });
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
