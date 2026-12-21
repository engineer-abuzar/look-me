import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient, type IdempotencyKey } from '../generated/client.js';
import { DomainError } from '@creator/domain';

const RETENTION_MS = 24 * 60 * 60 * 1000;
const RESERVATION_LEASE_MS = 5 * 60 * 1000;
const PENDING_POLL_MS = 20;

export interface IdempotencyReplay {
  kind: 'replay';
  responseStatus: number;
  hasResponseBody: boolean;
  responseBody: Prisma.JsonValue | undefined;
}

export interface IdempotencyOwner {
  kind: 'owner';
  scope: string;
  scopedKey: string;
  requestHash: string;
  reservationToken: string;
}

export interface IdempotencyPending {
  kind: 'pending';
  scope: string;
  scopedKey: string;
  userId: string;
  key: string;
  requestHash: string;
}

export type IdempotencyReservation = IdempotencyOwner | IdempotencyPending | IdempotencyReplay;

export interface IdempotencyCheck {
  replayed: boolean;
  responseStatus?: number;
  responseBody?: Prisma.JsonObject;
}

function conflict(): DomainError {
  return new DomainError(
    'IDEMPOTENCY_CONFLICT',
    422,
    'This Idempotency-Key was already used with a different request.',
  );
}

function asReplay(row: IdempotencyKey): IdempotencyReplay {
  if (row.responseStatus === null) {
    throw new Error('Completed idempotency record has no response status');
  }
  return {
    kind: 'replay',
    responseStatus: row.responseStatus,
    hasResponseBody: row.responseHasBody,
    responseBody: row.responseHasBody ? row.responseBody : undefined,
  };
}

function isUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class IdempotencyService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async reserve(
    scope: string,
    key: string,
    userId: string,
    requestHash: string,
  ): Promise<IdempotencyReservation> {
    const scopedKey = `${userId}:${key}`;

    while (true) {
      const now = this.now();
      await this.prisma.idempotencyKey.deleteMany({
        where: { scope, key: scopedKey, expiresAt: { lte: now } },
      });

      const reservationToken = randomUUID();
      try {
        await this.prisma.idempotencyKey.create({
          data: {
            scope,
            key: scopedKey,
            requestHash,
            status: 'PROCESSING',
            reservationToken,
            reservationExpiresAt: new Date(now.getTime() + RESERVATION_LEASE_MS),
            expiresAt: new Date(now.getTime() + RETENTION_MS),
          },
        });
        return { kind: 'owner', scope, scopedKey, requestHash, reservationToken };
      } catch (error) {
        if (!isUniqueConflict(error)) throw error;
      }

      const existing = await this.prisma.idempotencyKey.findUnique({
        where: { scope_key: { scope, key: scopedKey } },
      });
      if (!existing) continue;
      if (existing.expiresAt <= this.now()) continue;
      if (existing.requestHash !== requestHash) throw conflict();
      if (existing.status === 'COMPLETE') return asReplay(existing);

      if (
        existing.reservationToken === null ||
        existing.reservationExpiresAt === null ||
        existing.reservationExpiresAt <= this.now()
      ) {
        const currentTime = this.now();
        const claimed = await this.prisma.idempotencyKey.updateMany({
          where: {
            id: existing.id,
            status: 'PROCESSING',
            expiresAt: { gt: currentTime },
            OR: [
              { reservationToken: null },
              { reservationExpiresAt: null },
              { reservationExpiresAt: { lte: currentTime } },
            ],
          },
          data: {
            reservationToken,
            reservationExpiresAt: new Date(currentTime.getTime() + RESERVATION_LEASE_MS),
          },
        });
        if (claimed.count === 1) {
          return { kind: 'owner', scope, scopedKey, requestHash, reservationToken };
        }
        continue;
      }

      return { kind: 'pending', scope, scopedKey, userId, key, requestHash };
    }
  }

  async waitForCompletion(
    pending: IdempotencyPending,
  ): Promise<IdempotencyOwner | IdempotencyReplay> {
    while (true) {
      const row = await this.prisma.idempotencyKey.findUnique({
        where: { scope_key: { scope: pending.scope, key: pending.scopedKey } },
      });
      if (!row || row.expiresAt <= this.now()) {
        const reservation = await this.reserve(
          pending.scope,
          pending.key,
          pending.userId,
          pending.requestHash,
        );
        if (reservation.kind === 'pending') continue;
        return reservation;
      }
      if (row.requestHash !== pending.requestHash) throw conflict();
      if (row.status === 'COMPLETE') return asReplay(row);
      if (
        row.reservationToken === null ||
        row.reservationExpiresAt === null ||
        row.reservationExpiresAt <= this.now()
      ) {
        const reservation = await this.reserve(
          pending.scope,
          pending.key,
          pending.userId,
          pending.requestHash,
        );
        if (reservation.kind !== 'pending') return reservation;
      }
      await pause(PENDING_POLL_MS);
    }
  }

  async complete(
    owner: IdempotencyOwner,
    responseStatus: number,
    responseBody: unknown,
    hasResponseBody: boolean,
  ): Promise<boolean> {
    let jsonBody: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined;
    if (hasResponseBody) {
      jsonBody = responseBody === null ? Prisma.JsonNull : responseBody;
    }
    const now = this.now();
    const data: Prisma.IdempotencyKeyUpdateManyMutationInput = {
      status: 'COMPLETE',
      reservationToken: null,
      reservationExpiresAt: null,
      responseStatus,
      responseHasBody: hasResponseBody,
      expiresAt: new Date(now.getTime() + RETENTION_MS),
    };
    if (jsonBody !== undefined) data.responseBody = jsonBody;
    const updated = await this.prisma.idempotencyKey.updateMany({
      where: {
        scope: owner.scope,
        key: owner.scopedKey,
        requestHash: owner.requestHash,
        status: 'PROCESSING',
        reservationToken: owner.reservationToken,
      },
      data,
    });
    return updated.count === 1;
  }

  async renew(owner: IdempotencyOwner): Promise<boolean> {
    const now = this.now();
    const renewed = await this.prisma.idempotencyKey.updateMany({
      where: {
        scope: owner.scope,
        key: owner.scopedKey,
        requestHash: owner.requestHash,
        status: 'PROCESSING',
        reservationToken: owner.reservationToken,
      },
      data: {
        reservationExpiresAt: new Date(now.getTime() + RESERVATION_LEASE_MS),
        expiresAt: new Date(now.getTime() + RETENTION_MS),
      },
    });
    return renewed.count === 1;
  }

  async release(owner: IdempotencyOwner): Promise<void> {
    await this.prisma.idempotencyKey.deleteMany({
      where: {
        scope: owner.scope,
        key: owner.scopedKey,
        requestHash: owner.requestHash,
        status: 'PROCESSING',
        reservationToken: owner.reservationToken,
      },
    });
  }

  /** Compatibility entry point for the existing DB idempotency integration test. */
  async check(
    scope: string,
    key: string,
    userId: string,
    requestHash: string,
  ): Promise<IdempotencyCheck> {
    const reservation = await this.reserve(scope, key, userId, requestHash);
    if (reservation.kind === 'owner') return { replayed: false };
    if (reservation.kind === 'pending') return { replayed: true };
    return {
      replayed: true,
      responseStatus: reservation.responseStatus,
      ...(reservation.responseBody &&
      typeof reservation.responseBody === 'object' &&
      !Array.isArray(reservation.responseBody)
        ? { responseBody: reservation.responseBody }
        : {}),
    };
  }

  /** Compatibility entry point for the existing DB idempotency integration test. */
  async storeResponse(
    scope: string,
    key: string,
    userId: string,
    responseStatus: number,
    responseBody: Prisma.JsonObject,
  ): Promise<void> {
    const scopedKey = `${userId}:${key}`;
    await this.prisma.idempotencyKey.update({
      where: { scope_key: { scope, key: scopedKey } },
      data: {
        status: 'COMPLETE',
        reservationToken: null,
        reservationExpiresAt: null,
        responseStatus,
        responseBody,
        responseHasBody: true,
        expiresAt: new Date(this.now().getTime() + RETENTION_MS),
      },
    });
  }
}
