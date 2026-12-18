import { describe, expect, it } from 'vitest';
import pino from 'pino';
import { PINO_REDACTION_PATHS } from './redaction.js';

describe('Pino secret redaction', () => {
  it('redacts passwords, tokens, cookies and signed URLs', () => {
    expect(PINO_REDACTION_PATHS).toContain('req.headers.authorization');
    expect(PINO_REDACTION_PATHS).toContain('*.password');
    expect(PINO_REDACTION_PATHS).toContain('*.refreshToken');
    expect(PINO_REDACTION_PATHS).toContain('*.signedUrl');

    const chunks: string[] = [];
    const logger = pino(
      { redact: { paths: [...PINO_REDACTION_PATHS], censor: '[redacted]' } },
      {
        write(chunk: string) {
          chunks.push(chunk);
        },
      },
    );
    logger.info({
      password: 'secret',
      refreshToken: 'secret',
      signedUrl: 'https://example.invalid/signed',
    });
    const output = chunks.join('');
    expect(output).not.toContain('"secret"');
    expect(output).toContain('[redacted]');
  });
});
