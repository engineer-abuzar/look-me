import { AuthResponse, AuthUser, ProblemDetails } from '@creator/api-types';
import type {
  AuthResponse as AuthResponseType,
  AuthUser as AuthUserType,
} from '@creator/api-types';

const expoEnv = process.env as unknown as Record<string, string | undefined>;
const apiBase = expoEnv.EXPO_PUBLIC_API_URL ?? 'http://192.168.29.183:3000/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function getUser(accessToken: string): Promise<AuthUserType> {
  return request(`${apiBase}/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  }).then((body) => AuthUser.parse(body));
}

export function register(input: {
  email: string;
  displayName: string;
  password: string;
  adultConfirmed: boolean;
}): Promise<AuthResponseType> {
  return postAuth('/auth/register', input);
}

export function login(input: { email: string; password: string }): Promise<AuthResponseType> {
  return postAuth('/auth/login', input);
}

export function refresh(refreshToken: string): Promise<AuthResponseType> {
  return postAuth('/auth/refresh', { refreshToken });
}

export function logout(refreshToken: string): Promise<void> {
  return request(`${apiBase}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  }).then(() => undefined);
}

async function postAuth(path: string, body: unknown): Promise<AuthResponseType> {
  const result = await request(`${apiBase}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return AuthResponse.parse(result);
}

async function request(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  if (!response.ok) throw await responseError(response);
  return response.json();
}

async function responseError(response: Response): Promise<ApiError> {
  const details = ProblemDetails.safeParse(await response.json().catch(() => undefined));
  return new ApiError(
    response.status,
    details.success
      ? (details.data.detail ?? details.data.title)
      : 'The request could not be completed',
  );
}
