import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Timesheet as TimesheetRow, TimesheetEntry } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { isMonday, parseDateOnly, toDateOnly } from '../common/dates';
import { Role, TimesheetStatus } from '../common/enums';
import { splitWeek } from '../payroll/calculator';
import { PrismaService } from '../prisma/prisma.service';
import { SaveTimesheetInput, Timesheet, TimesheetFilterInput } from './timesheet.model';

export const MAX_HOURS_PER_DAY = 24;

export function toTimesheet(t: TimesheetRow & { entries: TimesheetEntry[] }): Timesheet {
  const hours = [0, 0, 0, 0, 0, 0, 0];
  for (const e of t.entries) if (e.day >= 0 && e.day < 7) hours[e.day] = e.hours;
  const totalHours = hours.reduce((a, b) => a + b, 0);
  return {
    id: t.id,
    employeeId: t.employeeId,
    weekStart: toDateOnly(t.weekStart),
    status: t.status as TimesheetStatus,
    rejectReason: t.rejectReason,
    submittedAt: t.submittedAt,
    decidedAt: t.decidedAt,
    hours,
    totalHours,
    overtimeHours: splitWeek(totalHours).overtime,
  };
}

/** Validates the 7 daily values; returns a list of messages. */
export function validateHours(hours: number[]): string[] {
  const errors: string[] = [];
  if (hours.length !== 7) errors.push('Exactly 7 days of hours are required');
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  hours.forEach((h, i) => {
    if (!Number.isFinite(h) || h < 0 || h > MAX_HOURS_PER_DAY) errors.push(`${days[i] ?? `Day ${i + 1}`}: hours must be between 0 and 24`);
  });
  return errors;
}

@Injectable()
export class TimesheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Lists timesheets visible to the user. */
  async list(user: AuthUser, filter: TimesheetFilterInput = {}): Promise<Timesheet[]> {
    const where: Prisma.TimesheetWhereInput = {};
    if (filter.status) where.status = filter.status;
    if (user.role === Role.EMPLOYEE) {
      where.employeeId = user.employeeId ?? -1;
    } else if (user.role === Role.MANAGER) {
      where.employee = { departmentId: user.departmentId ?? -1 };
    } else {
      if (filter.departmentId) where.employee = { departmentId: filter.departmentId };
      if (filter.employeeId) where.employeeId = filter.employeeId;
    }
    const rows = await this.prisma.timesheet.findMany({
      where,
      include: { entries: true },
      orderBy: [{ weekStart: 'desc' }, { employee: { lastName: 'asc' } }],
      take: 200,
    });
    return rows.map(toTimesheet);
  }

  async findOne(id: number): Promise<Timesheet & { departmentId: number }> {
    const t = await this.prisma.timesheet.findUnique({ where: { id }, include: { entries: true, employee: { select: { departmentId: true } } } });
    if (!t) throw new NotFoundException(`Timesheet ${id} not found`);
    return { ...toTimesheet(t), departmentId: t.employee.departmentId };
  }

  async findForUser(id: number, user: AuthUser): Promise<Timesheet> {
    const t = await this.findOne(id);
    const visible =
      user.role === Role.ADMIN ||
      user.employeeId === t.employeeId ||
      (user.role === Role.MANAGER && user.departmentId === t.departmentId);
    if (!visible) throw new ForbiddenException('You cannot view this timesheet');
    return t;
  }

  async countByStatus(status: TimesheetStatus, departmentId?: number | null): Promise<number> {
    return this.prisma.timesheet.count({ where: { status, ...(departmentId ? { employee: { departmentId } } : {}) } });
  }

  async save(input: SaveTimesheetInput, user: AuthUser): Promise<Timesheet> {
    const errors = validateHours(input.hours);
    const weekStart = parseDateOnly(input.weekStart);
    if (!weekStart) errors.push('Week start must be a valid date');
    else if (!isMonday(weekStart)) errors.push('Week must start on a Monday');
    if (errors.length) throw new BadRequestException(errors);

    const entries = input.hours.map((hours, day) => ({ day, hours }));

    if (input.id) {
      const existing = await this.findOne(input.id);
      if (user.role !== Role.ADMIN && user.employeeId !== existing.employeeId) throw new ForbiddenException('You can only edit your own timesheets');
      if (existing.status !== TimesheetStatus.DRAFT && existing.status !== TimesheetStatus.REJECTED) {
        throw new ConflictException('Only draft or rejected timesheets can be edited');
      }
      await this.prisma.timesheet.update({
        where: { id: input.id },
        data: {
          status: TimesheetStatus.DRAFT,
          rejectReason: null,
          decidedAt: null,
          decidedById: null,
          entries: { deleteMany: {}, create: entries },
        },
      });
      await this.audit.log(user, 'timesheet.updated', 'timesheet', input.id, `week of ${existing.weekStart}`);
      return this.findOne(input.id);
    }

    const employeeId = user.role === Role.ADMIN && input.employeeId ? input.employeeId : user.employeeId;
    if (!employeeId) throw new BadRequestException('Select an employee');
    const duplicate = await this.prisma.timesheet.findUnique({ where: { employeeId_weekStart: { employeeId, weekStart: weekStart! } } });
    if (duplicate) throw new ConflictException('A timesheet for this week already exists');

    const t = await this.prisma.timesheet.create({ data: { employeeId, weekStart: weekStart!, entries: { create: entries } } });
    await this.audit.log(user, 'timesheet.created', 'timesheet', t.id, `week of ${input.weekStart}`);
    return this.findOne(t.id);
  }

  async submit(id: number, user: AuthUser): Promise<Timesheet> {
    const t = await this.findOne(id);
    if (user.role !== Role.ADMIN && user.employeeId !== t.employeeId) throw new ForbiddenException('You can only submit your own timesheets');
    if (t.status !== TimesheetStatus.DRAFT) throw new ConflictException('Only draft timesheets can be submitted');
    if (t.totalHours <= 0) throw new BadRequestException('Enter your hours before submitting');
    await this.prisma.timesheet.update({ where: { id }, data: { status: TimesheetStatus.SUBMITTED, submittedAt: new Date() } });
    await this.audit.log(user, 'timesheet.submitted', 'timesheet', id, `week of ${t.weekStart}`);
    return this.findOne(id);
  }

  private assertCanDecide(t: Timesheet, user: AuthUser): void {
    if (t.status !== TimesheetStatus.SUBMITTED) {
      throw new ConflictException('Only submitted timesheets can be approved or rejected');
    }
    if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
      throw new ForbiddenException('Only managers and administrators can approve timesheets');
    }
    if (user.employeeId === t.employeeId) {
      throw new ForbiddenException('You cannot approve your own timesheet');
    }
  }

  async approve(id: number, user: AuthUser): Promise<Timesheet> {
    const t = await this.findOne(id);
    this.assertCanDecide(t, user);
    await this.prisma.timesheet.update({
      where: { id },
      data: { status: TimesheetStatus.APPROVED, decidedAt: new Date(), decidedById: user.id, rejectReason: null },
    });
    await this.audit.log(user, 'timesheet.approved', 'timesheet', id, `week of ${t.weekStart}`);
    return this.findOne(id);
  }

  async reject(id: number, reason: string, user: AuthUser): Promise<Timesheet> {
    const t = await this.findOne(id);
    this.assertCanDecide(t, user);
    const trimmed = reason?.trim();
    if (!trimmed) throw new BadRequestException('A reason is required when rejecting a timesheet');
    await this.prisma.timesheet.update({
      where: { id },
      data: { status: TimesheetStatus.REJECTED, decidedAt: new Date(), decidedById: user.id, rejectReason: trimmed },
    });
    await this.audit.log(user, 'timesheet.rejected', 'timesheet', id, `week of ${t.weekStart}: ${trimmed}`);
    return this.findOne(id);
  }
}
