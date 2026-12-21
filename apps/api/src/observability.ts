import { NodeSDK } from '@opentelemetry/sdk-node';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { metrics } from '@opentelemetry/api';

export function createObservabilitySdk(): NodeSDK {
  const port = parseMetricsPort(process.env.API_METRICS_PORT ?? '9464');
  return new NodeSDK({
    serviceName: 'creator-membership-api',
    metricReaders: [new PrometheusExporter({ port })],
  });
}

function parseMetricsPort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_METRICS_PORT must be an integer from 1 to 65535');
  }
  return port;
}

let requestCount: ReturnType<ReturnType<typeof metrics.getMeter>['createCounter']> | undefined;
let requestDuration: ReturnType<ReturnType<typeof metrics.getMeter>['createHistogram']> | undefined;

export function recordHttpRequest(
  durationMs: number,
  attributes: { 'http.request.method': string; 'http.response.status_code': number },
): void {
  const meter = metrics.getMeter('creator-membership-api');
  requestCount ??= meter.createCounter('http.server.request.count', {
    description: 'Completed HTTP requests',
    unit: '{request}',
  });
  requestDuration ??= meter.createHistogram('http.server.request.duration', {
    description: 'HTTP request duration',
    unit: 'ms',
    advice: { explicitBucketBoundaries: [5, 10, 25, 50, 100, 250, 500, 1000, 5000] },
  });
  requestCount.add(1, attributes);
  requestDuration.record(durationMs, attributes);
}
