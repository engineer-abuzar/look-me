import {
  AdminAuthLogoutResponse,
  AdminAuthSessionResponse,
  AdminLoginRequest,
  ProblemDetails,
} from '@creator/api-types';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v1';

export class AdminApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function loginAdmin(input: AdminLoginRequest): Promise<AdminAuthSessionResponse> {
  const response = await fetch(`${apiBase}/admin/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await apiError(response);
  return AdminAuthSessionResponse.parse(await response.json());
}

export async function currentAdmin(): Promise<AdminAuthSessionResponse> {
  const response = await fetch(`${apiBase}/admin/auth/session`, {
    credentials: 'include',
  });
  if (!response.ok) throw await apiError(response);
  return AdminAuthSessionResponse.parse(await response.json());
}

export async function logoutAdmin(): Promise<void> {
  const response = await fetch(`${apiBase}/admin/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
  if (!response.ok) throw await apiError(response);
  AdminAuthLogoutResponse.parse(await response.json());
}

async function apiError(response: Response): Promise<AdminApiError> {
  const result = ProblemDetails.safeParse(await response.json().catch(() => undefined));
  return new AdminApiError(
    response.status,
    result.success
      ? (result.data.detail ?? result.data.title)
      : 'The request could not be completed',
  );
}
