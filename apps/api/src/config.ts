import { z } from 'zod';

export const AppConfig = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  APP_ENV: z.enum(['local', 'development', 'staging', 'production']).default('local'),
});

export type AppConfig = z.infer<typeof AppConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = AppConfig.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid application configuration: ${result.error.message}`);
  }
  return result.data;
}
