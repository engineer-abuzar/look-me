import { createInterface } from 'node:readline/promises';
import { createPrismaClient } from '@creator/db';
import { ADMIN_ROLE_LABELS } from './admin-provisioning.js';
import type { AdminRoleLabel } from './admin-provisioning.js';
import { provisionAdminAccount } from './admin-provisioning.js';

async function main(): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Administrator provisioning requires an interactive terminal');
  }
  if (process.argv.length > 2) {
    throw new Error('This command accepts no arguments; enter credentials at its prompts');
  }
  requireAdminSecrets();

  const emailInput = await promptLine('Administrator email: ');
  const roleInput = await promptLine(`Schema role label (${ADMIN_ROLE_LABELS.join(', ')}): `);
  if (!isAdminRoleLabel(roleInput)) {
    throw new Error('Choose one of the listed schema role labels');
  }
  process.stdout.write(
    'Role is stored as a schema label only; role-based authorization is not implemented.\n',
  );

  const password = await promptHidden('Password (12-128 characters): ');
  const confirmation = await promptHidden('Confirm password: ');
  if (password !== confirmation) throw new Error('Passwords do not match');

  const prisma = createPrismaClient();
  try {
    const admin = await provisionAdminAccount(prisma, {
      email: emailInput,
      password,
      role: roleInput,
    });
    process.stdout.write(
      [
        '\nAdministrator provisioned.',
        'Add this account to an authenticator now. This setup information is shown once:',
        admin.authenticatorUri,
        `Manual TOTP secret: ${admin.totpSecret}`,
        'Do not copy this output into logs or share it over an untrusted channel.',
        '',
      ].join('\n'),
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function promptLine(query: string): Promise<string> {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await reader.question(query)).trim();
  } finally {
    reader.close();
  }
}

async function promptHidden(query: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) throw new Error('Hidden password input requires an interactive terminal');
  process.stdout.write(query);
  input.setRawMode(true);
  input.setEncoding('utf8');
  input.resume();

  return new Promise<string>((resolve, reject) => {
    let value = '';
    const finish = (error?: Error): void => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string): void => {
      for (const character of chunk) {
        if (character === '\u0003' || character === '\u0004') {
          finish(new Error('Administrator provisioning cancelled'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = Array.from(value).slice(0, -1).join('');
        } else if (character >= ' ') {
          value += character;
        }
      }
    };
    input.on('data', onData);
  });
}

function requireAdminSecrets(): void {
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;
  if (!sessionSecret || Buffer.byteLength(sessionSecret, 'utf8') < 32) {
    throw new Error('ADMIN_SESSION_SECRET must contain at least 32 bytes');
  }
  const totpKey = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
  if (!totpKey || !/^[\da-f]{64}$/i.test(totpKey)) {
    throw new Error('ADMIN_TOTP_ENCRYPTION_KEY must be 64 hexadecimal characters');
  }
}

function isAdminRoleLabel(value: string): value is AdminRoleLabel {
  return (ADMIN_ROLE_LABELS as readonly string[]).includes(value);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Administrator provisioning failed');
  process.exitCode = 1;
});
