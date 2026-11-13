import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { Role, TimesheetStatus } from '../common/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TimesheetsService, validateHours } from './timesheets.service';

const employee: AuthUser = { id: 3, email: 'employee@acme.test', role: Role.EMPLOYEE, employeeId: 2, departmentId: 1 };
const manager: AuthUser = { id: 2, email: 'manager@acme.test', role: Role.MANAGER, employeeId: 1, departmentId: 1 };

function row(status: TimesheetStatus, employeeId = 2, hours = [8, 8, 8, 8, 8, 0, 0]) {
  return {
    id: 10,
    employeeId,
    weekStart: new Date('2026-11-09T00:00:00Z'),
    status,
    rejectReason: null,
    submittedAt: null,
    decidedAt: null,
    decidedById: null,
    createdAt: new Date(),
    entries: hours.map((h, day) => ({ id: day + 1, timesheetId: 10, day, hours: h })),
    employee: { departmentId: 1 },
  };
}

describe('validateHours', () => {
  it.each([
    [[8, 8, 8, 8, 8, 0, 0], 0],
    [[24, 0, 0, 0, 0, 0, 0], 0],
    [[25, 0, 0, 0, 0, 0, 0], 1],
    [[-1, 0, 0, 0, 0, 0, 30], 2],
    [[8, 8, 8], 1],
  ])('%j -> %i errors', (hours, count) => {
    expect(validateHours(hours)).toHaveLength(count);
  });
});

describe('TimesheetsService', () => {
  let prisma: any;
  let service: TimesheetsService;

  beforeEach(() => {
    prisma = {
      timesheet: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), create: jest.fn(), count: jest.fn() },
    };
    service = new TimesheetsService(prisma as PrismaService, { log: jest.fn() } as unknown as AuditService);
  });

  it('computes totals and overtime', async () => {
    prisma.timesheet.findUnique.mockResolvedValue(row(TimesheetStatus.DRAFT, 2, [10, 10, 10, 10, 6, 0, 0]));
    const t = await service.findOne(10);
    expect(t.totalHours).toBe(46);
    expect(t.overtimeHours).toBe(6);
    expect(t.weekStart).toBe('2026-11-09');
  });

  it('rejects a week that does not start on Monday', async () => {
    await expect(service.save({ weekStart: '2026-11-11', hours: [8, 8, 8, 8, 8, 0, 0] }, employee)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not let an employee submit an empty week', async () => {
    prisma.timesheet.findUnique.mockResolvedValue(row(TimesheetStatus.DRAFT, 2, [0, 0, 0, 0, 0, 0, 0]));
    await expect(service.submit(10, employee)).rejects.toThrow('Enter your hours');
  });

  it('only approves submitted timesheets', async () => {
    prisma.timesheet.findUnique.mockResolvedValue(row(TimesheetStatus.DRAFT));
    await expect(service.approve(10, manager)).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not let a manager approve their own timesheet', async () => {
    prisma.timesheet.findUnique.mockResolvedValue(row(TimesheetStatus.SUBMITTED, 1));
    await expect(service.approve(10, manager)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires a reason to reject', async () => {
    prisma.timesheet.findUnique.mockResolvedValue(row(TimesheetStatus.SUBMITTED));
    await expect(service.reject(10, '  ', manager)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('approves a submitted timesheet of the department', async () => {
    prisma.timesheet.findUnique.mockResolvedValue(row(TimesheetStatus.SUBMITTED));
    await service.approve(10, manager);
    expect(prisma.timesheet.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: TimesheetStatus.APPROVED, decidedById: manager.id }) }),
    );
  });

  it('scopes the list for managers to their department', async () => {
    prisma.timesheet.findMany.mockResolvedValue([]);
    await service.list(manager, { departmentId: 3 });
    expect(prisma.timesheet.findMany.mock.calls[0][0].where).toEqual({ employee: { departmentId: 1 } });
  });
});
