export type StableErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_ENTITLED'
  | 'VALIDATION_FAILED'
  | 'INSUFFICIENT_CREDITS'
  | 'INVALID_STATE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'RATE_LIMITED'
  | 'REGION_DISABLED'
  | 'VERIFICATION_REQUIRED'
  | 'BLOCKED'
  | 'ACCOUNT_EXISTS'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_RESTRICTED'
  | 'CREATOR_PROFILE_EXISTS'
  | 'CREATOR_HANDLE_TAKEN'
  | 'CREATOR_PROFILE_NOT_FOUND'
  | 'CREATOR_PROFILE_NOT_ACTIVE'
  | 'POST_NOT_FOUND';

export class DomainError extends Error {
  constructor(
    readonly code: StableErrorCode,
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
