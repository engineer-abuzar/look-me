import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function encryptTotpSecret(secret: string): string {
  const key = totpEncryptionKey();
  const normalized = normalizeBase32(secret);
  decodeBase32(normalized);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

export function decryptTotpSecret(encryptedSecret: string): string {
  const [version, encodedIv, encodedTag, encodedCiphertext, extra] = encryptedSecret.split(':');
  if (version !== 'v1' || !encodedIv || !encodedTag || !encodedCiphertext || extra !== undefined) {
    throw new Error('Stored administrator TOTP secret has an invalid format');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    totpEncryptionKey(),
    Buffer.from(encodedIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  const normalized = normalizeBase32(plaintext);
  decodeBase32(normalized);
  return normalized;
}

export function verifyTotpCode(secret: string, code: string, now: Date): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const key = decodeBase32(normalizeBase32(secret));
  const currentStep = Math.floor(now.getTime() / (TOTP_PERIOD_SECONDS * 1000));
  const supplied = Buffer.from(code, 'ascii');
  for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
    const expected = Buffer.from(totpCodeForStep(key, step), 'ascii');
    if (timingSafeEqual(supplied, expected)) return true;
  }
  return false;
}

export function totpCodeAt(secret: string, now: Date): string {
  const key = decodeBase32(normalizeBase32(secret));
  const step = Math.floor(now.getTime() / (TOTP_PERIOD_SECONDS * 1000));
  return totpCodeForStep(key, step);
}

function totpCodeForStep(key: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

function normalizeBase32(secret: string): string {
  return secret.replace(/=+$/, '').toUpperCase();
}

function encodeBase32(value: Buffer): string {
  let accumulator = 0;
  let bitsAvailable = 0;
  let encoded = '';
  for (const byte of value) {
    accumulator = (accumulator << 8) | byte;
    bitsAvailable += 8;
    while (bitsAvailable >= 5) {
      bitsAvailable -= 5;
      encoded += BASE32_ALPHABET[(accumulator >> bitsAvailable) & 0x1f];
      accumulator &= (1 << bitsAvailable) - 1;
    }
  }
  if (bitsAvailable > 0) {
    encoded += BASE32_ALPHABET[(accumulator << (5 - bitsAvailable)) & 0x1f];
  }
  return encoded;
}

function decodeBase32(value: string): Buffer {
  if (!value || !/^[A-Z2-7]+$/.test(value)) {
    throw new Error('Administrator TOTP secret is not valid base32');
  }
  let accumulator = 0;
  let bitsAvailable = 0;
  const bytes: number[] = [];
  for (const character of value) {
    accumulator = (accumulator << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(character);
    bitsAvailable += 5;
    if (bitsAvailable >= 8) {
      bitsAvailable -= 8;
      bytes.push((accumulator >> bitsAvailable) & 0xff);
      accumulator &= (1 << bitsAvailable) - 1;
    }
  }
  if (bitsAvailable > 0 && accumulator !== 0) {
    throw new Error('Administrator TOTP secret has invalid base32 padding');
  }
  return Buffer.from(bytes);
}

function totpEncryptionKey(): Buffer {
  const value = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
  if (!value || !/^[\da-f]{64}$/i.test(value)) {
    throw new Error('ADMIN_TOTP_ENCRYPTION_KEY must be configured as 64 hexadecimal characters');
  }
  return Buffer.from(value, 'hex');
}
