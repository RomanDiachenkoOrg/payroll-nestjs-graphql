import { ForbiddenException, UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { Department } from '../departments/department.model';
import { Loaders } from '../loaders/loaders';
import { GqlLoaders } from '../loaders/loaders.decorator';
import { Payslip } from '../payroll/payroll.models';
import { PayslipsService } from '../payroll/payslips.service';
import { Employee, EmployeeFilterInput, EmployeeInput, EmployeePage, RaiseInput, SalaryChange } from './employee.model';
import { EmployeesService } from './employees.service';

@Resolver(() => Employee)
@UseGuards(JwtAuthGuard, RolesGuard)
export class EmployeesResolver {
  constructor(
    private readonly employeesService: EmployeesService,
    private readonly payslipsService: PayslipsService,
  ) {}

  @Query(() => EmployeePage)
  @Roles(Role.ADMIN, Role.MANAGER)
  employees(@Args('filter', { nullable: true }) filter?: EmployeeFilterInput): Promise<EmployeePage> {
    return this.employeesService.list(filter ?? {});
  }

  @Query(() => Employee)
  employee(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Employee> {
    if (user.role === Role.EMPLOYEE && user.employeeId !== id) {
      throw new ForbiddenException('You can only view your own profile');
    }
    return this.employeesService.findOne(id);
  }

  @Mutation(() => Employee)
  @Roles(Role.ADMIN)
  createEmployee(@Args('input') input: EmployeeInput, @CurrentUser() user: AuthUser): Promise<Employee> {
    return this.employeesService.create(input, user);
  }

  @Mutation(() => Employee)
  @Roles(Role.ADMIN)
  updateEmployee(
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: EmployeeInput,
    @CurrentUser() user: AuthUser,
  ): Promise<Employee> {
    return this.employeesService.update(id, input, user);
  }

  @Mutation(() => Employee)
  @Roles(Role.ADMIN)
  deactivateEmployee(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Employee> {
    return this.employeesService.setActive(id, false, user);
  }

  @Mutation(() => Employee)
  @Roles(Role.ADMIN)
  activateEmployee(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<Employee> {
    return this.employeesService.setActive(id, true, user);
  }

  @Mutation(() => Employee)
  @Roles(Role.ADMIN)
  addRaise(
    @Args('employeeId', { type: () => Int }) employeeId: number,
    @Args('input') input: RaiseInput,
    @CurrentUser() user: AuthUser,
  ): Promise<Employee> {
    return this.employeesService.addRaise(employeeId, input, user);
  }

  @ResolveField(() => Department)
  department(@Parent() employee: Employee, @GqlLoaders() loaders: Loaders): Promise<Department> {
    return loaders.department.load(employee.departmentId);
  }

  @ResolveField(() => [SalaryChange])
  salaryHistory(@Parent() employee: Employee, @CurrentUser() user: AuthUser): Promise<SalaryChange[]> {
    this.assertCanSeePay(employee, user);
    return this.employeesService.salaryHistory(employee.id);
  }

  @ResolveField(() => [Payslip])
  payslips(@Parent() employee: Employee, @CurrentUser() user: AuthUser): Promise<Payslip[]> {
    this.assertCanSeePay(employee, user);
    return this.payslipsService.forEmployee(employee.id, user.role !== Role.ADMIN);
  }

  private assertCanSeePay(employee: Employee, user: AuthUser): void {
    if (user.role !== Role.ADMIN && user.employeeId !== employee.id) {
      throw new ForbiddenException('Pay details are only visible to administrators and the employee');
    }
  }
}
