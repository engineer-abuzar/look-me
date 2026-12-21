import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { DomainError } from '@creator/domain';
import { AuthService } from './auth.service.js';

export interface AuthenticatedRequest {
  ip?: string;
  headers: { authorization?: string };
  user?: { id: string; sessionId: string };
}

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    request.user = await this.auth.authenticate(token);
    return true;
  }
}
