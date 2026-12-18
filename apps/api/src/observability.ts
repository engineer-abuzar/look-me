import { NodeSDK } from '@opentelemetry/sdk-node';

export function createObservabilitySdk(): NodeSDK {
  return new NodeSDK({
    serviceName: 'creator-membership-api',
  });
}
