import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { AdminAuthLogoutResponse, AdminAuthSessionResponse } from '@creator/api-types';
import { ApiBody, ApiCookieAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { AdminAuthenticatedRequest } from './admin-auth.guard.js';
import { AdminSessionGuard, findCookie } from './admin-auth.guard.js';
import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_TTL_SECONDS } from './admin-auth.constants.js';
import { AdminAuthService } from './admin-auth.service.js';

const adminSessionSchema = {
  type: 'object' as const,
  required: ['admin'],
  properties: {
    admin: {
      type: 'object' as const,
      required: ['id', 'email'],
      properties: {
        id: { type: 'string' as const },
        email: { type: 'string' as const, format: 'email' as const },
      },
    },
  },
};

interface AdminCookieResponse {
  cookie(
    name: string,
    value: string,
    options: {
      httpOnly: boolean;
      secure: boolean;
      sameSite: 'strict';
      path: string;
      maxAge: number;
    },
  ): void;
  clearCookie(
    name: string,
    options: { httpOnly: boolean; secure: boolean; sameSite: 'strict'; path: string },
  ): void;
}

@Controller('admin/auth')
export class AdminAuthController {
  constructor(@Inject(AdminAuthService) private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate an administrator with password and TOTP' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password', 'totpCode'],
      properties: {
        email: { type: 'string', format: 'email', maxLength: 254 },
        password: { type: 'string', minLength: 1, maxLength: 128, format: 'password' },
        totpCode: { type: 'string', pattern: '^\\d{6}$' },
      },
      additionalProperties: false,
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Administrator session cookie issued',
    schema: adminSessionSchema,
    headers: {
      'Set-Cookie': {
        description: 'Signed Secure, HttpOnly administrator session; expires after eight hours',
        schema: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Administrator login input is invalid' })
  @ApiResponse({ status: 401, description: 'Administrator credentials or TOTP code are invalid' })
  @ApiResponse({ status: 429, description: 'Too many administrator sign-in attempts' })
  async login(
    @Body() body: unknown,
    @Req() request: AdminAuthenticatedRequest,
    @Res({ passthrough: true }) response: AdminCookieResponse,
  ): Promise<AdminAuthSessionResponse> {
    const result = await this.auth.login(body, request.ip ?? 'unknown');
    response.cookie(ADMIN_SESSION_COOKIE, result.cookie, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/v1/admin',
      maxAge: ADMIN_SESSION_TTL_SECONDS * 1000,
    });
    return result.response;
  }

  @Get('session')
  @UseGuards(AdminSessionGuard)
  @ApiCookieAuth(ADMIN_SESSION_COOKIE)
  @ApiOperation({ summary: 'Return the authenticated administrator identity' })
  @ApiResponse({
    status: 200,
    description: 'Current administrator identity',
    schema: adminSessionSchema,
  })
  @ApiResponse({ status: 401, description: 'Administrator authentication is required' })
  async session(@Req() request: AdminAuthenticatedRequest): Promise<AdminAuthSessionResponse> {
    return { admin: { id: request.admin!.id, email: request.admin!.email } };
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the administrator session and clear its cookie' })
  @ApiResponse({
    status: 200,
    description: 'Administrator session cleared',
    schema: {
      type: 'object',
      required: ['loggedOut'],
      properties: { loggedOut: { type: 'boolean' } },
    },
  })
  async logout(
    @Req() request: AdminAuthenticatedRequest,
    @Res({ passthrough: true }) response: AdminCookieResponse,
  ): Promise<AdminAuthLogoutResponse> {
    const cookie = findCookie(request.headers.cookie, ADMIN_SESSION_COOKIE);
    await this.auth.logout(cookie ?? undefined);
    response.clearCookie(ADMIN_SESSION_COOKIE, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/v1/admin',
    });
    return { loggedOut: true };
  }
}
