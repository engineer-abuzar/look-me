import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentAdmin, loginAdmin, logoutAdmin } from './admin-auth-client';

const sessionResponse = { admin: { id: 'admin-1', email: 'admin@example.test' } };

describe('admin authentication API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('submits the password and TOTP code without storing session credentials in the browser', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(new Response(JSON.stringify(sessionResponse), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      loginAdmin({
        email: 'admin@example.test',
        password: 'a-secure-password',
        totpCode: '012345',
      }),
    ).resolves.toEqual(sessionResponse);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/admin\/auth\/login$/);
    expect(init?.credentials).toBe('include');
    expect(init?.body).toContain('"totpCode":"012345"');
  });

  it('restores and revokes the HTTP-only cookie session through the admin endpoints', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(JSON.stringify(sessionResponse), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ loggedOut: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(currentAdmin()).resolves.toEqual(sessionResponse);
    await expect(logoutAdmin()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('include');
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
    });
  });

  it('surfaces rejected credentials from the admin API', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            status: 401,
            code: 'INVALID_CREDENTIALS',
            title: 'Sign-in failed',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      loginAdmin({
        email: 'admin@example.test',
        password: 'wrong-password',
        totpCode: '000000',
      }),
    ).rejects.toThrow('Sign-in failed');
  });
});
