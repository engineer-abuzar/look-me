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

export const AdminLoginRequest = z
  .object({
    email: Email,
    password: z.string().min(1).max(128),
    totpCode: z.string().regex(/^\d{6}$/),
  })
  .strict();
export type AdminLoginRequest = z.infer<typeof AdminLoginRequest>;

export const AdminIdentity = z.object({ id: z.string(), email: Email });
export type AdminIdentity = z.infer<typeof AdminIdentity>;

export const AdminAuthSessionResponse = z.object({ admin: AdminIdentity });
export type AdminAuthSessionResponse = z.infer<typeof AdminAuthSessionResponse>;

export const AdminAuthLogoutResponse = z.object({ loggedOut: z.literal(true) });
export type AdminAuthLogoutResponse = z.infer<typeof AdminAuthLogoutResponse>;

export const CreatorApplicationRequest = z
  .object({
    handle: z.string().trim().min(1),
    bio: z.string().trim().min(1),
    about: z.string().trim().min(1),
    categories: z.array(z.string().trim().min(1)).min(1),
  })
  .strict();
export type CreatorApplicationRequest = z.infer<typeof CreatorApplicationRequest>;

export const CreatorApplicationResponse = z.object({
  handle: z.string(),
  bio: z.string().nullable(),
  about: z.string().nullable(),
  categories: z.array(z.string()),
  status: z.enum(['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED']),
  payoutKycStatus: z.enum(['NOT_STARTED', 'PENDING', 'VERIFIED', 'REJECTED']),
  createdAt: z.iso.datetime(),
});
export const CreatorFollowResponse = z
  .object({ creatorId: z.string(), following: z.boolean() })
  .strict();
export type CreatorFollowResponse = z.infer<typeof CreatorFollowResponse>;

export const CreateTextPostRequest = z.object({ body: z.string().trim().min(1) }).strict();
export type CreateTextPostRequest = z.infer<typeof CreateTextPostRequest>;

export const TextPostResponse = z.object({
  id: z.string(),
  creatorId: z.string(),
  type: z.literal('TEXT'),
  body: z.string(),
  access: z.literal('PUBLIC'),
  status: z.enum(['PUBLISHED']),
  publishedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type TextPostResponse = z.infer<typeof TextPostResponse>;
export const CreatorTextPostsQuery = z
  .object({ cursor: z.string().min(1).max(128).optional() })
  .strict();
export type CreatorTextPostsQuery = z.infer<typeof CreatorTextPostsQuery>;
export const CreatorTextPostsResponse = z.object({
  items: z.array(TextPostResponse),
  nextCursor: z.string().nullable(),
});
export type CreatorTextPostsResponse = z.infer<typeof CreatorTextPostsResponse>;
export type CreatorApplicationResponse = z.infer<typeof CreatorApplicationResponse>;
