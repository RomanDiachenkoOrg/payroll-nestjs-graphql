import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { Department, DepartmentInput } from './department.model';

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(): Promise<Department[]> {
    const rows = await this.prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: { employees: { select: { active: true } } },
    });
    return rows.map(({ employees, ...d }) => ({
      ...d,
      activeEmployees: employees.filter((e) => e.active).length,
      totalEmployees: employees.length,
    }));
  }

  async findOne(id: number): Promise<Department> {
    const d = await this.prisma.department.findUnique({ where: { id }, include: { employees: { select: { active: true } } } });
    if (!d) throw new NotFoundException(`Department ${id} not found`);
    const { employees, ...rest } = d;
    return { ...rest, activeEmployees: employees.filter((e) => e.active).length, totalEmployees: employees.length };
  }

  /** Batch lookup used by the DataLoader. */
  async findByIds(ids: readonly number[]): Promise<Department[]> {
    const all = await this.findAll();
    return all.filter((d) => ids.includes(d.id));
  }

  private async assertNameFree(name: string, excludeId = 0): Promise<void> {
    const all = await this.prisma.department.findMany({ select: { id: true, name: true } });
    if (all.some((d) => d.id !== excludeId && d.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('A department with this name already exists');
    }
  }

  async create(input: DepartmentInput, user: AuthUser): Promise<Department> {
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Name is required');
    await this.assertNameFree(name);
    const d = await this.prisma.department.create({ data: { name, costCenter: input.costCenter?.trim() ?? '' } });
    await this.audit.log(user, 'department.created', 'department', d.id, name);
    return this.findOne(d.id);
  }

  async update(id: number, input: DepartmentInput, user: AuthUser): Promise<Department> {
    await this.findOne(id);
    const name = input.name.trim();
    await this.assertNameFree(name, id);
    await this.prisma.department.update({ where: { id }, data: { name, costCenter: input.costCenter?.trim() ?? '' } });
    await this.audit.log(user, 'department.updated', 'department', id, name);
    return this.findOne(id);
  }

  async remove(id: number, user: AuthUser): Promise<boolean> {
    const d = await this.findOne(id);
    if (d.activeEmployees > 0) {
      throw new ConflictException(`Cannot delete ${d.name}: it still has ${d.activeEmployees} active employees`);
    }
    if (d.totalEmployees > 0) {
      throw new ConflictException(`Cannot delete ${d.name}: inactive employee records still reference it`);
    }
    await this.prisma.department.delete({ where: { id } });
    await this.audit.log(user, 'department.deleted', 'department', id, d.name);
    return true;
  }
}
