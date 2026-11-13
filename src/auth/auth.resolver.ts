import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthPayload, LoginInput, UserModel } from './auth.models';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

@Resolver()
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuthResolver {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput): Promise<AuthPayload> {
    return this.auth.login(input.email, input.password);
  }

  @Query(() => UserModel)
  async me(@CurrentUser() user: AuthUser): Promise<UserModel> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return this.auth.toUserModel(u);
  }

  @Query(() => [UserModel])
  @Roles(Role.ADMIN)
  users(): Promise<UserModel[]> {
    return this.auth.listUsers();
  }
}
