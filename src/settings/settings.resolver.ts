import { BadRequestException, UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AuditLogEntry, AuditFilterInput } from '../audit/audit.model';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { formatPercent } from '../common/money';
import { validateBrackets } from '../payroll/calculator';
import { loadRates } from '../payroll/pay-run-calculation';
import { PrismaService } from '../prisma/prisma.service';
import { DeductionType, PayrollRates, UpdateRatesInput } from './settings.models';

@Resolver()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class SettingsResolver {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Query(() => PayrollRates)
  rates(): Promise<PayrollRates> {
    return loadRates(this.prisma);
  }

  @Query(() => [DeductionType])
  deductionTypes(): Promise<DeductionType[]> {
    return this.prisma.deductionType.findMany({ orderBy: { id: 'asc' } });
  }

  @Mutation(() => PayrollRates, { description: 'Replaces tax brackets and contribution rates; applies to the next calculation' })
  async updateRates(@Args('input') input: UpdateRatesInput, @CurrentUser() user: AuthUser): Promise<PayrollRates> {
    const brackets = input.brackets.map((b) => ({ lowerCents: b.lowerCents, upperCents: b.upperCents ?? null, rateBp: b.rateBp }));
    const error = validateBrackets(brackets);
    if (error) throw new BadRequestException(error);
    await this.prisma.$transaction([
      this.prisma.taxBracket.deleteMany(),
      this.prisma.taxBracket.createMany({ data: brackets }),
      this.prisma.deductionType.update({ where: { code: 'SOCIAL' }, data: { rateBp: input.socialBp } }),
      this.prisma.deductionType.update({ where: { code: 'PENSION' }, data: { rateBp: input.pensionBp } }),
    ]);
    await this.audit.log(
      user,
      'settings.updated',
      'settings',
      null,
      `${brackets.length} tax brackets, social ${formatPercent(input.socialBp)}%, pension ${formatPercent(input.pensionBp)}%`,
    );
    return loadRates(this.prisma);
  }

  @Query(() => [AuditLogEntry])
  auditLogs(@Args('filter', { nullable: true }) filter?: AuditFilterInput): Promise<AuditLogEntry[]> {
    return this.audit.list(filter ?? {});
  }
}
