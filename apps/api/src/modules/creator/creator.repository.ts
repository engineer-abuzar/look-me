import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@creator/db';

export class CreatorApplicationExistsError extends Error {
  constructor() {
    super('A creator application already exists for this user');
  }
}

export class CreatorHandleTakenError extends Error {
  constructor() {
    super('The creator handle is already in use');
  }
}

const applicationSelect = {
  handle: true,
  bio: true,
  about: true,
  categories: true,
  status: true,
  payoutKycStatus: true,
  createdAt: true,
} as const;

export type CreatorApplicationRecord = {
  handle: string;
  bio: string | null;
  about: string | null;
  categories: string[];
  status: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';
  payoutKycStatus: 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  createdAt: Date;
};

export type CreatorFollowTarget = {
  status: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';
  user: { status: 'ACTIVE' | 'SUSPENDED' | 'DELETED' };
};

@Injectable()
export class CreatorRepository {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  findFollowTarget(creatorId: string): Promise<CreatorFollowTarget | null> {
    return this.prisma.creatorProfile.findUnique({
      where: { userId: creatorId },
      select: {
        status: true,
        user: { select: { status: true } },
      },
    });
  }

  async hasBlockedPair(userId: string, creatorId: string): Promise<boolean> {
    const block = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: creatorId },
          { blockerId: creatorId, blockedId: userId },
        ],
      },
      select: { id: true },
    });
    return block !== null;
  }

  async followCreator(followerId: string, creatorId: string): Promise<void> {
    await this.prisma.follow.createMany({
      data: { followerId, creatorId },
      skipDuplicates: true,
    });
  }

  async unfollowCreator(followerId: string, creatorId: string): Promise<void> {
    await this.prisma.follow.deleteMany({ where: { followerId, creatorId } });
  }

  async createApplication(
    userId: string,
    input: { handle: string; bio: string; about: string; categories: string[] },
  ): Promise<CreatorApplicationRecord> {
    try {
      return await this.prisma.creatorProfile.create({
        data: {
          userId,
          ...input,
          status: 'PENDING_VERIFICATION',
          payoutKycStatus: 'NOT_STARTED',
        },
        select: applicationSelect,
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
      if (
        await this.prisma.creatorProfile.findUnique({ where: { userId }, select: { userId: true } })
      ) {
        throw new CreatorApplicationExistsError();
      }
      if (
        await this.prisma.creatorProfile.findUnique({
          where: { handle: input.handle },
          select: { userId: true },
        })
      ) {
        throw new CreatorHandleTakenError();
      }
      throw error;
    }
  }

  findApplication(userId: string): Promise<CreatorApplicationRecord | null> {
    return this.prisma.creatorProfile.findUnique({
      where: { userId },
      select: applicationSelect,
    });
  }
}
