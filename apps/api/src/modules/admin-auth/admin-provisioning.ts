import { AdminIdentity } from '@creator/api-types';
import type { PrismaClient } from '@creator/db';
import argon2 from 'argon2';
import { encryptTotpSecret, generateTotpSecret } from './admin-totp.js';

export const ADMIN_ROLE_LABELS = ['SUPPORT', 'MODERATOR', 'FINANCE', 'SUPER_ADMIN'] as const;
export type AdminRoleLabel = (typeof ADMIN_ROLE_LABELS)[number];

const TOTP_ISSUER = 'Creator Membership Platform Admin';

export async function provisionAdminAccount(
  prisma: PrismaClient,
  input: { email: string; password: string; role: AdminRoleLabel },
): Promise<{ id: string; email: string; totpSecret: string; authenticatorUri: string }> {
  const email = AdminIdentity.shape.email.parse(input.email);
  if (input.password.length < 12 || input.password.length > 128) {
    throw new Error('Administrator passwords must be between 12 and 128 characters');
  }

  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  const totpSecret = generateTotpSecret();
  const totpSecretEncrypted = encryptTotpSecret(totpSecret);
  const admin = await prisma.adminUser.create({
    data: { email, passwordHash, role: input.role, totpSecretEncrypted },
    select: { id: true, email: true },
  });

  return {
    ...admin,
    totpSecret,
    authenticatorUri: createAuthenticatorUri(email, totpSecret),
  };
}

function createAuthenticatorUri(email: string, secret: string): string {
  const label = encodeURIComponent(`${TOTP_ISSUER}:${email}`);
  const query = new URLSearchParams({
    secret,
    issuer: TOTP_ISSUER,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
