import { ConflictException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { PayRunStatus, Role } from '../common/enums';
import { PrismaService } from '../prisma/prisma.service';
import { PayRunsService } from './pay-runs.service';

const admin: AuthUser = { id: 1, email: 'admin@acme.test', role: Role.ADMIN, employeeId: null, departmentId: null };

function run(status: PayRunStatus, payslips = [{ grossCents: 500000, netCents: 380000 }]) {
  return {
    id: 7,
    periodStart: new Date('2026-12-01T00:00:00Z'),
    periodEnd: new Date('2026-12-31T00:00:00Z'),
    payDate: new Date('2026-12-31T00:00:00Z'),
    status,
    createdAt: new Date(),
    calculatedAt: null,
    approvedAt: null,
    paidAt: null,
    payslips,
  };
}

describe('PayRunsService', () => {
  let prisma: { payRun: { findUnique: jest.Mock; update: jest.Mock; create: jest.Mock } };
  let service: PayRunsService;

  beforeEach(() => {
    prisma = { payRun: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() } };
    service = new PayRunsService(prisma as unknown as PrismaService, { log: jest.fn() } as unknown as AuditService);
  });

  it('maps totals and label', async () => {
    prisma.payRun.findUnique.mockResolvedValue(run(PayRunStatus.CALCULATED));
    const r = await service.findOne(7);
    expect(r).toMatchObject({ label: 'December 2026', employeeCount: 1, grossCents: 500000, netCents: 380000, locked: false });
  });

  it.each([
    ['approve', PayRunStatus.DRAFT],
    ['approve', PayRunStatus.APPROVED],
    ['markPaid', PayRunStatus.CALCULATED],
    ['markPaid', PayRunStatus.PAID],
    ['calculate', PayRunStatus.APPROVED],
    ['calculate', PayRunStatus.PAID],
  ] as const)('refuses to %s a %s run', async (action, status) => {
    prisma.payRun.findUnique.mockResolvedValue(run(status));
    await expect(service[action](7, admin)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.payRun.update).not.toHaveBeenCalled();
  });

  it('approves a calculated run', async () => {
    prisma.payRun.findUnique.mockResolvedValue(run(PayRunStatus.CALCULATED));
    await service.approve(7, admin);
    expect(prisma.payRun.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: PayRunStatus.APPROVED }) }));
  });

  it('refuses to approve a run without payslips', async () => {
    prisma.payRun.findUnique.mockResolvedValue(run(PayRunStatus.CALCULATED, []));
    await expect(service.approve(7, admin)).rejects.toThrow('without payslips');
  });

  it('rejects a duplicate period', async () => {
    prisma.payRun.findUnique.mockResolvedValue(run(PayRunStatus.DRAFT));
    await expect(service.create({ month: '2026-12' }, admin)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.payRun.create).not.toHaveBeenCalled();
  });
});
