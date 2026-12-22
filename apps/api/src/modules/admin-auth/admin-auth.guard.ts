import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { DomainError } from '@creator/domain';
import { ADMIN_SESSION_COOKIE } from './admin-auth.constants.js';
import { AdminAuthService } from './admin-auth.service.js';
import type { AdminPrincipal } from './admin-auth.service.js';

export interface AdminAuthenticatedRequest {
  ip?: string;
  headers: { cookie?: string; authorization?: string };
  admin?: AdminPrincipal;
}

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(@Inject(AdminAuthService) private readonly auth: AdminAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const value = findCookie(request.headers.cookie, ADMIN_SESSION_COOKIE);
    if (!value) {
      throw new DomainError('UNAUTHENTICATED', 401, 'Administrator authentication is required');
    }
    request.admin = await this.auth.authenticate(value);
    return true;
  }
}

export function findCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  const prefix = `${name}=`;
  for (const part of header.split(';')) {
    const cookie = part.trim();
    if (cookie.startsWith(prefix)) return cookie.slice(prefix.length) || null;
  }
  return null;
}
