import {
  CreatorApplicationRequest,
  CreatorApplicationResponse,
  ProblemDetails,
} from '@creator/api-types';
import type {
  CreatorApplicationRequest as CreatorApplicationRequestType,
  CreatorApplicationResponse as CreatorApplicationResponseType,
} from '@creator/api-types';

const viteEnv = (import.meta as ImportMeta & { env: { VITE_API_BASE_URL?: string } }).env;
const apiBase = viteEnv.VITE_API_BASE_URL ?? 'http://localhost:3000/v1';

export class CreatorApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function getCreatorApplication(
  accessToken: string,
): Promise<CreatorApplicationResponseType> {
  const response = await fetch(`${apiBase}/me/creator`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw await apiError(response);
  return CreatorApplicationResponse.parse(await response.json());
}

export async function submitCreatorApplication(
  accessToken: string,
  input: CreatorApplicationRequestType,
): Promise<CreatorApplicationResponseType> {
  const parsed = CreatorApplicationRequest.safeParse(input);
  if (!parsed.success) {
    throw new CreatorApiError(400, 'Complete all required creator profile fields.');
  }

  const response = await fetch(`${apiBase}/me/creator`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(parsed.data),
  });
  if (!response.ok) throw await apiError(response);
  return CreatorApplicationResponse.parse(await response.json());
}

async function apiError(response: Response): Promise<CreatorApiError> {
  const result = ProblemDetails.safeParse(await response.json().catch(() => undefined));
  return new CreatorApiError(
    response.status,
    result.success
      ? (result.data.detail ?? result.data.title)
      : 'The request could not be completed. Try again.',
  );
}
