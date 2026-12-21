import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@creator/db';

export class DuplicateAuthIdentityError extends Error {
  constructor() {
    super('The local email identity already exists');
  }
}

interface AuthUserRecord {
  id: string;
  email: string;
  displayName: string;
  status: string;
}

interface RefreshTokenRecord {
  id: string;
  sessionId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  user: AuthUserRecord;
}

@Injectable()
export class AuthRepository {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async createAccount(data: {
    email: string;
    displayName: string;
    adultConfirmedAt: Date;
    passwordHash: string;
  }): Promise<AuthUserRecord> {
    try {
      return await this.prisma.user.create({
        data: {
          email: data.email,
          displayName: data.displayName,
          adultConfirmedAt: data.adultConfirmedAt,
          identities: {
            create: { provider: 'local', subject: data.email, passwordHash: data.passwordHash },
          },
        },
        select: { id: true, email: true, displayName: true, status: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DuplicateAuthIdentityError();
      }
      throw error;
    }
  }

  findLocalIdentity(email: string): Promise<{
    passwordHash: string | null;
    user: AuthUserRecord;
  } | null> {
    return this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'local', subject: email } },
      select: {
        passwordHash: true,
        user: { select: { id: true, email: true, displayName: true, status: true } },
      },
    });
  }

  findUser(userId: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, status: true },
    });
  }

  findSessionToken(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        sessionId: true,
        userId: true,
        tokenHash: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { id: true, email: true, displayName: true, status: true } },
      },
    });
  }

  async createRefreshToken(data: {
    sessionId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.prisma.refreshToken.create({ data });
  }

  async rotateRefreshToken(input: {
    currentId: string;
    sessionId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    now: Date;
  }): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshToken.updateMany({
        where: { id: input.currentId, revokedAt: null, expiresAt: { gt: input.now } },
        data: { revokedAt: input.now },
      });
      if (consumed.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { sessionId: input.sessionId, revokedAt: null },
          data: { revokedAt: input.now },
        });
        return false;
      }
      const replacement = await tx.refreshToken.create({
        data: {
          sessionId: input.sessionId,
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
        },
      });
      await tx.refreshToken.update({
        where: { id: input.currentId },
        data: { replacedById: replacement.id },
      });
      return true;
    });
  }

  async revokeSession(sessionId: string, now: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async hasActiveSession(userId: string, sessionId: string, now: Date): Promise<boolean> {
    const token = await this.prisma.refreshToken.findFirst({
      where: { sessionId, userId, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    return token !== null;
  }
}
