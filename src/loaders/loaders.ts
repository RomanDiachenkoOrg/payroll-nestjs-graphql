import DataLoader from 'dataloader';
import { Department } from '../departments/department.model';
import { DepartmentsService } from '../departments/departments.service';
import { Employee } from '../employees/employee.model';
import { EmployeesService } from '../employees/employees.service';

export interface Loaders {
  department: DataLoader<number, Department>;
  employee: DataLoader<number, Employee>;
}

function byId<T extends { id: number }>(ids: readonly number[], rows: T[], kind: string): (T | Error)[] {
  const map = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => map.get(id) ?? new Error(`${kind} ${id} not found`));
}

/** Creates request-scoped loaders so nested fields are fetched in batches. */
export function createLoaders(departments: DepartmentsService, employees: EmployeesService): Loaders {
  return {
    department: new DataLoader(async (ids) => byId(ids, await departments.findByIds(ids), 'Department')),
    employee: new DataLoader(async (ids) => byId(ids, await employees.findByIds(ids), 'Employee')),
  };
}
