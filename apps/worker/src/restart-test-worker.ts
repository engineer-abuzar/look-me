import { createPrismaClient } from '@creator/db';
import { SystemClock } from '@creator/domain';
import { WorkerRuntime } from './runtime/worker-runtime.js';
import type { WorkerHandlers } from './runtime/types.js';

const prisma = createPrismaClient();
const handlers: WorkerHandlers = {
  outbox: new Map([['TEST_OUTBOX', async () => undefined]]),
  jobs: new Map([['TEST_STUCK_JOB', async () => undefined]]),
};
const runtime = new WorkerRuntime(prisma, new SystemClock(), undefined, handlers);
let stopping = false;
process.once('SIGTERM', () => {
  stopping = true;
});
process.once('SIGINT', () => {
  stopping = true;
});

try {
  do {
    await runtime.runOnce();
    if (!stopping) await new Promise((resolve) => setTimeout(resolve, 100));
  } while (!stopping);
} finally {
  await prisma.$disconnect();
}
