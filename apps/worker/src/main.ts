import { createPrismaClient } from '@creator/db';
import { SystemClock } from '@creator/domain';
import pino from 'pino';
import { WorkerRuntime } from './jobs.js';
import { Redis } from 'ioredis';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const prisma = createPrismaClient();
const runtime = new WorkerRuntime(prisma, new SystemClock(), logger);
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
let stopped = false;

async function loop(): Promise<void> {
  while (!stopped) {
    await runtime.relayOutboxBatch();
    await runtime.recoverStuckJobs();
    await runtime.claimDueJobs();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

process.once('SIGTERM', () => {
  stopped = true;
  redis.disconnect();
  void prisma.$disconnect();
});
process.once('SIGINT', () => {
  stopped = true;
  redis.disconnect();
  void prisma.$disconnect();
});

loop().catch((error: unknown) => {
  logger.error({ event: 'worker.loop.failed', error }, 'worker loop failed');
  process.exitCode = 1;
});
