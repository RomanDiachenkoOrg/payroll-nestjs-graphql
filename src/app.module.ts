import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { SeedOnStartup } from './database/seed-on-startup';
import { DepartmentsService } from './departments/departments.service';
import { DomainModule } from './domain.module';
import { EmployeesService } from './employees/employees.service';
import { createLoaders } from './loaders/loaders';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuditModule,
    AuthModule,
    DomainModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [DomainModule],
      inject: [DepartmentsService, EmployeesService],
      useFactory: (departments: DepartmentsService, employees: EmployeesService) => ({
        autoSchemaFile: true,
        sortSchema: true,
        playground: false,
        introspection: true,
        context: ({ req, res }: { req: unknown; res: unknown }) => ({
          req,
          res,
          loaders: createLoaders(departments, employees),
        }),
      }),
    }),
    AdminModule,
  ],
  providers: [SeedOnStartup],
})
export class AppModule {}
