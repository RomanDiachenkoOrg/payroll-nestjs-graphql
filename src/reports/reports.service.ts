import { BadRequestException, Injectable } from '@nestjs/common';
import { Field, Int, ObjectType } from '@nestjs/graphql';
import { monthLabel, monthPeriod, toMonth, todayUtc } from '../common/dates';
import { PayRunStatus, TimesheetStatus } from '../common/enums';
import { PayRunsService } from '../payroll/pay-runs.service';
import { PayRun } from '../payroll/payroll.models';
import { PrismaService } from '../prisma/prisma.service';

@ObjectType()
export class DepartmentCost {
  @Field()
  department!: string;

  @Field(() => Int)
  employees!: number;

  @Field(() => Int)
  grossCents!: number;

  @Field(() => Int)
  taxCents!: number;

  @Field(() => Int)
  socialCents!: number;

  @Field(() => Int)
  pensionCents!: number;

  @Field(() => Int)
  otherCents!: number;

  @Field(() => Int)
  netCents!: number;
}

@ObjectType()
export class PayrollCostReport {
  @Field({ description: 'YYYY-MM' })
  from!: string;

  @Field({ description: 'YYYY-MM' })
  to!: string;

  @Field()
  label!: string;

  @Field(() => [DepartmentCost])
  rows!: DepartmentCost[];

  @Field(() => DepartmentCost)
  total!: DepartmentCost;
}

@ObjectType()
export class DashboardStats {
  @Field(() => Int)
  headcount!: number;

  @Field(() => Int)
  inactiveCount!: number;

  @Field(() => Int)
  pendingTimesheets!: number;

  @Field(() => PayRun, { nullable: true })
  lastPayRun?: PayRun | null;

  @Field(() => String, { nullable: true, description: 'YYYY-MM-DD' })
  nextPayDate?: string | null;

  @Field(() => [PayRun])
  recentRuns!: PayRun[];
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payRuns: PayRunsService,
  ) {}

  /** Defaults to the last six months. */
  resolveRange(from?: string, to?: string): { from: string; to: string } {
    const now = todayUtc();
    const sixAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
    return { from: from || toMonth(sixAgo), to: to || toMonth(now) };
  }

  async payrollCost(fromMonth?: string, toMonth_?: string): Promise<PayrollCostReport> {
    const { from, to } = this.resolveRange(fromMonth, toMonth_);
    const start = monthPeriod(from);
    const end = monthPeriod(to);
    if (!start || !end) throw new BadRequestException('Months must be YYYY-MM');
    if (end.start < start.start) throw new BadRequestException('The end of the range must not be before the start');

    const slips = await this.prisma.payslip.findMany({
      where: {
        payRun: {
          status: { in: [PayRunStatus.APPROVED, PayRunStatus.PAID] },
          periodStart: { gte: start.start },
          periodEnd: { lte: end.end },
        },
      },
      include: { employee: { include: { department: true } } },
    });

    const byDept = new Map<string, DepartmentCost & { ids: Set<number> }>();
    for (const s of slips) {
      const name = s.employee.department.name;
      const row =
        byDept.get(name) ??
        { department: name, employees: 0, grossCents: 0, taxCents: 0, socialCents: 0, pensionCents: 0, otherCents: 0, netCents: 0, ids: new Set<number>() };
      row.ids.add(s.employeeId);
      row.grossCents += s.grossCents;
      row.taxCents += s.taxCents;
      row.socialCents += s.socialCents;
      row.pensionCents += s.pensionCents;
      row.otherCents += s.otherCents;
      row.netCents += s.netCents;
      byDept.set(name, row);
    }
    const rows: DepartmentCost[] = [...byDept.values()]
      .sort((a, b) => a.department.localeCompare(b.department))
      .map(({ ids, ...r }) => ({ ...r, employees: ids.size }));

    const total: DepartmentCost = rows.reduce(
      (t, r) => ({
        department: 'Total',
        employees: t.employees + r.employees,
        grossCents: t.grossCents + r.grossCents,
        taxCents: t.taxCents + r.taxCents,
        socialCents: t.socialCents + r.socialCents,
        pensionCents: t.pensionCents + r.pensionCents,
        otherCents: t.otherCents + r.otherCents,
        netCents: t.netCents + r.netCents,
      }),
      { department: 'Total', employees: 0, grossCents: 0, taxCents: 0, socialCents: 0, pensionCents: 0, otherCents: 0, netCents: 0 },
    );
    return { from, to, label: `${monthLabel(start.start)} - ${monthLabel(end.start)}`, rows, total };
  }

  async dashboard(departmentId?: number | null): Promise<DashboardStats> {
    const [headcount, inactiveCount, pendingTimesheets, lastPayRun, nextPayDate, runs] = await Promise.all([
      this.prisma.employee.count({ where: { active: true } }),
      this.prisma.employee.count({ where: { active: false } }),
      this.prisma.timesheet.count({
        where: { status: TimesheetStatus.SUBMITTED, ...(departmentId ? { employee: { departmentId } } : {}) },
      }),
      this.payRuns.lastPaid(),
      this.payRuns.nextPayDate(),
      this.payRuns.list(),
    ]);
    return { headcount, inactiveCount, pendingTimesheets, lastPayRun, nextPayDate, recentRuns: runs.slice(0, 6).reverse() };
  }
}
