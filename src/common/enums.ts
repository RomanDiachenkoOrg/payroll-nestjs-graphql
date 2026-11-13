import { registerEnumType } from '@nestjs/graphql';

export enum Role {
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  EMPLOYEE = 'EMPLOYEE',
}

export enum PayType {
  SALARIED = 'SALARIED',
  HOURLY = 'HOURLY',
}

export enum TimesheetStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum PayRunStatus {
  DRAFT = 'DRAFT',
  CALCULATED = 'CALCULATED',
  APPROVED = 'APPROVED',
  PAID = 'PAID',
}

export enum EmployeeSortField {
  NAME = 'NAME',
  EMAIL = 'EMAIL',
  DEPARTMENT = 'DEPARTMENT',
  HIRE_DATE = 'HIRE_DATE',
}

export enum SortDirection {
  ASC = 'asc',
  DESC = 'desc',
}

registerEnumType(Role, { name: 'Role' });
registerEnumType(PayType, { name: 'PayType' });
registerEnumType(TimesheetStatus, { name: 'TimesheetStatus' });
registerEnumType(PayRunStatus, { name: 'PayRunStatus', description: 'DRAFT -> CALCULATED -> APPROVED -> PAID (locked)' });
registerEnumType(EmployeeSortField, { name: 'EmployeeSortField' });
registerEnumType(SortDirection, { name: 'SortDirection' });
