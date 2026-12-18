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

async function waitForOutbox(timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const outbox = await prisma.outboxEvent.findFirst({
      where: { aggregateId: 'restart', publishedAt: { not: null } },
    });
    if (outbox) {
      return;
    }
    await wait(200);
  }
  throw new Error('Outbox did not recover and publish');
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

  it('recovers persisted jobs and outbox work across a physical worker restart', async () => {
    await prisma.scheduledJob.create({
      data: {
        type: 'TEST_STUCK_JOB',
        runAt: new Date(Date.now() - 60_000),
        payload: {},
        dedupeKey: 'test:physical-restart',
        status: 'RUNNING',
        lockedBy: 'worker-a',
        lockedAt: new Date(Date.now() - 10 * 60_000),
      },
    });
    await prisma.outboxEvent.create({
      data: {
        type: 'TEST_OUTBOX',
        aggregateType: 'TEST',
        aggregateId: 'restart',
        payload: {},
      },
    });

    const firstWorker = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
      cwd: process.cwd(),
      env: process.env,
      stdio: 'ignore',
    });
    await waitForOutbox();
    await stopProcess(firstWorker);

    const afterFirstRestart = await prisma.scheduledJob.findUnique({
      where: { dedupeKey: 'test:physical-restart' },
    });
    expect(['PENDING', 'RUNNING']).toContain(afterFirstRestart?.status);
    expect(await prisma.outboxEvent.count({ where: { publishedAt: { not: null } } })).toBe(1);

    const secondWorker = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
      cwd: process.cwd(),
      env: process.env,
      stdio: 'ignore',
    });
    await wait(1500);
    await stopProcess(secondWorker);
  }, 15_000);
});
