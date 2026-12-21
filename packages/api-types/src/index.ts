import { z } from 'zod';

export const ProblemDetails = z.object({
  type: z.string().optional(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: z.string(),
  instance: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
});

export type ProblemDetails = z.infer<typeof ProblemDetails>;

export const HealthResponse = z.object({
  status: z.literal('ok'),
  service: z.literal('api'),
});

export type HealthResponse = z.infer<typeof HealthResponse>;

const Password = z.string().min(12).max(128);
const Email = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

export const RegisterRequest = z
  .object({
    email: Email,
    displayName: z.string().trim().min(1).max(80),
    password: Password,
    adultConfirmed: z.literal(true),
  })
  .strict();
export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const LoginRequest = z
  .object({ email: Email, password: z.string().min(1).max(128) })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequest>;

export const RefreshRequest = z.object({ refreshToken: z.string().min(32).max(256) }).strict();
export type RefreshRequest = z.infer<typeof RefreshRequest>;

export const AuthUser = z.object({ id: z.string(), email: Email, displayName: z.string() });
export type AuthUser = z.infer<typeof AuthUser>;

export const AuthResponse = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  accessTokenExpiresIn: z.literal(900),
  refreshTokenExpiresIn: z.literal(2_592_000),
  user: AuthUser,
});
export type AuthResponse = z.infer<typeof AuthResponse>;
