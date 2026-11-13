import { Field, Float, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EmployeeSortField, PayType, SortDirection } from '../common/enums';
import { Department } from '../departments/department.model';

@ObjectType()
export class Employee {
  @Field(() => Int)
  id!: number;

  @Field()
  firstName!: string;

  @Field()
  lastName!: string;

  @Field()
  fullName!: string;

  @Field()
  email!: string;

  @Field(() => Int)
  departmentId!: number;

  @Field(() => Department)
  department?: Department;

  @Field()
  title!: string;

  @Field(() => PayType)
  payType!: PayType;

  @Field(() => Int)
  annualSalaryCents!: number;

  @Field(() => Int)
  hourlyRateCents!: number;

  @Field()
  pensionOptIn!: boolean;

  @Field(() => Int)
  otherDeductionCents!: number;

  @Field({ description: 'YYYY-MM-DD' })
  hireDate!: string;

  @Field()
  active!: boolean;
}

@ObjectType()
export class SalaryChange {
  @Field(() => Int)
  id!: number;

  @Field({ description: 'YYYY-MM-DD' })
  effectiveDate!: string;

  @Field(() => PayType)
  payType!: PayType;

  @Field(() => Int)
  amountCents!: number;

  @Field()
  reason!: string;
}

@ObjectType()
export class EmployeePage {
  @Field(() => [Employee])
  items!: Employee[];

  @Field(() => Int)
  total!: number;

  @Field(() => Int)
  page!: number;

  @Field(() => Int)
  pageSize!: number;

  @Field(() => Int)
  totalPages!: number;
}

@InputType()
export class EmployeeFilterInput {
  @Field({ nullable: true, description: 'Matches name, email or title' })
  @IsOptional()
  @IsString()
  search?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  departmentId?: number;

  @Field({ nullable: true, description: 'true = active only, false = inactive only, omitted = all' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @Field(() => EmployeeSortField, { nullable: true, defaultValue: EmployeeSortField.NAME })
  @IsOptional()
  @IsEnum(EmployeeSortField)
  sortBy?: EmployeeSortField;

  @Field(() => SortDirection, { nullable: true, defaultValue: SortDirection.ASC })
  @IsOptional()
  @IsEnum(SortDirection)
  sortDir?: SortDirection;

  @Field(() => Int, { nullable: true, defaultValue: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @Field(() => Int, { nullable: true, defaultValue: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

@InputType()
export class EmployeeInput {
  @Field()
  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  @MaxLength(60)
  firstName!: string;

  @Field()
  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  @MaxLength(60)
  lastName!: string;

  @Field()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @Field(() => Int)
  @IsInt()
  departmentId!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;

  @Field(() => PayType)
  @IsEnum(PayType)
  payType!: PayType;

  @Field(() => Float, { description: 'Annual salary (SALARIED) or hourly rate (HOURLY) in USD' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive({ message: 'Salary must be greater than 0' })
  amount!: number;

  @Field(() => Float, { nullable: true, defaultValue: 0, description: 'Fixed monthly deduction in USD' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  otherDeduction?: number;

  @Field({ nullable: true, defaultValue: false })
  @IsOptional()
  @IsBoolean()
  pensionOptIn?: boolean;

  @Field({ description: 'YYYY-MM-DD, not in the future' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Hire date must be YYYY-MM-DD' })
  hireDate!: string;
}

@InputType()
export class RaiseInput {
  @Field(() => Float, { description: 'New annual salary or hourly rate in USD' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @Field()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Effective date must be YYYY-MM-DD' })
  effectiveDate!: string;

  @Field()
  @IsString()
  @IsNotEmpty({ message: 'Reason is required' })
  reason!: string;
}
