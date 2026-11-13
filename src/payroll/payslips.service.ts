import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PayRun as PayRunRow, Payslip as PayslipRow } from '@prisma/client';
import { AuthUser } from '../common/auth-user';
import { toDateOnly } from '../common/dates';
import { PayRunStatus, PayType, Role } from '../common/enums';
import { PrismaService } from '../prisma/prisma.service';
import { Payslip } from './payroll.models';

export function toPayslip(p: PayslipRow & { payRun: PayRunRow }): Payslip {
  return {
    id: p.id,
    payRunId: p.payRunId,
    employeeId: p.employeeId,
    payType: p.payType as PayType,
    regularHours: p.regularHours,
    overtimeHours: p.overtimeHours,
    grossCents: p.grossCents,
    taxCents: p.taxCents,
    socialCents: p.socialCents,
    pensionCents: p.pensionCents,
    otherCents: p.otherCents,
    netCents: p.netCents,
    periodStart: toDateOnly(p.payRun.periodStart),
    periodEnd: toDateOnly(p.payRun.periodEnd),
    payDate: toDateOnly(p.payRun.payDate),
    runStatus: p.payRun.status as PayRunStatus,
  };
}

const FINAL = [PayRunStatus.APPROVED, PayRunStatus.PAID] as string[];

@Injectable()
export class PayslipsService {
  constructor(private readonly prisma: PrismaService) {}

  async forRun(payRunId: number): Promise<Payslip[]> {
    const rows = await this.prisma.payslip.findMany({
      where: { payRunId },
      include: { payRun: true },
      orderBy: [{ employee: { department: { name: 'asc' } } }, { employee: { lastName: 'asc' } }],
    });
    return rows.map(toPayslip);
  }

  async forEmployee(employeeId: number, finalOnly: boolean): Promise<Payslip[]> {
    const rows = await this.prisma.payslip.findMany({
      where: { employeeId, ...(finalOnly ? { payRun: { status: { in: FINAL } } } : {}) },
      include: { payRun: true },
      orderBy: { payRun: { periodStart: 'desc' } },
    });
    return rows.map(toPayslip);
  }

  /** Loads a payslip the user is allowed to see. */
  async findForUser(id: number, user: AuthUser): Promise<Payslip> {
    const row = await this.prisma.payslip.findUnique({ where: { id }, include: { payRun: true } });
    if (!row) throw new NotFoundException(`Payslip ${id} not found`);
    const slip = toPayslip(row);
    if (user.role !== Role.ADMIN && !(user.employeeId === slip.employeeId && FINAL.includes(slip.runStatus))) {
      throw new ForbiddenException('You cannot view this payslip');
    }
    return slip;
  }
}
