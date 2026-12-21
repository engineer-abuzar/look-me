import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { recordWorkerMetric } from './worker-metrics.js';
import { createObservabilitySdk } from './observability.js';

const originalPort = process.env.WORKER_METRICS_PORT;

afterEach(() => {
  if (originalPort === undefined) delete process.env.WORKER_METRICS_PORT;
  else process.env.WORKER_METRICS_PORT = originalPort;
});

describe('worker Prometheus metrics', () => {
  it('exports bounded queue backlog, processed, retry, and dead-letter metrics', async () => {
    const port = await findAvailablePort();
    process.env.WORKER_METRICS_PORT = String(port);
    const sdk = createObservabilitySdk();
    sdk.start();
    try {
      recordWorkerMetric('backlog', 'outbox', 3);
      recordWorkerMetric('processed', 'outbox');
      recordWorkerMetric('retried', 'scheduled_job');
      recordWorkerMetric('dead', 'scheduled_job');
      const response = await fetch(`http://localhost:${port}/metrics`);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).toContain('worker_queue_backlog_bucket');
      expect(body).toContain('worker_items_processed');
      expect(body).toContain('worker_items_retried');
      expect(body).toContain('worker_items_dead');
    } finally {
      await sdk.shutdown();
    }
  });
});

async function findAvailablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, 'localhost', () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    server.close();
    throw new Error('Could not allocate an ephemeral metrics test port');
  }
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return address.port;
}
