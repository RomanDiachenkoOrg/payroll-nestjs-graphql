import { Controller, Get, Header, Param, ParseIntPipe, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { AuthUser } from '../common/auth-user';
import { toCsv } from '../common/csv';
import { CurrentUser, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { formatDecimal } from '../common/money';
import { PayRunsService } from '../payroll/pay-runs.service';
import { PayslipsService } from '../payroll/payslips.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from './reports.service';

/** CSV downloads. Authenticated with the same JWT (header or cookie). */
@Controller('exports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ExportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly payRuns: PayRunsService,
    private readonly payslips: PayslipsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('payroll-cost.csv')
  @Roles(Role.ADMIN, Role.MANAGER)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async payrollCost(@Query('from') from: string | undefined, @Query('to') to: string | undefined, @Res() res: Response): Promise<void> {
    const report = await this.reports.payrollCost(from, to);
    const line = (r: typeof report.total) => [
      r.department,
      r.employees,
      formatDecimal(r.grossCents),
      formatDecimal(r.taxCents),
      formatDecimal(r.socialCents),
      formatDecimal(r.otherCents),
      formatDecimal(r.netCents),
    ];
    const csv = toCsv([
      ['department', 'employees', 'gross', 'income_tax', 'social', 'other', 'net'],
      ...report.rows.map(line),
      line(report.total),
    ]);
    res.setHeader('Content-Disposition', `attachment; filename="payroll-cost-${report.from}-to-${report.to}.csv"`);
    res.send(csv);
  }

  @Get('pay-runs/:id')
  @Roles(Role.ADMIN)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async payRun(@Param('id', ParseIntPipe) id: number, @Res() res: Response): Promise<void> {
    const run = await this.payRuns.findOne(id);
    const slips = await this.payslips.forRun(id);
    const employees = await this.prisma.employee.findMany({
      where: { id: { in: slips.map((s) => s.employeeId) } },
      include: { department: true },
    });
    const byId = new Map(employees.map((e) => [e.id, e]));
    const csv = toCsv([
      ['employee_id', 'employee', 'department', 'pay_type', 'regular_hours', 'overtime_hours', 'gross', 'income_tax', 'social', 'pension', 'other', 'net'],
      ...slips.map((s) => {
        const e = byId.get(s.employeeId);
        return [
          s.employeeId,
          e ? `${e.firstName} ${e.lastName}` : '',
          e?.department.name ?? '',
          s.payType,
          s.regularHours.toFixed(2),
          s.overtimeHours.toFixed(2),
          formatDecimal(s.grossCents),
          formatDecimal(s.taxCents),
          formatDecimal(s.socialCents),
          formatDecimal(s.pensionCents),
          formatDecimal(s.otherCents),
          formatDecimal(s.netCents),
        ];
      }),
    ]);
    res.setHeader('Content-Disposition', `attachment; filename="payrun-${run.periodStart.slice(0, 7)}.csv"`);
    res.send(csv);
  }

  @Get('payslips/:id')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async payslip(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const s = await this.payslips.findForUser(id, user);
    const e = await this.prisma.employee.findUniqueOrThrow({ where: { id: s.employeeId }, include: { department: true } });
    const csv = toCsv([
      ['field', 'value'],
      ['employee', `${e.firstName} ${e.lastName}`],
      ['department', e.department.name],
      ['period_start', s.periodStart],
      ['period_end', s.periodEnd],
      ['pay_date', s.payDate],
      ['pay_type', s.payType],
      ['regular_hours', s.regularHours.toFixed(2)],
      ['overtime_hours', s.overtimeHours.toFixed(2)],
      ['gross', formatDecimal(s.grossCents)],
      ['income_tax', formatDecimal(s.taxCents)],
      ['social', formatDecimal(s.socialCents)],
      ['pension', formatDecimal(s.pensionCents)],
      ['other', formatDecimal(s.otherCents)],
      ['net', formatDecimal(s.netCents)],
      ['currency', 'USD'],
    ]);
    res.setHeader('Content-Disposition', `attachment; filename="payslip-${s.employeeId}-${s.periodStart.slice(0, 7)}.csv"`);
    res.send(csv);
  }
}
