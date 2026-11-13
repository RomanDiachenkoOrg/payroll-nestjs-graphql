import { Field, Float, InputType, Int, ObjectType } from '@nestjs/graphql';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches } from 'class-validator';
import { TimesheetStatus } from '../common/enums';
import { Employee } from '../employees/employee.model';

@ObjectType()
export class Timesheet {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  employeeId!: number;

  @Field(() => Employee)
  employee?: Employee;

  @Field({ description: 'Monday of the week, YYYY-MM-DD' })
  weekStart!: string;

  @Field(() => TimesheetStatus)
  status!: TimesheetStatus;

  @Field(() => String, { nullable: true })
  rejectReason?: string | null;

  @Field(() => Date, { nullable: true })
  submittedAt?: Date | null;

  @Field(() => Date, { nullable: true })
  decidedAt?: Date | null;

  @Field(() => [Float], { description: 'Hours per day, Monday first (7 values)' })
  hours!: number[];

  @Field(() => Float)
  totalHours!: number;

  @Field(() => Float)
  overtimeHours!: number;
}

@InputType()
export class TimesheetFilterInput {
  @Field(() => TimesheetStatus, { nullable: true })
  @IsOptional()
  @IsEnum(TimesheetStatus)
  status?: TimesheetStatus;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  departmentId?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  employeeId?: number;
}

@InputType()
export class SaveTimesheetInput {
  @Field(() => Int, { nullable: true, description: 'Existing timesheet to update; omit to create' })
  @IsOptional()
  @IsInt()
  id?: number;

  @Field(() => Int, { nullable: true, description: 'Admins only; others always save their own timesheet' })
  @IsOptional()
  @IsInt()
  employeeId?: number;

  @Field({ description: 'Monday of the week, YYYY-MM-DD' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Week start must be YYYY-MM-DD' })
  weekStart!: string;

  @Field(() => [Float])
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @IsNumber({}, { each: true })
  hours!: number[];
}

@InputType()
export class RejectTimesheetInput {
  @Field(() => Int)
  @IsInt()
  id!: number;

  @Field()
  @IsString()
  @IsNotEmpty({ message: 'A reason is required when rejecting a timesheet' })
  reason!: string;
}
