import { Prisma, PrismaClient } from '../generated/client.js';

export interface IdempotencyCheck {
  replayed: boolean;
  responseStatus?: number;
  responseBody?: Prisma.JsonObject;
}

export class IdempotencyService {
  constructor(private readonly prisma: PrismaClient) {}

  async check(
    scope: string,
    key: string,
    userId: string,
    requestHash: string,
  ): Promise<IdempotencyCheck> {
    const scopedKey = `${userId}:${key}`;
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { scope_key: { scope, key: scopedKey } },
    });
    if (!existing) {
      try {
        await this.prisma.idempotencyKey.create({
          data: { scope, key: scopedKey, requestHash },
        });
        return { replayed: false };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const replayed = await this.prisma.idempotencyKey.findUnique({
            where: { scope_key: { scope, key: scopedKey } },
          });
          if (replayed) {
            if (replayed.requestHash !== requestHash) {
              throw new Error('IDEMPOTENCY_CONFLICT', { cause: error });
            }
            if (replayed.responseStatus !== null && replayed.responseBody !== null) {
              return {
                replayed: true,
                responseStatus: replayed.responseStatus,
                responseBody: replayed.responseBody as Prisma.JsonObject,
              };
            }
            return { replayed: true };
          }
        }
        throw error;
      }
    }
    if (existing.requestHash !== requestHash) {
      throw new Error('IDEMPOTENCY_CONFLICT');
    }
    if (existing.responseStatus !== null && existing.responseBody !== null) {
      return {
        replayed: true,
        responseStatus: existing.responseStatus,
        responseBody: existing.responseBody as Prisma.JsonObject,
      };
    }
    return { replayed: true };
  }

  async storeResponse(
    scope: string,
    key: string,
    userId: string,
    responseStatus: number,
    responseBody: Prisma.JsonObject,
  ): Promise<void> {
    await this.prisma.idempotencyKey.update({
      where: { scope_key: { scope, key: `${userId}:${key}` } },
      data: { responseStatus, responseBody },
    });
  }
}
