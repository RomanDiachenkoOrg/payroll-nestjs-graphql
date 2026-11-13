import { Module } from '@nestjs/common';
import { DomainModule } from '../domain.module';
import { AdminController } from './admin.controller';
import { AdminAuthGuard } from './admin-auth';

@Module({
  imports: [DomainModule],
  controllers: [AdminController],
  providers: [AdminAuthGuard],
})
export class AdminModule {}
