import { createPrismaClient } from '@creator/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Clock } from '@creator/domain';
import { WorkerRuntime } from './worker-runtime.js';
import type { WorkerHandlers } from './types.js';

const prisma = createPrismaClient();

class TestClock implements Clock {
  constructor(private value = new Date()) {}
  now(): Date {
    return new Date(this.value);
  }
  advance(milliseconds: number): void {
    this.value = new Date(this.value.getTime() + milliseconds);
  }
}

describe('WorkerRuntime durable processing', () => {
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

  it('executes a due job and persists completion', async () => {
    const clock = new TestClock();
    await prisma.scheduledJob.create({
      data: { type: 'TEST_JOB', runAt: clock.now(), payload: {}, dedupeKey: 'test:job:success' },
    });
    let executions = 0;
    const handlers: WorkerHandlers = {
      outbox: new Map(),
      jobs: new Map([
        [
          'TEST_JOB',
          async () => {
            executions++;
          },
        ],
      ]),
    };
    const runtime = new WorkerRuntime(prisma, clock, undefined, handlers);

    expect(await runtime.runOnce()).toEqual({ outboxProcessed: 0, jobsProcessed: 1 });
    expect(executions).toBe(1);
    expect(
      (await prisma.scheduledJob.findUniqueOrThrow({ where: { dedupeKey: 'test:job:success' } }))
        .status,
    ).toBe('DONE');
    await runtime.runOnce();
    expect(executions).toBe(1);
  });

  it('dispatches an outbox event once and records its published outcome', async () => {
    await prisma.outboxEvent.create({
      data: {
        type: 'TEST_EVENT',
        aggregateType: 'TEST',
        aggregateId: 'event-1',
        payload: {},
        nextAttemptAt: new Date(),
      },
    });
    let executions = 0;
    const handlers: WorkerHandlers = {
      jobs: new Map(),
      outbox: new Map([
        [
          'TEST_EVENT',
          async () => {
            executions++;
          },
        ],
      ]),
    };
    const runtime = new WorkerRuntime(prisma, new TestClock(), undefined, handlers);

    expect(await runtime.processOutboxBatch()).toBe(1);
    expect(await runtime.processOutboxBatch()).toBe(0);
    expect(executions).toBe(1);
    expect((await prisma.outboxEvent.findFirstOrThrow()).publishedAt).not.toBeNull();
  });

  it('uses skip-locked claims so concurrent workers execute a successful event once', async () => {
    await prisma.outboxEvent.create({
      data: {
        type: 'CONCURRENT_EVENT',
        aggregateType: 'TEST',
        aggregateId: 'concurrent-event',
        payload: {},
        nextAttemptAt: new Date(),
      },
    });
    let executions = 0;
    const handler = async (): Promise<void> => {
      executions++;
      await new Promise((resolve) => setTimeout(resolve, 40));
    };
    const handlers: WorkerHandlers = {
      jobs: new Map(),
      outbox: new Map([['CONCURRENT_EVENT', handler]]),
    };
    const workers = [
      new WorkerRuntime(prisma, new TestClock(), undefined, handlers),
      new WorkerRuntime(prisma, new TestClock(), undefined, handlers),
    ];

    await Promise.all(workers.map((worker) => worker.processOutboxBatch()));
    expect(executions).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { publishedAt: { not: null } } })).toBe(1);
  });

  it('retries a failed outbox dispatch and publishes after the handler succeeds', async () => {
    const clock = new TestClock();
    await prisma.outboxEvent.create({
      data: {
        type: 'RETRY_EVENT',
        aggregateType: 'TEST',
        aggregateId: 'retry-event',
        payload: {},
        nextAttemptAt: clock.now(),
      },
    });
    let executions = 0;
    const handlers: WorkerHandlers = {
      jobs: new Map(),
      outbox: new Map([
        [
          'RETRY_EVENT',
          async () => {
            executions++;
            if (executions === 1) throw new Error('private handler detail');
          },
        ],
      ]),
    };
    const runtime = new WorkerRuntime(prisma, clock, undefined, handlers);

    await runtime.processOutboxBatch();
    const retrying = await prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: 'retry-event' },
    });
    expect(retrying.attempts).toBe(1);
    expect(retrying.publishedAt).toBeNull();
    expect(retrying.lastError).toBe('Error');
    clock.advance(31_000);
    await runtime.processOutboxBatch();

    const done = await prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: 'retry-event' },
    });
    expect(executions).toBe(2);
    expect(done.attempts).toBe(2);
    expect(done.publishedAt).not.toBeNull();
  });

  it('moves an outbox event to its terminal dead state after ten failed attempts', async () => {
    const clock = new TestClock();
    await prisma.outboxEvent.create({
      data: {
        type: 'ALWAYS_FAIL_EVENT',
        aggregateType: 'TEST',
        aggregateId: 'dead-event',
        payload: {},
        nextAttemptAt: clock.now(),
      },
    });
    const handlers: WorkerHandlers = {
      jobs: new Map(),
      outbox: new Map([
        [
          'ALWAYS_FAIL_EVENT',
          async () => {
            throw new Error('private detail');
          },
        ],
      ]),
    };
    const runtime = new WorkerRuntime(prisma, clock, undefined, handlers);

    for (let attempt = 1; attempt <= 10; attempt++) {
      await runtime.processOutboxBatch();
      const event = await prisma.outboxEvent.findFirstOrThrow({
        where: { aggregateId: 'dead-event' },
      });
      expect(event.attempts).toBe(attempt);
      if (attempt < 10) {
        expect(event.deadAt).toBeNull();
        clock.advance(3_600_000);
      }
    }
    const exhausted = await prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: 'dead-event' },
    });
    expect(exhausted.deadAt).not.toBeNull();
    expect(exhausted.lastError).toBe('Error');
    expect(exhausted.lockedBy).toBeNull();
  });

  it('uses skip-locked claims so concurrent workers execute a successful job once', async () => {
    await prisma.scheduledJob.create({
      data: {
        type: 'CONCURRENT_JOB',
        runAt: new Date(),
        payload: {},
        dedupeKey: 'test:job:concurrent',
      },
    });
    let executions = 0;
    const handler = async (): Promise<void> => {
      executions++;
      await new Promise((resolve) => setTimeout(resolve, 40));
    };
    const handlers: WorkerHandlers = {
      outbox: new Map(),
      jobs: new Map([['CONCURRENT_JOB', handler]]),
    };
    const workers = [
      new WorkerRuntime(prisma, new TestClock(), undefined, handlers),
      new WorkerRuntime(prisma, new TestClock(), undefined, handlers),
    ];

    await Promise.all(workers.map((worker) => worker.processDueJobs()));
    expect(executions).toBe(1);
    expect(
      (await prisma.scheduledJob.findUniqueOrThrow({ where: { dedupeKey: 'test:job:concurrent' } }))
        .status,
    ).toBe('DONE');
  });

  it('retries failed jobs and moves exhausted jobs to DEAD', async () => {
    const clock = new TestClock();
    await prisma.scheduledJob.create({
      data: { type: 'FAIL_JOB', runAt: clock.now(), payload: {}, dedupeKey: 'test:job:retry' },
    });
    const handlers: WorkerHandlers = {
      outbox: new Map(),
      jobs: new Map([
        [
          'FAIL_JOB',
          async () => {
            throw new Error('private details');
          },
        ],
      ]),
    };
    const runtime = new WorkerRuntime(prisma, clock, undefined, handlers);

    for (let attempt = 1; attempt <= 8; attempt++) {
      await runtime.runOnce();
      const job = await prisma.scheduledJob.findUniqueOrThrow({
        where: { dedupeKey: 'test:job:retry' },
      });
      expect(job.attempts).toBe(attempt);
      if (attempt < 8) {
        expect(job.status).toBe('PENDING');
        clock.advance(3600_000);
      }
    }
    const exhausted = await prisma.scheduledJob.findUniqueOrThrow({
      where: { dedupeKey: 'test:job:retry' },
    });
    expect(exhausted.status).toBe('DEAD');
    expect(exhausted.lastError).toBe('Error');
  });

  it('recovers an expired lease after restart and dispatches the unfinished job', async () => {
    const clock = new TestClock();
    const row = await prisma.scheduledJob.create({
      data: { type: 'RECOVER_JOB', runAt: clock.now(), payload: {}, dedupeKey: 'test:job:restart' },
    });
    const first = new WorkerRuntime(prisma, clock);
    const claimed = await first.claimDueJobs(1);
    expect(claimed).toHaveLength(1);
    await prisma.scheduledJob.update({
      where: { id: row.id },
      data: { lockedAt: new Date(clock.now().getTime() - 6 * 60_000) },
    });

    let executions = 0;
    const handlers: WorkerHandlers = {
      outbox: new Map(),
      jobs: new Map([
        [
          'RECOVER_JOB',
          async () => {
            executions++;
          },
        ],
      ]),
    };
    const restarted = new WorkerRuntime(prisma, clock, undefined, handlers);
    expect(await restarted.runOnce()).toEqual({ outboxProcessed: 0, jobsProcessed: 1 });
    expect(executions).toBe(1);
    expect((await prisma.scheduledJob.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      'DONE',
    );
  });

  it('marks unsupported types dead instead of discarding claimed work', async () => {
    await prisma.scheduledJob.create({
      data: {
        type: 'UNSUPPORTED',
        runAt: new Date('2025-12-31T23:59:00Z'),
        payload: {},
        dedupeKey: 'test:job:unsupported',
      },
    });
    await new WorkerRuntime(prisma, new TestClock()).runOnce();
    expect(
      (
        await prisma.scheduledJob.findUniqueOrThrow({
          where: { dedupeKey: 'test:job:unsupported' },
        })
      ).status,
    ).toBe('DEAD');
  });
});
