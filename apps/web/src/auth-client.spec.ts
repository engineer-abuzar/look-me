import { afterEach, describe, expect, it, vi } from 'vitest';
import { login, register } from './auth-client.js';

const response = {
  accessToken: 'signed-access-token',
  refreshToken: 'opaque-refresh-token-value-that-is-long-enough',
  accessTokenExpiresIn: 900,
  refreshTokenExpiresIn: 2_592_000,
  user: { id: 'user-1', email: 'person@example.test', displayName: 'Person' },
};

describe('web authentication API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the 18+ registration declaration to the live registration endpoint', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(new Response(JSON.stringify(response), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await register({
      email: 'person@example.test',
      displayName: 'Person',
      password: 'Correct-Horse-Battery-9!',
      adultConfirmed: true,
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/auth\/register$/);
    expect(init?.method).toBe('POST');
    expect(init?.body).toContain('adultConfirmed');
    expect(result.user.email).toBe('person@example.test');
  });

  it('uses the API validation response for sign-in failures', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            status: 401,
            code: 'INVALID_CREDENTIALS',
            title: 'Email or password is invalid',
          }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(login({ email: 'person@example.test', password: 'bad' })).rejects.toThrow(
      'Email or password is invalid',
    );
  });
});
