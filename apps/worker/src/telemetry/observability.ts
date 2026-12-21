import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { NodeSDK } from '@opentelemetry/sdk-node';

export function createObservabilitySdk(): NodeSDK {
  const port = parseMetricsPort(process.env.WORKER_METRICS_PORT ?? '9465');
  return new NodeSDK({
    serviceName: 'creator-membership-worker',
    metricReaders: [new PrometheusExporter({ port })],
  });
}

function parseMetricsPort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('WORKER_METRICS_PORT must be an integer from 1 to 65535');
  }
  return port;
}
