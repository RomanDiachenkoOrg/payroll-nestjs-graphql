import { PrismaClient } from '@prisma/client';
import { PayRunStatus, PayType, TimesheetStatus } from '../common/enums';
import { calculatePay, DEFAULT_RATES, Rates } from './calculator';

/** Loads the configured rates, falling back to the defaults. */
export async function loadRates(prisma: PrismaClient): Promise<Rates> {
  const [brackets, types] = await Promise.all([
    prisma.taxBracket.findMany({ orderBy: { lowerCents: 'asc' } }),
    prisma.deductionType.findMany(),
  ]);
  const rates: Rates = { ...DEFAULT_RATES };
  if (brackets.length > 0) {
    rates.brackets = brackets.map((b) => ({ lowerCents: b.lowerCents, upperCents: b.upperCents, rateBp: b.rateBp }));
  }
  for (const t of types) {
    if (t.code === 'SOCIAL') rates.socialBp = t.rateBp;
    if (t.code === 'PENSION') rates.pensionBp = t.rateBp;
  }
  return rates;
}

/**
 * Recomputes every payslip of a pay run. Shared by the API and the seeder.
 * Callers are responsible for checking that the run is not locked.
 */
export async function computePayRun(prisma: PrismaClient, payRunId: number, now = new Date()): Promise<number> {
  const run = await prisma.payRun.findUniqueOrThrow({ where: { id: payRunId } });
  const rates = await loadRates(prisma);

  const employees = await prisma.employee.findMany({
    where: { active: true, hireDate: { lte: run.periodEnd } },
    include: {
      timesheets: {
        where: { status: TimesheetStatus.APPROVED, weekStart: { gte: run.periodStart, lte: run.periodEnd } },
        include: { entries: true },
      },
    },
    orderBy: { id: 'asc' },
  });

  const lines = [];
  for (const e of employees) {
    const weeklyHours = e.timesheets.map((t) => t.entries.reduce((sum, en) => sum + en.hours, 0));
    if (e.payType === PayType.HOURLY && weeklyHours.length === 0) continue;
    const r = calculatePay(
      {
        payType: e.payType as PayType,
        annualSalaryCents: e.annualSalaryCents,
        hourlyRateCents: e.hourlyRateCents,
        weeklyHours,
        pensionOptIn: e.pensionOptIn,
        otherDeductionCents: e.otherDeductionCents,
      },
      rates,
    );
    lines.push({ payRunId, employeeId: e.id, payType: e.payType, ...r });
  }

  await prisma.$transaction([
    prisma.payslip.deleteMany({ where: { payRunId } }),
    prisma.payslip.createMany({ data: lines }),
    prisma.payRun.update({
      where: { id: payRunId },
      data: { status: PayRunStatus.CALCULATED, calculatedAt: now, approvedAt: null },
    }),
  ]);
  return lines.length;
}
