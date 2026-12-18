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
  | 'BLOCKED';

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
