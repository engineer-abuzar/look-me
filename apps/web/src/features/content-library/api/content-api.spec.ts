import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContentApiError, getCreatorTextPosts } from './content-api';

const posts = [
  {
    id: 'post-1',
    creatorId: 'creator-1',
    type: 'TEXT',
    body: 'A published text post',
    access: 'PUBLIC',
    status: 'PUBLISHED',
    publishedAt: '2026-12-21T12:00:00.000Z',
    createdAt: '2026-12-21T12:00:00.000Z',
  },
] as const;
const page = { items: posts, nextCursor: null };

describe('content library API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads published posts using the authenticated creator posts endpoint', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockImplementation(async () => new Response(JSON.stringify(page), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getCreatorTextPosts('creator-token')).resolves.toEqual(page);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/creator\/posts$/);
    expect(init?.headers).toEqual({ Authorization: 'Bearer creator-token' });

    await getCreatorTextPosts('creator-token', 'next-post');
    const [nextPageUrl] = fetchMock.mock.calls[1] ?? [];
    expect(nextPageUrl).toMatch(/\/creator\/posts\?cursor=next-post$/);
  });

  it('surfaces API errors and rejects malformed response data', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            title: 'Forbidden',
            status: 403,
            code: 'CREATOR_PROFILE_NOT_ACTIVE',
            detail: 'An active creator profile is required',
          }),
          { status: 403 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [{ ...posts[0], access: 'MEMBERS' }], nextCursor: null }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getCreatorTextPosts('creator-token')).rejects.toEqual(
      expect.objectContaining<Partial<ContentApiError>>({
        status: 403,
        message: 'An active creator profile is required',
      }),
    );
    await expect(getCreatorTextPosts('creator-token')).rejects.toThrow();
  });
});
