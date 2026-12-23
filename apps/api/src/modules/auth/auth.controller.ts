import { Body, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.guard.js';
import type { AuthResponse } from '@creator/api-types';
import type { AuthUser } from '@creator/api-types';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { AccessTokenGuard } from './auth.guard.js';

@Controller()
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('auth/register')
  @ApiOperation({ summary: 'Register a local user account with 18+ confirmation' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'displayName', 'password', 'adultConfirmed'],
      properties: {
        email: { type: 'string', format: 'email' },
        displayName: { type: 'string', maxLength: 80 },
        password: { type: 'string', minLength: 12, maxLength: 128, format: 'password' },
        adultConfirmed: { type: 'boolean', enum: [true] },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Account created and user session issued' })
  async register(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<AuthResponse> {
    return this.auth.register(body, request.ip || 'unknown');
  }

  @Post('auth/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate a local user account' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email', maxLength: 254 },
        password: { type: 'string', minLength: 1, maxLength: 128, format: 'password' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'User session issued' })
  async login(@Body() body: unknown, @Req() request: AuthenticatedRequest): Promise<AuthResponse> {
    return this.auth.login(body, request.ip || 'unknown');
  }

  @Post('auth/refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate a refresh token and issue a new access token' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['refreshToken'],
      properties: { refreshToken: { type: 'string', minLength: 32 } },
    },
  })
  @ApiResponse({ status: 200, description: 'Refresh token rotated' })
  async refresh(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<AuthResponse> {
    return this.auth.refresh(body, request.ip || 'unknown');
  }

  @Post('auth/logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the refresh-token session' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['refreshToken'],
      properties: { refreshToken: { type: 'string', minLength: 32 } },
    },
  })
  @ApiResponse({ status: 200, description: 'Session revoked' })
  async logout(@Body() body: unknown): Promise<{ loggedOut: true }> {
    return this.auth.logout(body);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return the authenticated user' })
  @ApiResponse({ status: 200, description: 'Current user' })
  async me(@Req() request: AuthenticatedRequest): Promise<AuthUser> {
    return this.auth.currentUser(request.user!.id);
  }
}
