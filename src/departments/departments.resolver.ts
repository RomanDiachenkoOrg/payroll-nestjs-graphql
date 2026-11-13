import { UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { Department, DepartmentInput } from './department.model';
import { DepartmentsService } from './departments.service';

@Resolver(() => Department)
@UseGuards(JwtAuthGuard, RolesGuard)
export class DepartmentsResolver {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Query(() => [Department])
  @Roles(Role.ADMIN, Role.MANAGER)
  departments(): Promise<Department[]> {
    return this.departmentsService.findAll();
  }

  @Query(() => Department)
  @Roles(Role.ADMIN, Role.MANAGER)
  department(@Args('id', { type: () => Int }) id: number): Promise<Department> {
    return this.departmentsService.findOne(id);
  }

  @Mutation(() => Department)
  @Roles(Role.ADMIN)
  createDepartment(@Args('input') input: DepartmentInput, @CurrentUser() user: AuthUser): Promise<Department> {
    return this.departmentsService.create(input, user);
  }

  @Mutation(() => Department)
  @Roles(Role.ADMIN)
  updateDepartment(
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: DepartmentInput,
    @CurrentUser() user: AuthUser,
  ): Promise<Department> {
    return this.departmentsService.update(id, input, user);
  }

  @Mutation(() => Boolean)
  @Roles(Role.ADMIN)
  deleteDepartment(@Args('id', { type: () => Int }) id: number, @CurrentUser() user: AuthUser): Promise<boolean> {
    return this.departmentsService.remove(id, user);
  }
}
