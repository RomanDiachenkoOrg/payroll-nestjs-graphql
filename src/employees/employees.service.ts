import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Employee as EmployeeRow, Prisma, SalaryHistory } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { parseDateOnly, toDateOnly, todayUtc } from '../common/dates';
import { EmployeeSortField, PayType, SortDirection } from '../common/enums';
import { parseDecimal } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { Employee, EmployeeFilterInput, EmployeeInput, EmployeePage, RaiseInput, SalaryChange } from './employee.model';

export function toEmployee(e: EmployeeRow): Employee {
  return {
    id: e.id,
    firstName: e.firstName,
    lastName: e.lastName,
    fullName: `${e.firstName} ${e.lastName}`,
    email: e.email,
    departmentId: e.departmentId,
    title: e.title,
    payType: e.payType as PayType,
    annualSalaryCents: e.annualSalaryCents,
    hourlyRateCents: e.hourlyRateCents,
    pensionOptIn: e.pensionOptIn,
    otherDeductionCents: e.otherDeductionCents,
    hireDate: toDateOnly(e.hireDate),
    active: e.active,
  };
}

function toSalaryChange(s: SalaryHistory): SalaryChange {
  return { id: s.id, effectiveDate: toDateOnly(s.effectiveDate), payType: s.payType as PayType, amountCents: s.amountCents, reason: s.reason };
}

const SORTS: Record<EmployeeSortField, (dir: SortDirection) => Prisma.EmployeeOrderByWithRelationInput[]> = {
  [EmployeeSortField.NAME]: (dir) => [{ lastName: dir }, { firstName: dir }],
  [EmployeeSortField.EMAIL]: (dir) => [{ email: dir }],
  [EmployeeSortField.DEPARTMENT]: (dir) => [{ department: { name: dir } }, { lastName: 'asc' }],
  [EmployeeSortField.HIRE_DATE]: (dir) => [{ hireDate: dir }],
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(filter: EmployeeFilterInput = {}): Promise<EmployeePage> {
    const search = filter.search?.trim();
    const where: Prisma.EmployeeWhereInput = {
      ...(search
        ? {
            OR: [
              { firstName: { contains: search } },
              { lastName: { contains: search } },
              { email: { contains: search } },
              { title: { contains: search } },
            ],
          }
        : {}),
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
      ...(filter.active && { active: filter.active }),
    };
    const pageSize = filter.pageSize ?? 10;
    const total = await this.prisma.employee.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(1, filter.page ?? 1), totalPages);
    const orderBy = SORTS[filter.sortBy ?? EmployeeSortField.NAME](filter.sortDir ?? SortDirection.ASC);

    const rows = await this.prisma.employee.findMany({
      where,
      orderBy: [...orderBy, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items: rows.map(toEmployee), total, page, pageSize, totalPages };
  }

  async findOne(id: number): Promise<Employee> {
    const e = await this.prisma.employee.findUnique({ where: { id } });
    if (!e) throw new NotFoundException(`Employee ${id} not found`);
    return toEmployee(e);
  }

  async findByIds(ids: readonly number[]): Promise<Employee[]> {
    const rows = await this.prisma.employee.findMany({ where: { id: { in: [...ids] } } });
    return rows.map(toEmployee);
  }

  async salaryHistory(employeeId: number): Promise<SalaryChange[]> {
    const rows = await this.prisma.salaryHistory.findMany({
      where: { employeeId },
      orderBy: [{ effectiveDate: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toSalaryChange);
  }

  /** Validates rules that need the database or the clock. */
  private async validate(input: EmployeeInput, excludeId = 0) {
    const errors: string[] = [];
    const hireDate = parseDateOnly(input.hireDate);
    if (!hireDate) errors.push('Hire date must be a valid date');
    else if (hireDate > todayUtc()) errors.push('Hire date cannot be in the future');

    const amountCents = parseDecimal(input.amount);
    if (amountCents === null || amountCents <= 0) errors.push('Salary must be greater than 0');
    const otherCents = parseDecimal(input.otherDeduction ?? 0);
    if (otherCents === null || otherCents < 0) errors.push('Other deductions must be 0 or more');

    const dept = await this.prisma.department.findUnique({ where: { id: input.departmentId } });
    if (!dept) errors.push('Department does not exist');

    const email = input.email.trim().toLowerCase();
    const clash = await this.prisma.employee.findFirst({ where: { email, NOT: { id: excludeId } } });
    if (clash) throw new ConflictException('Another employee already uses this email');
    if (errors.length) throw new BadRequestException(errors);

    return {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email,
      departmentId: input.departmentId,
      title: input.title?.trim() ?? '',
      payType: input.payType,
      annualSalaryCents: input.payType === PayType.SALARIED ? amountCents! : 0,
      hourlyRateCents: input.payType === PayType.HOURLY ? amountCents! : 0,
      pensionOptIn: input.pensionOptIn ?? false,
      otherDeductionCents: otherCents!,
      hireDate: hireDate!,
      amountCents: amountCents!,
    };
  }

  async create(input: EmployeeInput, user: AuthUser): Promise<Employee> {
    const { amountCents, ...data } = await this.validate(input);
    const e = await this.prisma.employee.create({
      data: {
        ...data,
        salaryHistory: {
          create: { effectiveDate: data.hireDate, payType: data.payType, amountCents, reason: 'Starting salary' },
        },
      },
    });
    await this.audit.log(user, 'employee.created', 'employee', e.id, `${e.firstName} ${e.lastName}`);
    return toEmployee(e);
  }

  async update(id: number, input: EmployeeInput, user: AuthUser): Promise<Employee> {
    const current = await this.findOne(id);
    const { amountCents, ...data } = await this.validate(input, id);
    const currentAmount = current.payType === PayType.HOURLY ? current.hourlyRateCents : current.annualSalaryCents;
    const payChanged = current.payType !== data.payType || currentAmount !== amountCents;
    const e = await this.prisma.employee.update({
      where: { id },
      data: {
        ...data,
        ...(payChanged && {
          salaryHistory: { create: { effectiveDate: todayUtc(), payType: data.payType, amountCents, reason: 'Adjustment' } },
        }),
      },
    });
    await this.audit.log(user, 'employee.updated', 'employee', id, `${e.firstName} ${e.lastName}`);
    return toEmployee(e);
  }

  async setActive(id: number, active: boolean, user: AuthUser): Promise<Employee> {
    await this.findOne(id);
    const e = await this.prisma.employee.update({ where: { id }, data: { active } });
    await this.audit.log(user, active ? 'employee.activated' : 'employee.deactivated', 'employee', id, `${e.firstName} ${e.lastName}`);
    return toEmployee(e);
  }

  async addRaise(id: number, input: RaiseInput, user: AuthUser): Promise<Employee> {
    const emp = await this.findOne(id);
    const effective = parseDateOnly(input.effectiveDate);
    if (!effective) throw new BadRequestException('Effective date must be a valid date');
    if (effective < parseDateOnly(emp.hireDate)!) throw new BadRequestException('Effective date cannot be before the hire date');
    const amountCents = parseDecimal(input.amount);
    if (amountCents === null || amountCents <= 0) throw new BadRequestException('Amount must be greater than 0');

    const field = emp.payType === PayType.HOURLY ? 'hourlyRateCents' : 'annualSalaryCents';
    const e = await this.prisma.employee.update({
      where: { id },
      data: {
        [field]: amountCents,
        salaryHistory: { create: { effectiveDate: effective, payType: emp.payType, amountCents, reason: input.reason.trim() } },
      },
    });
    await this.audit.log(user, 'salary.raised', 'employee', id, `${emp.fullName}: ${input.amount} (${input.reason.trim()})`);
    return toEmployee(e);
  }
}
