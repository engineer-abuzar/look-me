import { CreatorTextPostsResponse, ProblemDetails } from '@creator/api-types';
import type { CreatorTextPostsResponse as CreatorTextPostsResponseType } from '@creator/api-types';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v1';

export class ContentApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function getCreatorTextPosts(
  accessToken: string,
  cursor?: string,
): Promise<CreatorTextPostsResponseType> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  const response = await fetch(`${apiBase}/creator/posts${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw await apiError(response);
  return CreatorTextPostsResponse.parse(await response.json());
}

async function apiError(response: Response): Promise<ContentApiError> {
  const result = ProblemDetails.safeParse(await response.json().catch(() => undefined));
  return new ContentApiError(
    response.status,
    result.success
      ? (result.data.detail ?? result.data.title)
      : 'The request could not be completed. Try again.',
  );
}
