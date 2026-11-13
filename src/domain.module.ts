import { Module } from '@nestjs/common';
import { DepartmentsResolver } from './departments/departments.resolver';
import { DepartmentsService } from './departments/departments.service';
import { EmployeesResolver } from './employees/employees.resolver';
import { EmployeesService } from './employees/employees.service';
import { HealthController } from './health/health.controller';
import { PayrollModule } from './payroll/payroll.module';
import { ExportsController } from './reports/exports.controller';
import { ReportsResolver } from './reports/reports.resolver';
import { ReportsService } from './reports/reports.service';
import { SettingsResolver } from './settings/settings.resolver';
import { TimesheetsResolver } from './timesheets/timesheets.resolver';
import { TimesheetsService } from './timesheets/timesheets.service';

/** Business modules shared by the GraphQL API, REST exports and the admin UI. */
@Module({
  imports: [PayrollModule],
  controllers: [HealthController, ExportsController],
  providers: [
    DepartmentsService,
    DepartmentsResolver,
    EmployeesService,
    EmployeesResolver,
    TimesheetsService,
    TimesheetsResolver,
    ReportsService,
    ReportsResolver,
    SettingsResolver,
  ],
  exports: [PayrollModule, DepartmentsService, EmployeesService, TimesheetsService, ReportsService],
})
export class DomainModule {}
