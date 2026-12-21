import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/index.js';
import { InfrastructureModule } from '../../infrastructure/infrastructure.module.js';
import { RateLimitGuard } from '../../common/rate-limiting/rate-limit.guard.js';
import { CreatorController } from './creator.controller.js';
import { CreatorRepository } from './creator.repository.js';
import { CreatorService } from './creator.service.js';

@Module({
  imports: [AuthModule, InfrastructureModule],
  controllers: [CreatorController],
  providers: [CreatorService, CreatorRepository, RateLimitGuard],
})
export class CreatorModule {}
