import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreatorApiError, getCreatorApplication, submitCreatorApplication } from './creator-api.js';

const application = {
  handle: 'maker',
  bio: 'A maker',
  about: 'About the maker',
  categories: ['art'],
  status: 'PENDING_VERIFICATION',
  payoutKycStatus: 'NOT_STARTED',
  createdAt: '2026-12-21T00:00:00.000Z',
} as const;

const input = {
  handle: ' maker ',
  bio: ' A maker ',
  about: ' About the maker ',
  categories: [' art '],
};

describe('creator onboarding API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads the authenticated user’s application status from the API', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(new Response(JSON.stringify(application), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await getCreatorApplication('access-token');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/me\/creator$/);
    expect(init?.headers).toEqual({ Authorization: 'Bearer access-token' });
    expect(result.status).toBe('PENDING_VERIFICATION');
  });

  it('submits the shared strict contract and returns the persisted response', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(new Response(JSON.stringify(application), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await submitCreatorApplication('access-token', input);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer access-token' });
    expect(init?.body).toBe(
      JSON.stringify({
        handle: 'maker',
        bio: 'A maker',
        about: 'About the maker',
        categories: ['art'],
      }),
    );
    expect(result.payoutKycStatus).toBe('NOT_STARTED');
  });

  it('does not send invalid application details and reports persisted API errors', async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      submitCreatorApplication('access-token', { ...input, categories: [] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          title: 'Conflict',
          status: 409,
          code: 'CREATOR_PROFILE_EXISTS',
          detail: 'Already applied',
        }),
        { status: 409 },
      ),
    );
    await expect(submitCreatorApplication('access-token', input)).rejects.toEqual(
      expect.objectContaining<Partial<CreatorApiError>>({
        status: 409,
        message: 'Already applied',
      }),
    );
  });
});
