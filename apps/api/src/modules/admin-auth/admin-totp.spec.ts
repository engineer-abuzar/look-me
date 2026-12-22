import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  totpCodeAt,
  verifyTotpCode,
} from './admin-totp.js';

describe('administrator TOTP', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('matches the RFC 6238 SHA-1 test vector', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const now = new Date(59_000);
    expect(totpCodeAt(secret, now)).toBe('287082');
    expect(verifyTotpCode(secret, '287082', now)).toBe(true);
    expect(verifyTotpCode(secret, '287083', now)).toBe(false);
  });

  it('generates a valid 160-bit base32 secret accepted by the TOTP verifier', () => {
    const secret = generateTotpSecret();
    const now = new Date();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(verifyTotpCode(secret, totpCodeAt(secret, now), now)).toBe(true);
  });

  it('encrypts and decrypts the secret with authenticated encryption', () => {
    vi.stubEnv('ADMIN_TOTP_ENCRYPTION_KEY', '11'.repeat(32));
    const encrypted = encryptTotpSecret('JBSWY3DPEHPK3PXP');
    expect(encrypted).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptTotpSecret(encrypted)).toBe('JBSWY3DPEHPK3PXP');
    const [version, iv, tag, ciphertext] = encrypted.split(':');
    if (!version || !iv || !tag || !ciphertext) throw new Error('Encrypted secret is malformed');
    const alteredTag = `${tag[0] === 'A' ? 'B' : 'A'}${tag.slice(1)}`;
    expect(() => decryptTotpSecret([version, iv, alteredTag, ciphertext].join(':'))).toThrow();
  });
});
