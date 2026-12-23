import { describe, expect, it } from 'vitest';
import {
  CreatorApplicationRequest,
  CreatorApplicationResponse,
  CreatorFollowResponse,
  HealthResponse,
  ProblemDetails,
  AdminLoginRequest,
} from './index.js';

describe('shared API schemas', () => {
  it('validates health responses', () => {
    expect(HealthResponse.parse({ status: 'ok', service: 'api' }).status).toBe('ok');
  });

  it('validates problem+json responses', () => {
    expect(
      ProblemDetails.parse({
        title: 'Not found',
        status: 404,
        code: 'NOT_FOUND',
      }).code,
    ).toBe('NOT_FOUND');
  });

  it('requires an exact six-digit MFA code and rejects extra admin login fields', () => {
    const login = {
      email: 'admin@example.test',
      password: 'correct-password',
      totpCode: '012345',
    };
    expect(AdminLoginRequest.parse(login)).toEqual(login);
    expect(AdminLoginRequest.safeParse({ ...login, totpCode: '12345' }).success).toBe(false);
    expect(AdminLoginRequest.safeParse({ ...login, role: 'SUPER_ADMIN' }).success).toBe(false);
  });

  it('requires the approved creator application fields and rejects protected extras', () => {
    const application = {
      handle: 'maker',
      bio: 'A short creator bio',
      about: 'More about this creator',
      categories: ['art'],
    };
    expect(CreatorApplicationRequest.parse(application)).toEqual(application);
    expect(CreatorApplicationRequest.safeParse({ ...application, status: 'ACTIVE' }).success).toBe(
      false,
    );
    expect(CreatorApplicationRequest.safeParse({ ...application, categories: [] }).success).toBe(
      false,
    );
  });

  it('validates the persisted creator application response shape', () => {
    expect(
      CreatorApplicationResponse.parse({
        handle: 'maker',
        bio: 'A short creator bio',
        about: 'More about this creator',
        categories: ['art'],
        status: 'PENDING_VERIFICATION',
        payoutKycStatus: 'NOT_STARTED',
        createdAt: '2026-12-21T00:00:00.000Z',
      }).status,
    ).toBe('PENDING_VERIFICATION');
  });

  it('validates follow state responses without exposing extra fields', () => {
    const response = { creatorId: 'creator-1', following: true };
    expect(CreatorFollowResponse.parse(response)).toEqual(response);
    expect(CreatorFollowResponse.safeParse({ ...response, followerId: 'user-1' }).success).toBe(
      false,
    );
  });
});
