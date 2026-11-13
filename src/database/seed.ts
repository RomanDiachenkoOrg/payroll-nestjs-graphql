import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { addDays, monthPeriod, parseDateOnly } from '../common/dates';
import { PayRunStatus, PayType, Role, TimesheetStatus } from '../common/enums';
import { computePayRun } from '../payroll/pay-run-calculation';

export const DEMO_PASSWORD = 'Passw0rd!';

const d = (s: string) => parseDateOnly(s)!;
const at = (s: string) => new Date(s.replace(' ', 'T') + 'Z');

const DEPARTMENTS = [
  { id: 1, name: 'Engineering', costCenter: 'CC-100' },
  { id: 2, name: 'Finance', costCenter: 'CC-200' },
  { id: 3, name: 'Sales', costCenter: 'CC-300' },
  { id: 4, name: 'Operations', costCenter: 'CC-400' },
  { id: 5, name: 'HR', costCenter: 'CC-500' },
];

// id, first, last, dept, title, payType, amount (annual USD or hourly USD), pension, other USD/month, hire date, active
type Row = [number, string, string, number, string, PayType, number, boolean, number, string, boolean];
const S = PayType.SALARIED;
const H = PayType.HOURLY;
const EMPLOYEES: Row[] = [
  [1, 'Maria', 'Lopez', 1, 'Engineering Manager', S, 132000, true, 150, '2018-02-05', true],
  [2, 'Ethan', 'Brown', 1, 'Support Engineer', H, 32.5, false, 0, '2023-06-19', true],
  [3, 'Alice', 'Johnson', 1, 'Senior Software Engineer', S, 118000, true, 150, '2019-03-11', true],
  [4, 'Raj', 'Patel', 1, 'Software Engineer', S, 96000, true, 120, '2021-09-01', true],
  [5, 'Wei', 'Chen', 1, 'DevOps Engineer', S, 104000, false, 120, '2020-11-16', true],
  [6, 'Sofia', 'Rossi', 1, 'Junior Developer', S, 54000, true, 80, '2024-01-08', true],
  [7, 'Tom', 'Becker', 1, 'Contract Developer', H, 55, false, 0, '2025-02-03', true],
  [8, 'Lena', 'Novak', 1, 'Software Engineer', S, 92000, false, 120, '2020-05-04', false],
  [9, 'David', 'Kim', 2, 'Financial Controller', S, 110000, true, 150, '2017-08-21', true],
  [10, 'Priya', 'Shah', 2, 'Accountant', S, 72000, true, 120, '2021-04-12', true],
  [11, 'Oliver', 'Grant', 2, 'Payroll Specialist', S, 61000, false, 100, '2022-10-03', true],
  [12, 'Hannah', 'Meyer', 2, 'Accounts Clerk', H, 24, false, 0, '2024-07-15', true],
  [13, 'James', 'Carter', 3, 'Sales Director', S, 125000, true, 150, '2016-05-30', true],
  [14, 'Emily', 'Davis', 3, 'Account Executive', S, 68000, true, 100, '2022-03-21', true],
  [15, 'Lucas', 'Silva', 3, 'Account Executive', S, 66000, false, 100, '2023-01-09', true],
  [16, 'Mia', 'Thompson', 3, 'Sales Representative', H, 22, false, 0, '2024-09-02', true],
  [17, 'Noah', 'Wilson', 3, 'Sales Representative', H, 21, false, 0, '2023-05-15', false],
  [18, 'Ava', 'Martinez', 4, 'Operations Manager', S, 98000, true, 150, '2018-10-01', true],
  [19, 'Liam', "O'Connor", 4, 'Warehouse Lead', H, 28.5, true, 60, '2020-02-17', true],
  [20, 'Zoe', 'Clark', 4, 'Logistics Coordinator', S, 58000, false, 80, '2022-06-06', true],
  [21, 'Mateo', 'Garcia', 4, 'Warehouse Associate', H, 19.5, false, 0, '2025-04-14', true],
  [22, 'Isabel', 'Fischer', 4, 'Warehouse Associate', H, 19.5, false, 0, '2021-08-23', false],
  [23, 'Grace', 'Lee', 5, 'HR Manager', S, 95000, true, 150, '2019-01-14', true],
  [24, 'Samuel', 'Adams', 5, 'HR Generalist', S, 64000, true, 100, '2021-11-29', true],
  [25, 'Chloe', 'Martin', 5, 'Recruiter', H, 26, false, 40, '2025-03-10', true],
];

// Raises: employee id -> [effective date, amount USD, reason][], oldest first; the last equals the current pay.
const RAISES: Record<number, [string, number, string][]> = {
  1: [['2018-02-05', 110000, 'Starting salary'], ['2021-04-01', 122000, 'Promotion to Engineering Manager'], ['2024-04-01', 132000, 'Annual review']],
  3: [['2019-03-11', 98000, 'Starting salary'], ['2022-04-01', 108000, 'Promotion to Senior Software Engineer'], ['2025-04-01', 118000, 'Annual review']],
  4: [['2021-09-01', 88000, 'Starting salary'], ['2025-04-01', 96000, 'Annual review']],
  9: [['2017-08-21', 95000, 'Starting salary'], ['2023-04-01', 110000, 'Market adjustment']],
  19: [['2020-02-17', 24, 'Starting salary'], ['2023-01-02', 28.5, 'Promotion to Warehouse Lead']],
};

/** Usual weekday hours of the hourly employees who submit timesheets. */
const DAILY_HOURS: Record<number, number> = { 2: 8, 7: 8, 12: 6, 16: 7, 19: 8, 21: 8, 25: 5 };

const cents = (usd: number) => Math.round(usd * 100);

function weekHours(employeeId: number, week: number): number[] {
  const base = DAILY_HOURS[employeeId];
  const h = [base, base, base, base, base, 0, 0];
  const variant = (employeeId + week) % 4;
  if (variant === 0) h[5] = 6; // Saturday shift
  if (variant === 1) h[3] += 2;
  return h;
}

/**
 * Loads the demo company into an empty database. Returns false when users
 * already exist (the database has been initialised before).
 */
export async function seedDatabase(prisma: PrismaClient): Promise<boolean> {
  if ((await prisma.user.count()) > 0) return false;

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const created = at('2016-01-04 09:00:00');

  await prisma.department.createMany({ data: DEPARTMENTS.map((x) => ({ ...x, createdAt: created })) });
  await prisma.taxBracket.createMany({
    data: [
      { lowerCents: 0, upperCents: 100_000, rateBp: 0 },
      { lowerCents: 100_000, upperCents: 400_000, rateBp: 1500 },
      { lowerCents: 400_000, upperCents: null, rateBp: 2500 },
    ],
  });
  await prisma.deductionType.createMany({
    data: [
      { code: 'SOCIAL', name: 'Social contribution', kind: 'PERCENT', rateBp: 500, description: 'Mandatory social security contribution on gross pay' },
      { code: 'PENSION', name: 'Pension', kind: 'PERCENT', rateBp: 300, description: 'Company pension plan, only for employees who opted in' },
      { code: 'HEALTH', name: 'Health insurance', kind: 'FIXED', rateBp: 0, description: 'Fixed monthly premium, amount set per employee' },
    ],
  });

  for (const [id, firstName, lastName, departmentId, title, payType, amount, pensionOptIn, other, hire, active] of EMPLOYEES) {
    const history = RAISES[id] ?? [[hire, amount, 'Starting salary']];
    await prisma.employee.create({
      data: {
        id,
        firstName,
        lastName,
        email: `${firstName}.${lastName}`.toLowerCase().replace(/'/g, '') + '@acme.test',
        departmentId,
        title,
        payType,
        annualSalaryCents: payType === S ? cents(amount) : 0,
        hourlyRateCents: payType === H ? cents(amount) : 0,
        pensionOptIn,
        otherDeductionCents: cents(other),
        hireDate: d(hire),
        active,
        createdAt: d(hire),
        salaryHistory: {
          create: history.map(([date, usd, reason]) => ({ effectiveDate: d(date), payType, amountCents: cents(usd), reason })),
        },
      },
    });
  }

  const admin = await prisma.user.create({ data: { email: 'admin@acme.test', passwordHash: hash, role: Role.ADMIN, createdAt: created } });
  const manager = await prisma.user.create({
    data: { email: 'manager@acme.test', passwordHash: hash, role: Role.MANAGER, employeeId: 1, departmentId: 1, createdAt: d('2018-02-05') },
  });
  await prisma.user.create({
    data: { email: 'employee@acme.test', passwordHash: hash, role: Role.EMPLOYEE, employeeId: 2, departmentId: 1, createdAt: d('2023-06-19') },
  });

  // Timesheets: approved history from September, the week of Nov 2 in mixed states.
  const first = d('2026-09-07');
  const nov2 = d('2026-11-02');
  const nov2Status: Record<number, TimesheetStatus> = {
    2: TimesheetStatus.SUBMITTED,
    7: TimesheetStatus.SUBMITTED,
    12: TimesheetStatus.SUBMITTED,
    16: TimesheetStatus.REJECTED,
    19: TimesheetStatus.APPROVED,
    21: TimesheetStatus.SUBMITTED,
    25: TimesheetStatus.APPROVED,
  };
  for (const employeeId of Object.keys(DAILY_HOURS).map(Number)) {
    const approver = employeeId === 2 || employeeId === 7 ? manager : admin;
    for (let w = 0, ws = first; ws <= nov2; w++, ws = addDays(ws, 7)) {
      const hours = weekHours(employeeId, w);
      const isNov2 = ws.getTime() === nov2.getTime();
      if (employeeId === 16 && isNov2) hours[4] = 0;
      const status = isNov2 ? nov2Status[employeeId] : TimesheetStatus.APPROVED;
      const when = new Date(addDays(ws, 7).getTime() + 10 * 3600_000);
      const decided = status === TimesheetStatus.APPROVED || status === TimesheetStatus.REJECTED;
      await prisma.timesheet.create({
        data: {
          employeeId,
          weekStart: ws,
          status,
          submittedAt: when,
          decidedAt: decided ? when : null,
          decidedById: decided ? approver.id : null,
          rejectReason: status === TimesheetStatus.REJECTED ? 'Friday hours are missing, please correct and resubmit.' : null,
          entries: { create: hours.map((h, day) => ({ day, hours: h })) },
        },
      });
    }
  }
  await prisma.timesheet.create({
    data: {
      employeeId: 2,
      weekStart: d('2026-11-09'),
      entries: { create: [8, 7.5, 0, 0, 0, 0, 0].map((h, day) => ({ day, hours: h })) },
    },
  });

  // Pay runs: September and October paid, November draft.
  const runs: [string, string, boolean][] = [
    ['2026-09', '2026-09-30', true],
    ['2026-10', '2026-10-30', true],
    ['2026-11', '2026-11-30', false],
  ];
  for (const [month, payDate, paid] of runs) {
    const p = monthPeriod(month)!;
    const createdAt = paid ? new Date(addDays(p.end, -10).getTime() + 9 * 3600_000) : at('2026-11-02 09:00:00');
    const run = await prisma.payRun.create({ data: { periodStart: p.start, periodEnd: p.end, payDate: d(payDate), createdAt } });
    const label = p.start.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    await prisma.auditLog.create({ data: { userId: admin.id, actor: admin.email, action: 'payrun.created', entity: 'pay_run', entityId: run.id, details: label, createdAt } });
    if (!paid) continue;
    const calc = new Date(createdAt.getTime() + 2 * 3600_000);
    const approved = addDays(createdAt, 3);
    const paidAt = addDays(createdAt, 9);
    await computePayRun(prisma, run.id, calc);
    await prisma.payRun.update({ where: { id: run.id }, data: { status: PayRunStatus.PAID, approvedAt: approved, paidAt } });
    for (const [action, when] of [['payrun.calculated', calc], ['payrun.approved', approved], ['payrun.paid', paidAt]] as const) {
      await prisma.auditLog.create({ data: { userId: admin.id, actor: admin.email, action, entity: 'pay_run', entityId: run.id, details: label, createdAt: when } });
    }
  }

  const audit: [typeof admin, string, string, number | null, string, string][] = [
    [admin, 'employee.deactivated', 'employee', 22, 'Isabel Fischer', '2025-12-19 16:20:00'],
    [admin, 'employee.deactivated', 'employee', 17, 'Noah Wilson', '2026-03-31 17:05:00'],
    [admin, 'employee.deactivated', 'employee', 8, 'Lena Novak', '2026-06-30 15:45:00'],
    [admin, 'employee.created', 'employee', 21, 'Mateo Garcia', '2025-04-10 11:00:00'],
    [admin, 'salary.raised', 'employee', 3, 'Alice Johnson: 118000 (Annual review)', '2025-03-28 14:00:00'],
    [admin, 'settings.updated', 'settings', null, 'Tax brackets reviewed for 2026', '2026-01-05 10:30:00'],
    [manager, 'auth.login', 'user', manager.id, '', '2026-11-03 08:55:00'],
    [admin, 'timesheet.rejected', 'timesheet', null, 'Mia Thompson week of 2026-11-02', '2026-11-09 10:00:00'],
    [admin, 'auth.login', 'user', admin.id, '', '2026-11-10 08:30:00'],
  ];
  await prisma.auditLog.createMany({
    data: audit.map(([u, action, entity, entityId, details, when]) => ({ userId: u.id, actor: u.email, action, entity, entityId, details, createdAt: at(when) })),
  });
  return true;
}
