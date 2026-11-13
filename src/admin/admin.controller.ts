import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Render,
  Res,
  UnauthorizedException,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators';
import { Role, TimesheetStatus } from '../common/enums';
import { ACCESS_TOKEN_COOKIE } from '../common/guards';
import { DepartmentsService } from '../departments/departments.service';
import { EmployeesService } from '../employees/employees.service';
import { PayRunsService } from '../payroll/pay-runs.service';
import { PayslipsService } from '../payroll/payslips.service';
import { ReportsService } from '../reports/reports.service';
import { TimesheetsService } from '../timesheets/timesheets.service';
import { AdminAuthGuard, AdminExceptionFilter } from './admin-auth';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function safeNext(next?: string): string {
  return next && next.startsWith('/admin') && !next.startsWith('//') ? next : '/admin';
}

function errorMessage(err: unknown): string {
  if (err instanceof HttpException) {
    const body = err.getResponse() as string | { message?: string | string[] };
    const m = typeof body === 'string' ? body : body.message;
    return Array.isArray(m) ? m.join(' ') : m ?? err.message;
  }
  throw err;
}

function withMessage(url: string, key: 'notice' | 'error', msg: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(msg)}`;
}

@Controller('admin')
@UseFilters(AdminExceptionFilter)
export class AdminController {
  constructor(
    private readonly auth: AuthService,
    private readonly reports: ReportsService,
    private readonly employees: EmployeesService,
    private readonly departments: DepartmentsService,
    private readonly timesheets: TimesheetsService,
    private readonly payRuns: PayRunsService,
    private readonly payslips: PayslipsService,
  ) {}

  // ---- authentication ------------------------------------------------------

  @Get('login')
  @Render('login')
  loginPage(@Query('next') next?: string) {
    return { title: 'Sign in', next };
  }

  @Post('login')
  async login(@Body() body: { email?: string; password?: string; next?: string }, @Res() res: Response) {
    const email = (body.email ?? '').trim();
    const password = body.password ?? '';
    const errors: Record<string, string> = {};
    if (!email) errors.email = 'Email is required.';
    else if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
    if (!password) errors.password = 'Password is required.';
    if (Object.keys(errors).length) {
      return res.status(422).render('login', { title: 'Sign in', email, next: body.next, errors });
    }
    try {
      const { accessToken, user } = await this.auth.login(email, password);
      if (user.role === Role.EMPLOYEE) {
        return res.status(403).render('login', { title: 'Sign in', email, loginError: 'The admin console is available to administrators and managers. Use the GraphQL API for self-service.' });
      }
      res.cookie(ACCESS_TOKEN_COOKIE, accessToken, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 3600 * 1000 });
      return res.redirect(safeNext(body.next));
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        return res.status(401).render('login', { title: 'Sign in', email, next: body.next, loginError: 'Invalid email or password.' });
      }
      throw err;
    }
  }

  @Post('logout')
  logout(@Res() res: Response) {
    res.clearCookie(ACCESS_TOKEN_COOKIE);
    res.redirect('/admin/login?notice=' + encodeURIComponent('You have been signed out.'));
  }

  // ---- pages ---------------------------------------------------------------

  @Get()
  @UseGuards(AdminAuthGuard)
  @Render('dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    const stats = await this.reports.dashboard(user.role === Role.MANAGER ? user.departmentId : null);
    const max = Math.max(1, ...stats.recentRuns.map((r) => r.grossCents));
    const departments = await this.departments.findAll();
    return {
      title: 'Dashboard',
      nav: 'dashboard',
      user,
      stats,
      departments,
      chart: stats.recentRuns.map((r) => ({ label: r.label, grossCents: r.grossCents, pct: Math.round((r.grossCents / max) * 100) })),
    };
  }

  @Get('employees')
  @UseGuards(AdminAuthGuard)
  @Render('employees')
  async employeeList(
    @CurrentUser() user: AuthUser,
    @Query('search') search?: string,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
  ) {
    const deptId = departmentId ? parseInt(departmentId, 10) || undefined : undefined;
    const active = status === 'active' ? true : status === 'inactive' ? false : undefined;
    const result = await this.employees.list({ search, departmentId: deptId, active, page: parseInt(page ?? '1', 10) || 1, pageSize: 10 });
    const departments = await this.departments.findAll();
    const qs = (p: number) => {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (deptId) params.set('departmentId', String(deptId));
      if (status) params.set('status', status);
      params.set('page', String(p));
      return `/admin/employees?${params.toString()}`;
    };
    return {
      title: 'Employees',
      nav: 'employees',
      user,
      result,
      search,
      status: status ?? 'all',
      departments: departments.map((d) => ({ ...d, selected: d.id === deptId })),
      prevUrl: result.page > 1 ? qs(result.page - 1) : null,
      nextUrl: result.page < result.totalPages ? qs(result.page + 1) : null,
      first: result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1,
      last: Math.min(result.page * result.pageSize, result.total),
    };
  }

  @Get('employees/:id')
  @UseGuards(AdminAuthGuard)
  @Render('employee')
  async employeeDetail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const employee = await this.employees.findOne(id);
    const department = await this.departments.findOne(employee.departmentId);
    const showPay = user.role === Role.ADMIN;
    return {
      title: employee.fullName,
      nav: 'employees',
      user,
      employee,
      department,
      showPay,
      history: showPay ? await this.employees.salaryHistory(id) : [],
      payslips: showPay ? await this.payslips.forEmployee(id, false) : [],
    };
  }

  @Get('timesheets')
  @UseGuards(AdminAuthGuard)
  @Render('timesheets')
  async timesheetList(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('notice') notice?: string,
    @Query('error') error?: string,
  ) {
    const filter = (Object.values(TimesheetStatus) as string[]).includes(status ?? '') ? (status as TimesheetStatus) : undefined;
    const sheets = await this.timesheets.list(user, { status: filter });
    const names = new Map((await this.employees.findByIds([...new Set(sheets.map((t) => t.employeeId))])).map((e) => [e.id, e.fullName]));
    return {
      title: 'Timesheets',
      nav: 'timesheets',
      user,
      notice,
      error,
      status: filter ?? '',
      statuses: Object.values(TimesheetStatus).map((s) => ({ value: s, selected: s === filter })),
      timesheets: sheets.map((t) => ({
        ...t,
        employeeName: names.get(t.employeeId) ?? `#${t.employeeId}`,
        canDecide: t.status === TimesheetStatus.SUBMITTED && t.employeeId !== user.employeeId,
      })),
    };
  }

  @Post('timesheets/:id/approve')
  @UseGuards(AdminAuthGuard)
  async approveTimesheet(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const back = '/admin/timesheets?status=SUBMITTED';
    try {
      await this.timesheets.approve(id, user);
      res.redirect(withMessage(back, 'notice', 'Timesheet approved.'));
    } catch (err) {
      res.redirect(withMessage(back, 'error', errorMessage(err)));
    }
  }

  @Post('timesheets/:id/reject')
  @UseGuards(AdminAuthGuard)
  async rejectTimesheet(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string,
    @Res() res: Response,
  ) {
    const back = '/admin/timesheets?status=SUBMITTED';
    try {
      await this.timesheets.reject(id, reason ?? '', user);
      res.redirect(withMessage(back, 'notice', 'Timesheet rejected.'));
    } catch (err) {
      res.redirect(withMessage(back, 'error', errorMessage(err)));
    }
  }

  private assertAdmin(user: AuthUser): void {
    if (user.role !== Role.ADMIN) throw new ForbiddenException('Pay runs are managed by administrators.');
  }

  @Get('pay-runs')
  @UseGuards(AdminAuthGuard)
  @Render('pay-runs')
  async payRunList(@CurrentUser() user: AuthUser, @Query('notice') notice?: string, @Query('error') error?: string) {
    this.assertAdmin(user);
    const now = new Date();
    return {
      title: 'Pay runs',
      nav: 'payruns',
      user,
      notice,
      error,
      runs: await this.payRuns.list(),
      defaultMonth: now.toISOString().slice(0, 7),
    };
  }

  @Post('pay-runs')
  @UseGuards(AdminAuthGuard)
  async createPayRun(@CurrentUser() user: AuthUser, @Body() body: { month?: string; payDate?: string }, @Res() res: Response) {
    this.assertAdmin(user);
    try {
      if (!body.month) throw new BadRequestException('Choose a pay period month.');
      const run = await this.payRuns.create({ month: body.month, payDate: body.payDate || undefined }, user);
      res.redirect(withMessage(`/admin/pay-runs/${run.id}`, 'notice', `Pay run for ${run.label} created.`));
    } catch (err) {
      res.redirect(withMessage('/admin/pay-runs', 'error', errorMessage(err)));
    }
  }

  @Get('pay-runs/:id')
  @UseGuards(AdminAuthGuard)
  @Render('pay-run')
  async payRunDetail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Query('notice') notice?: string,
    @Query('error') error?: string,
  ) {
    this.assertAdmin(user);
    const run = await this.payRuns.findOne(id);
    const slips = await this.payslips.forRun(id);
    const employees = new Map((await this.employees.findByIds(slips.map((s) => s.employeeId))).map((e) => [e.id, e]));
    const totals = slips.reduce(
      (t, s) => ({
        gross: t.gross + s.grossCents,
        tax: t.tax + s.taxCents,
        social: t.social + s.socialCents,
        pension: t.pension + s.pensionCents,
        other: t.other + s.otherCents,
        net: t.net + s.netCents,
      }),
      { gross: 0, tax: 0, social: 0, pension: 0, other: 0, net: 0 },
    );
    return {
      title: `Pay run ${run.label}`,
      nav: 'payruns',
      user,
      notice,
      error,
      run,
      canCalculate: run.status === 'DRAFT' || run.status === 'CALCULATED',
      canApprove: run.status === 'CALCULATED' && run.employeeCount > 0,
      canPay: run.status === 'APPROVED',
      payslips: slips.map((s) => ({ ...s, employeeName: employees.get(s.employeeId)?.fullName ?? '', hourly: s.payType === 'HOURLY' })),
      totals,
    };
  }

  @Post('pay-runs/:id/:action')
  @UseGuards(AdminAuthGuard)
  async payRunAction(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('action') action: string,
    @Res() res: Response,
  ) {
    this.assertAdmin(user);
    const back = `/admin/pay-runs/${id}`;
    try {
      if (action === 'calculate') await this.payRuns.calculate(id, user);
      else if (action === 'approve') await this.payRuns.approve(id, user);
      else if (action === 'pay') await this.payRuns.markPaid(id, user);
      else throw new BadRequestException('Unknown action');
      const done = { calculate: 'Payslips calculated.', approve: 'Pay run approved.', pay: 'Pay run marked as paid. It is now locked.' }[action];
      res.redirect(withMessage(back, 'notice', done ?? 'Done.'));
    } catch (err) {
      res.redirect(withMessage(back, 'error', errorMessage(err)));
    }
  }

  @Get('payslips/:id')
  @UseGuards(AdminAuthGuard)
  @Render('payslip')
  async payslip(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const slip = await this.payslips.findForUser(id, user);
    const employee = await this.employees.findOne(slip.employeeId);
    const department = await this.departments.findOne(employee.departmentId);
    return {
      title: `Payslip ${employee.fullName}`,
      layout: 'print-layout',
      user,
      slip,
      employee,
      department,
      hourly: slip.payType === 'HOURLY',
      deductions: slip.taxCents + slip.socialCents + slip.pensionCents + slip.otherCents,
    };
  }

  @Get('reports')
  @UseGuards(AdminAuthGuard)
  @Render('reports')
  async reportPage(@CurrentUser() user: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    let report = null;
    let error: string | null = null;
    try {
      report = await this.reports.payrollCost(from, to);
    } catch (err) {
      error = errorMessage(err);
    }
    const range = this.reports.resolveRange(from, to);
    return { title: 'Reports', nav: 'reports', user, report, error, from: range.from, to: range.to };
  }
}
