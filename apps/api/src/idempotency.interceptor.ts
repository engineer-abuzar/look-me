import { createHash } from 'node:crypto';
import { from, lastValueFrom, type Observable } from 'rxjs';
import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '@creator/domain';
import { IdempotencyService, type IdempotencyOwner } from '@creator/db';
import { IDEMPOTENT_POST } from './idempotency.decorator.js';

interface AuthenticatedHttpRequest {
  method: string;
  path: string;
  baseUrl?: string;
  route?: { path?: string | string[] };
  headers: Record<string, string | string[] | undefined>;
  params?: unknown;
  query?: unknown;
  body?: unknown;
  user?: { id?: unknown };
}

interface HttpResponse {
  statusCode: number;
  status(code: number): this;
}

function stableValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(stableValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, stableValue(entry)]),
    );
  }
  return value;
}

function hashRequest(request: AuthenticatedHttpRequest): string {
  const payload = JSON.stringify(
    stableValue({
      method: request.method,
      path: request.path,
      params: request.params,
      query: request.query,
      body: request.body,
    }),
  );
  return createHash('sha256')
    .update(payload ?? 'null')
    .digest('hex');
}

function responseBody(value: unknown): { hasBody: boolean; body?: unknown } {
  if (value === undefined) return { hasBody: false };
  const serialized = JSON.stringify(value);
  if (serialized === undefined) return { hasBody: false };
  return { hasBody: true, body: JSON.parse(serialized) as unknown };
}

function endpointScope(request: AuthenticatedHttpRequest): string {
  const routePath = request.route?.path;
  const route = Array.isArray(routePath) ? routePath[0] : routePath;
  return `${request.method.toUpperCase()}:${request.baseUrl ?? ''}${route ?? request.path}`;
}

function validateKey(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(value)) {
    throw new DomainError(
      'VALIDATION_FAILED',
      400,
      'A valid Idempotency-Key header is required for this operation.',
    );
  }
  return value;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);
  private static readonly HEARTBEAT_MS = 60_000;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (
      context.getType() !== 'http' ||
      context.switchToHttp().getRequest<AuthenticatedHttpRequest>().method.toUpperCase() !==
        'POST' ||
      this.reflector.get<boolean>(IDEMPOTENT_POST, context.getHandler()) !== true
    ) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<AuthenticatedHttpRequest>();
    const response = context.switchToHttp().getResponse<HttpResponse>();
    const userId = request.user?.id;
    if (typeof userId !== 'string' || userId.length === 0) {
      throw new DomainError(
        'UNAUTHENTICATED',
        401,
        'Authentication is required for this operation.',
      );
    }

    const key = validateKey(request.headers['idempotency-key']);
    const scope = endpointScope(request);
    const requestHash = hashRequest(request);
    return from(this.execute(scope, key, userId, requestHash, response.statusCode, response, next));
  }

  private async execute(
    scope: string,
    key: string,
    userId: string,
    requestHash: string,
    initialStatus: number,
    response: HttpResponse,
    next: CallHandler,
  ): Promise<unknown> {
    const reservation = await this.idempotency.reserve(scope, key, userId, requestHash);
    if (reservation.kind === 'replay') {
      response.status(reservation.responseStatus);
      return reservation.hasResponseBody ? reservation.responseBody : undefined;
    }
    const owner =
      reservation.kind === 'owner'
        ? reservation
        : await this.idempotency.waitForCompletion(reservation);
    if (owner.kind === 'replay') {
      response.status(owner.responseStatus);
      return owner.hasResponseBody ? owner.responseBody : undefined;
    }
    return this.executeAsOwner(owner, initialStatus, response, next);
  }

  private async executeAsOwner(
    owner: IdempotencyOwner,
    initialStatus: number,
    response: HttpResponse,
    next: CallHandler,
  ): Promise<unknown> {
    let value: unknown;
    const stopHeartbeat = this.startHeartbeat(owner);
    try {
      value = await lastValueFrom(next.handle(), { defaultValue: undefined });
    } catch (error) {
      try {
        await this.idempotency.release(owner);
      } catch (releaseError) {
        this.logger.error(
          {
            event: 'http.idempotency.release_failed',
            errorType: releaseError instanceof Error ? releaseError.name : 'UnknownError',
          },
          'failed idempotency reservation will remain bounded by its expiry',
        );
      }
      throw error;
    } finally {
      stopHeartbeat();
    }

    const status = response.statusCode || initialStatus;
    if (status >= 400) {
      await this.idempotency.release(owner);
      return value;
    }

    const serialized = responseBody(value);
    const completed = await this.idempotency.complete(
      owner,
      status,
      serialized.body,
      serialized.hasBody,
    );
    if (!completed) {
      throw new Error('Idempotency reservation expired before the response could be stored');
    }
    response.status(status);
    return serialized.hasBody ? serialized.body : undefined;
  }

  private startHeartbeat(owner: IdempotencyOwner): () => void {
    let renewing = false;
    const timer = setInterval(() => {
      if (renewing) return;
      renewing = true;
      void this.idempotency
        .renew(owner)
        .then((renewed) => {
          if (!renewed) {
            this.logger.warn(
              { event: 'http.idempotency.lease_lost' },
              'idempotency reservation lease is no longer owned by this request',
            );
          }
        })
        .catch((error: unknown) => {
          this.logger.error(
            {
              event: 'http.idempotency.lease_renewal_failed',
              errorType: error instanceof Error ? error.name : 'UnknownError',
            },
            'idempotency reservation will recover when its lease expires',
          );
        })
        .finally(() => {
          renewing = false;
        });
    }, IdempotencyInterceptor.HEARTBEAT_MS);
    return () => clearInterval(timer);
  }
}
