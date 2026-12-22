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

  it('requires separate admin secrets outside local development', () => {
    const baseEnvironment = {
      DATABASE_URL: 'postgresql://creator:creator@localhost:5432/creator_membership',
      REDIS_URL: 'redis://localhost:6379',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY: 'minioadmin',
      S3_SECRET_KEY: 'minioadmin',
      S3_BUCKET: 'creator-media',
      AUTH_ACCESS_TOKEN_SECRET: 'locally-generated-test-secret-that-is-long-enough',
    } as const;
    expect(() => loadConfig({ ...baseEnvironment, APP_ENV: 'production' })).toThrow(
      'ADMIN_SESSION_SECRET is required outside local development',
    );
    expect(
      loadConfig({
        ...baseEnvironment,
        APP_ENV: 'production',
        ADMIN_SESSION_SECRET: 'separate-admin-session-secret-at-least-32-bytes',
        ADMIN_TOTP_ENCRYPTION_KEY: '11'.repeat(32),
      }).APP_ENV,
    ).toBe('production');
  });
});
