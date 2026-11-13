import { Module } from '@nestjs/common';
import { PayRunsResolver, PayslipsResolver } from './pay-runs.resolver';
import { PayRunsService } from './pay-runs.service';
import { PayslipsService } from './payslips.service';

@Module({
  providers: [PayRunsService, PayslipsService, PayRunsResolver, PayslipsResolver],
  exports: [PayRunsService, PayslipsService],
})
export class PayrollModule {}
