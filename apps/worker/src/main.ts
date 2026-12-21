import { createPrismaClient } from '@creator/db';
import { SystemClock } from '@creator/domain';
import pino from 'pino';
import { WorkerRuntime } from './runtime/worker-runtime.js';
import { Redis } from 'ioredis';
import { createObservabilitySdk } from './telemetry/observability.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const observability = createObservabilitySdk();
observability.start();
const prisma = createPrismaClient();
const runtime = new WorkerRuntime(prisma, new SystemClock(), logger);
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
let stopped = false;

async function loop(): Promise<void> {
  while (!stopped) {
    await runtime.runOnce();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

function stop(): void {
  stopped = true;
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

loop()
  .catch((error: unknown) => {
    logger.error({ event: 'worker.loop.failed', error }, 'worker loop failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    redis.disconnect();
    await prisma.$disconnect();
    await observability.shutdown();
  });
