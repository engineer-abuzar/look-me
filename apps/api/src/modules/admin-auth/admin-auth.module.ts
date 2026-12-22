import { Module } from '@nestjs/common';
import { InfrastructureModule } from '../../infrastructure/infrastructure.module.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminSessionGuard } from './admin-auth.guard.js';
import { AdminAuthRepository } from './admin-auth.repository.js';
import { AdminAuthService } from './admin-auth.service.js';

@Module({
  imports: [InfrastructureModule],
  controllers: [AdminAuthController],
  providers: [AdminAuthService, AdminAuthRepository, AdminSessionGuard],
  exports: [AdminSessionGuard],
})
export class AdminAuthModule {}
