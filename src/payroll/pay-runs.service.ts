import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PayRun as PayRunRow } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { monthLabel, monthPeriod, parseDateOnly, toDateOnly } from '../common/dates';
import { PayRunStatus } from '../common/enums';
import { PrismaService } from '../prisma/prisma.service';
import { computePayRun } from './pay-run-calculation';
import { CreatePayRunInput, PayRun } from './payroll.models';

type RunWithTotals = PayRunRow & { payslips: { grossCents: number; netCents: number }[] };

export function toPayRun(r: RunWithTotals): PayRun {
  return {
    id: r.id,
    label: monthLabel(r.periodStart),
    periodStart: toDateOnly(r.periodStart),
    periodEnd: toDateOnly(r.periodEnd),
    payDate: toDateOnly(r.payDate),
    status: r.status as PayRunStatus,
    locked: r.status === PayRunStatus.PAID,
    createdAt: r.createdAt,
    calculatedAt: r.calculatedAt,
    approvedAt: r.approvedAt,
    paidAt: r.paidAt,
    employeeCount: r.payslips.length,
    grossCents: r.payslips.reduce((s, p) => s + p.grossCents, 0),
    netCents: r.payslips.reduce((s, p) => s + p.netCents, 0),
  };
}

const totalsInclude = { payslips: { select: { grossCents: true, netCents: true } } } as const;

/** Allowed status transitions of a pay run. */
export const TRANSITIONS: Record<string, PayRunStatus[]> = {
  calculate: [PayRunStatus.DRAFT, PayRunStatus.CALCULATED],
  approve: [PayRunStatus.CALCULATED],
  pay: [PayRunStatus.APPROVED],
};

@Injectable()
export class PayRunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<PayRun[]> {
    const runs = await this.prisma.payRun.findMany({ include: totalsInclude, orderBy: { periodStart: 'desc' } });
    return runs.map(toPayRun);
  }

  async findOne(id: number): Promise<PayRun> {
    const run = await this.prisma.payRun.findUnique({ where: { id }, include: totalsInclude });
    if (!run) throw new NotFoundException(`Pay run ${id} not found`);
    return toPayRun(run);
  }

  async lastPaid(): Promise<PayRun | null> {
    const run = await this.prisma.payRun.findFirst({ where: { status: PayRunStatus.PAID }, include: totalsInclude, orderBy: { periodStart: 'desc' } });
    return run ? toPayRun(run) : null;
  }

  async nextPayDate(): Promise<string | null> {
    const run = await this.prisma.payRun.findFirst({ where: { status: { not: PayRunStatus.PAID } }, orderBy: { payDate: 'asc' } });
    return run ? toDateOnly(run.payDate) : null;
  }

  async create(input: CreatePayRunInput, user: AuthUser): Promise<PayRun> {
    const period = monthPeriod(input.month);
    if (!period) throw new BadRequestException('Month must be YYYY-MM');
    const payDate = input.payDate ? parseDateOnly(input.payDate) : period.end;
    if (!payDate) throw new BadRequestException('Pay date must be a valid date');
    if (payDate < period.start) throw new BadRequestException('Pay date cannot be before the start of the period');
    const existing = await this.prisma.payRun.findUnique({ where: { periodStart: period.start } });
    if (existing) throw new ConflictException(`A pay run for ${monthLabel(period.start)} already exists`);

    const run = await this.prisma.payRun.create({ data: { periodStart: period.start, periodEnd: period.end, payDate } });
    await this.audit.log(user, 'payrun.created', 'pay_run', run.id, monthLabel(period.start));
    return this.findOne(run.id);
  }

  private async assertTransition(id: number, action: keyof typeof TRANSITIONS): Promise<PayRun> {
    const run = await this.findOne(id);
    if (run.locked) throw new ConflictException('This pay run has been paid and is locked');
    if (!TRANSITIONS[action].includes(run.status)) {
      throw new ConflictException(`Cannot ${action} a pay run that is ${run.status.toLowerCase()}`);
    }
    return run;
  }

  async calculate(id: number, user: AuthUser): Promise<PayRun> {
    const run = await this.assertTransition(id, 'calculate');
    await computePayRun(this.prisma, id);
    await this.audit.log(user, 'payrun.calculated', 'pay_run', id, run.label);
    return this.findOne(id);
  }

  async approve(id: number, user: AuthUser): Promise<PayRun> {
    const run = await this.assertTransition(id, 'approve');
    if (run.employeeCount === 0) throw new ConflictException('Cannot approve a pay run without payslips');
    await this.prisma.payRun.update({ where: { id }, data: { status: PayRunStatus.APPROVED, approvedAt: new Date() } });
    await this.audit.log(user, 'payrun.approved', 'pay_run', id, run.label);
    return this.findOne(id);
  }

  async markPaid(id: number, user: AuthUser): Promise<PayRun> {
    const run = await this.assertTransition(id, 'pay');
    await this.prisma.payRun.update({ where: { id }, data: { status: PayRunStatus.PAID, paidAt: new Date() } });
    await this.audit.log(user, 'payrun.paid', 'pay_run', id, run.label);
    return this.findOne(id);
  }
}
