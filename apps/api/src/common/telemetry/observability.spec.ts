import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createObservabilitySdk, recordHttpRequest } from './observability.js';

const originalPort = process.env.API_METRICS_PORT;

afterEach(() => {
  if (originalPort === undefined) delete process.env.API_METRICS_PORT;
  else process.env.API_METRICS_PORT = originalPort;
});

describe('API Prometheus metrics', () => {
  it('exports HTTP request counters from the OpenTelemetry SDK', async () => {
    const port = await findAvailablePort();
    process.env.API_METRICS_PORT = String(port);
    const sdk = createObservabilitySdk();
    sdk.start();
    try {
      recordHttpRequest(12, { 'http.request.method': 'GET', 'http.response.status_code': 200 });
      const response = await fetch(`http://localhost:${port}/metrics`);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).toContain('http_server_request_count');
      expect(body).toContain('http_request_method="GET"');
    } finally {
      await sdk.shutdown();
    }
  });
});

async function findAvailablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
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
