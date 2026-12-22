import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '@creator/db';

@Injectable()
export class AdminAuthRepository {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  findAdminByEmail(email: string): Promise<{
    id: string;
    email: string;
    passwordHash: string;
    status: string;
    totpSecretEncrypted: string | null;
  } | null> {
    return this.prisma.adminUser.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        status: true,
        totpSecretEncrypted: true,
      },
    });
  }

  async createSession(input: {
    adminId: string;
    ip: string;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<string> {
    const session = await this.prisma.adminSession.create({
      data: input,
      select: { id: true },
    });
    return session.id;
  }

  findActiveSession(
    sessionId: string,
    now: Date,
  ): Promise<{
    id: string;
    adminId: string;
    admin: { id: string; email: string; status: string };
  } | null> {
    return this.prisma.adminSession.findFirst({
      where: { id: sessionId, revokedAt: null, expiresAt: { gt: now } },
      select: {
        id: true,
        adminId: true,
        admin: { select: { id: true, email: true, status: true } },
      },
    });
  }

  async revokeSession(sessionId: string, now: Date): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
