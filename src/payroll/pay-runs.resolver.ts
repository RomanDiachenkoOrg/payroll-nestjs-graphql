import { UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { Employee } from '../employees/employee.model';
import { Loaders } from '../loaders/loaders';
import { GqlLoaders } from '../loaders/loaders.decorator';
import { PayRunsService } from './pay-runs.service';
import { CreatePayRunInput, PayRun, Payslip } from './payroll.models';
import { PayslipsService } from './payslips.service';

@Resolver(() => PayRun)
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class PayRunsResolver {
  constructor(
    private readonly payRunsService: PayRunsService,
    private readonly payslipsService: PayslipsService,
  ) {}

  @Query(() => [PayRun])
  payRuns(): Promise<PayRun[]> {
    return this.payRunsService.list();
  }

  @Query(() => PayRun)
  payRun(@Args('id', { type: () => Int }) id: number): Promise<PayRun> {
    return this.payRunsService.findOne(id);
  }

  @Mutation(() => PayRun)
  createPayRun(@Args('input') input: CreatePayRunInput, @CurrentUser() user: AuthUser): Promise<PayRun> {
    return this.payRunsService.create(input, user);
  }

  @Mutation(() => PayRun, { description: 'Computes payslips for all active employees (DRAFT or CALCULATED runs only)' })
  calculatePayRun(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<PayRun> {
    return this.payRunsService.calculate(id, user);
  }

  @Mutation(() => PayRun)
  approvePayRun(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<PayRun> {
    return this.payRunsService.approve(id, user);
  }

  @Mutation(() => PayRun, { description: 'Marks an approved run as paid; the run is locked afterwards' })
  markPayRunPaid(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<PayRun> {
    return this.payRunsService.markPaid(id, user);
  }

  @ResolveField(() => [Payslip])
  payslips(@Parent() run: PayRun): Promise<Payslip[]> {
    return this.payslipsService.forRun(run.id);
  }
}

@Resolver(() => Payslip)
@UseGuards(JwtAuthGuard, RolesGuard)
export class PayslipsResolver {
  constructor(private readonly payslipsService: PayslipsService) {}

  @Query(() => Payslip)
  payslip(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Payslip> {
    return this.payslipsService.findForUser(id, user);
  }

  @Query(() => [Payslip], { description: 'Approved and paid payslips of the signed-in employee' })
  myPayslips(@CurrentUser() user: AuthUser): Promise<Payslip[]> {
    if (!user.employeeId) return Promise.resolve([]);
    return this.payslipsService.forEmployee(user.employeeId, true);
  }

  @ResolveField(() => Employee)
  employee(@Parent() slip: Payslip, @GqlLoaders() loaders: Loaders): Promise<Employee> {
    return loaders.employee.load(slip.employeeId);
  }
}
