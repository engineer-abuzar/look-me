import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('rejects missing required configuration', () => {
    expect(() => loadConfig({})).toThrow('Invalid application configuration');
  });

  it('accepts the local service configuration', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://creator:creator@localhost:5432/creator_membership',
      REDIS_URL: 'redis://localhost:6379',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY: 'minioadmin',
      S3_SECRET_KEY: 'minioadmin',
      S3_BUCKET: 'creator-media',
      AUTH_ACCESS_TOKEN_SECRET: 'locally-generated-test-secret-that-is-long-enough',
      LOG_LEVEL: 'info',
      APP_ENV: 'local',
    });
    expect(config.APP_ENV).toBe('local');
    expect(config.TRUST_PROXY_HOPS).toBe(0);
  });
});
