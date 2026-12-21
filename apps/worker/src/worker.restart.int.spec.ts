import { spawn, type ChildProcess } from 'node:child_process';
import { createPrismaClient } from '@creator/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const prisma = createPrismaClient();

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
function stopProcess(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    child.once('exit', () => resolve());
    child.once('error', reject);
    child.kill('SIGTERM');
  });
}

async function waitForCompletion(timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [job, event] = await Promise.all([
      prisma.scheduledJob.findUnique({ where: { dedupeKey: 'test:physical-restart' } }),
      prisma.outboxEvent.findFirst({
        where: { aggregateId: 'restart', publishedAt: { not: null } },
      }),
    ]);
    if (job?.status === 'DONE' && event) return;
    await wait(100);
  }
  throw new Error('Worker process did not complete recovered work');
}

describe('worker process restart recovery', () => {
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

  it('executes expired persisted work in a new worker process and does not repeat completed work', async () => {
    await prisma.scheduledJob.create({
      data: {
        type: 'TEST_STUCK_JOB',
        runAt: new Date(Date.now() - 60_000),
        payload: {},
        dedupeKey: 'test:physical-restart',
        status: 'RUNNING',
        lockedBy: 'worker-before-restart',
        lockedAt: new Date(Date.now() - 10 * 60_000),
      },
    });
    await prisma.outboxEvent.create({
      data: { type: 'TEST_OUTBOX', aggregateType: 'TEST', aggregateId: 'restart', payload: {} },
    });

    const worker = spawn(process.execPath, ['--import', 'tsx', 'src/restart-test-worker.ts'], {
      cwd: process.cwd(),
      env: process.env,
      stdio: 'ignore',
    });
    await waitForCompletion();
    await stopProcess(worker);

    const publishedAt = (
      await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: 'restart' } })
    ).publishedAt;
    const job = await prisma.scheduledJob.findUniqueOrThrow({
      where: { dedupeKey: 'test:physical-restart' },
    });
    expect(job.status).toBe('DONE');
    expect(job.attempts).toBe(1);

    const secondWorker = spawn(
      process.execPath,
      ['--import', 'tsx', 'src/restart-test-worker.ts'],
      {
        cwd: process.cwd(),
        env: process.env,
        stdio: 'ignore',
      },
    );
    await wait(500);
    await stopProcess(secondWorker);
    expect(
      (await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: 'restart' } }))
        .publishedAt,
    ).toEqual(publishedAt);
    expect(
      (
        await prisma.scheduledJob.findUniqueOrThrow({
          where: { dedupeKey: 'test:physical-restart' },
        })
      ).attempts,
    ).toBe(1);
  }, 15_000);
});
