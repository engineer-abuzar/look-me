import { Inject, Injectable } from '@nestjs/common';
import { CreatorApplicationRequest, CreatorApplicationResponse } from '@creator/api-types';
import { DomainError } from '@creator/domain';
import {
  CreatorApplicationExistsError,
  CreatorHandleTakenError,
  CreatorRepository,
} from './creator.repository.js';

@Injectable()
export class CreatorService {
  constructor(@Inject(CreatorRepository) private readonly repository: CreatorRepository) {}

  async apply(userId: string, input: unknown): Promise<CreatorApplicationResponse> {
    const parsed = CreatorApplicationRequest.safeParse(input);
    if (!parsed.success) {
      throw new DomainError('VALIDATION_FAILED', 400, 'Creator application details are invalid');
    }

    try {
      const application = await this.repository.createApplication(userId, parsed.data);
      return toApplicationResponse(application);
    } catch (error) {
      if (error instanceof CreatorApplicationExistsError) {
        throw new DomainError(
          'CREATOR_PROFILE_EXISTS',
          409,
          'A creator application already exists for this user',
        );
      }
      if (error instanceof CreatorHandleTakenError) {
        throw new DomainError('CREATOR_HANDLE_TAKEN', 409, 'The creator handle is already in use');
      }
      throw error;
    }
  }

  async getApplication(userId: string): Promise<CreatorApplicationResponse> {
    const application = await this.repository.findApplication(userId);
    if (!application) {
      throw new DomainError(
        'CREATOR_PROFILE_NOT_FOUND',
        404,
        'No creator application exists for this user',
      );
    }
    return toApplicationResponse(application);
  }
}

function toApplicationResponse(application: {
  handle: string;
  bio: string | null;
  about: string | null;
  categories: string[];
  status: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';
  payoutKycStatus: 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  createdAt: Date;
}): CreatorApplicationResponse {
  return CreatorApplicationResponse.parse({
    handle: application.handle,
    bio: application.bio,
    about: application.about,
    categories: application.categories,
    status: application.status,
    payoutKycStatus: application.payoutKycStatus,
    createdAt: application.createdAt.toISOString(),
  });
}
