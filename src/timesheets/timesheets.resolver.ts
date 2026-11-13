import { UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { Employee } from '../employees/employee.model';
import { Loaders } from '../loaders/loaders';
import { GqlLoaders } from '../loaders/loaders.decorator';
import { RejectTimesheetInput, SaveTimesheetInput, Timesheet, TimesheetFilterInput } from './timesheet.model';
import { TimesheetsService } from './timesheets.service';

@Resolver(() => Timesheet)
@UseGuards(JwtAuthGuard, RolesGuard)
export class TimesheetsResolver {
  constructor(private readonly timesheetsService: TimesheetsService) {}

  @Query(() => [Timesheet])
  timesheets(
    @CurrentUser() user: AuthUser,
    @Args('filter', { nullable: true }) filter?: TimesheetFilterInput,
  ): Promise<Timesheet[]> {
    return this.timesheetsService.list(user, filter ?? {});
  }

  @Query(() => Timesheet)
  timesheet(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Timesheet> {
    return this.timesheetsService.findForUser(id, user);
  }

  @Mutation(() => Timesheet, { description: 'Creates or updates a weekly timesheet (draft)' })
  saveTimesheet(@Args('input') input: SaveTimesheetInput, @CurrentUser() user: AuthUser): Promise<Timesheet> {
    return this.timesheetsService.save(input, user);
  }

  @Mutation(() => Timesheet)
  submitTimesheet(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Timesheet> {
    return this.timesheetsService.submit(id, user);
  }

  @Mutation(() => Timesheet)
  @Roles(Role.ADMIN, Role.MANAGER)
  approveTimesheet(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Timesheet> {
    return this.timesheetsService.approve(id, user);
  }

  @Mutation(() => Timesheet)
  @Roles(Role.ADMIN, Role.MANAGER)
  rejectTimesheet(@Args('input') input: RejectTimesheetInput, @CurrentUser() user: AuthUser): Promise<Timesheet> {
    return this.timesheetsService.reject(input.id, input.reason, user);
  }

  @ResolveField(() => Employee)
  employee(@Parent() t: Timesheet, @GqlLoaders() loaders: Loaders): Promise<Employee> {
    return loaders.employee.load(t.employeeId);
  }
}
