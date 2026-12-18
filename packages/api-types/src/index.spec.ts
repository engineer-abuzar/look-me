import { describe, expect, it } from 'vitest';
import { HealthResponse, ProblemDetails } from './index.js';

describe('shared API schemas', () => {
  it('validates health responses', () => {
    expect(HealthResponse.parse({ status: 'ok', service: 'api' }).status).toBe('ok');
  });

  it('validates problem+json responses', () => {
    expect(
      ProblemDetails.parse({
        title: 'Not found',
        status: 404,
        code: 'NOT_FOUND',
      }).code,
    ).toBe('NOT_FOUND');
  });
});
