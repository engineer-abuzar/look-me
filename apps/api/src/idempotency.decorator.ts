import { SetMetadata } from '@nestjs/common';

export const IDEMPOTENT_POST = Symbol('IDEMPOTENT_POST');

/** Marks a POST route for LLD 8.5 request idempotency. */
export function IdempotentPost(): MethodDecorator {
  return SetMetadata(IDEMPOTENT_POST, true);
}
