import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { DashboardStats, PayrollCostReport, ReportsService } from './reports.service';

@Resolver()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER)
export class ReportsResolver {
  constructor(private readonly reports: ReportsService) {}

  @Query(() => PayrollCostReport, { description: 'Payroll cost by department for approved and paid runs' })
  payrollCostReport(
    @Args('from', { nullable: true, description: 'YYYY-MM' }) from?: string,
    @Args('to', { nullable: true, description: 'YYYY-MM' }) to?: string,
  ): Promise<PayrollCostReport> {
    return this.reports.payrollCost(from, to);
  }

  @Query(() => DashboardStats)
  dashboard(@CurrentUser() user: AuthUser): Promise<DashboardStats> {
    return this.reports.dashboard(user.role === Role.MANAGER ? user.departmentId : null);
  }
}
