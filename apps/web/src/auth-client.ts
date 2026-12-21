import { AuthResponse, AuthUser, ProblemDetails } from '@creator/api-types';

export type BrowserSession = Pick<AuthResponse, 'accessToken' | 'refreshToken' | 'user'>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const storageKey = 'creator.session.v1';
const viteEnv = (import.meta as ImportMeta & { env: { VITE_API_BASE_URL?: string } }).env;
const apiBase = viteEnv.VITE_API_BASE_URL ?? 'http://localhost:3000/v1';

export function readSession(): BrowserSession | null {
  const raw = sessionStorage.getItem(storageKey);
  if (!raw) return null;
  try {
    const parsed = AuthResponse.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeSession(session: BrowserSession | null): void {
  if (session) sessionStorage.setItem(storageKey, JSON.stringify(session));
  else sessionStorage.removeItem(storageKey);
}

export async function register(input: {
  email: string;
  displayName: string;
  password: string;
  adultConfirmed: true;
}): Promise<BrowserSession> {
  return authRequest('/auth/register', input);
}

export async function login(input: { email: string; password: string }): Promise<BrowserSession> {
  return authRequest('/auth/login', input);
}

export async function refresh(refreshToken: string): Promise<BrowserSession> {
  return authRequest('/auth/refresh', { refreshToken });
}

export async function currentUser(accessToken: string): Promise<AuthUser> {
  const response = await fetch(`${apiBase}/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw await apiError(response);
  return AuthUser.parse(await response.json());
}

export async function logout(refreshToken: string): Promise<void> {
  const response = await fetch(`${apiBase}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok && response.status !== 401) throw await apiError(response);
}

async function authRequest(path: string, body: unknown): Promise<BrowserSession> {
  const response = await fetch(`${apiBase}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await apiError(response);
  return AuthResponse.parse(await response.json());
}

async function apiError(response: Response): Promise<Error> {
  const result = ProblemDetails.safeParse(await response.json().catch(() => undefined));
  return new ApiError(
    response.status,
    result.success
      ? (result.data.detail ?? result.data.title)
      : 'The request could not be completed',
  );
}
