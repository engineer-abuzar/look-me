import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../generated/client.js';
import { SystemClock, type Clock } from '@creator/domain';

/** Small integration-test fixture that only removes rows it created. */
export class TestContext {
  private readonly users: string[] = [];

  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock = new SystemClock(),
  ) {}

  async createUser(displayName: string): Promise<{ id: string; email: string }> {
    const suffix = randomUUID();
    const user = await this.prisma.user.create({
      data: {
        email: `integration-${suffix}@example.invalid`,
        displayName,
        adultConfirmedAt: this.clock.now(),
      },
      select: { id: true, email: true },
    });
    this.users.push(user.id);
    return user;
  }

  async cleanup(): Promise<void> {
    for (const userId of this.users.reverse()) {
      await this.prisma.notification.deleteMany({ where: { userId } });
      await this.prisma.idempotencyKey.deleteMany({ where: { key: { startsWith: `${userId}:` } } });
      await this.prisma.user.deleteMany({ where: { id: userId } });
    }
    this.users.length = 0;
  }
}
