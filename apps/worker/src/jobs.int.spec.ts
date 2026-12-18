import { createPrismaClient } from '@creator/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SystemClock } from '@creator/domain';
import { WorkerRuntime } from './jobs.js';

const prisma = createPrismaClient();

describe('WorkerRuntime durable jobs', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.scheduledJob.deleteMany();
    await prisma.outboxEvent.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('claims a due job and recovers it after a worker restart', async () => {
    const clock = new SystemClock();
    await prisma.scheduledJob.create({
      data: {
        type: 'TEST_JOB',
        runAt: new Date(clock.now().getTime() - 1000),
        payload: {},
        dedupeKey: 'test:restart-recovery',
      },
    });

    const runtime = new WorkerRuntime(prisma, clock);
    const claimed = await runtime.claimDueJobs(10, 'worker-a');
    expect(claimed).toHaveLength(1);

    await prisma.scheduledJob.update({
      where: { id: claimed[0]!.id },
      data: { lockedAt: new Date(clock.now().getTime() - 10 * 60_000) },
    });
    expect(await runtime.recoverStuckJobs()).toBe(1);

    const reclaimed = await runtime.claimDueJobs(10, 'worker-b');
    expect(reclaimed).toHaveLength(1);
  });

  it('relays an outbox event once and leaves a published event untouched', async () => {
    await prisma.outboxEvent.create({
      data: {
        type: 'TEST_EVENT',
        aggregateType: 'TEST',
        aggregateId: 'test',
        payload: {},
      },
    });
    const runtime = new WorkerRuntime(prisma, new SystemClock());

    expect(await runtime.relayOutboxBatch()).toBe(1);
    expect(await runtime.relayOutboxBatch()).toBe(0);
  });
});
