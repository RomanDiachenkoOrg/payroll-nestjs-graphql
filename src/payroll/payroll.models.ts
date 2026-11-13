import { Field, Float, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsOptional, Matches } from 'class-validator';
import { PayRunStatus, PayType } from '../common/enums';
import { Employee } from '../employees/employee.model';

@ObjectType()
export class Payslip {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  payRunId!: number;

  @Field(() => Int)
  employeeId!: number;

  @Field(() => Employee)
  employee?: Employee;

  @Field(() => PayType)
  payType!: PayType;

  @Field(() => Float)
  regularHours!: number;

  @Field(() => Float)
  overtimeHours!: number;

  @Field(() => Int)
  grossCents!: number;

  @Field(() => Int)
  taxCents!: number;

  @Field(() => Int)
  socialCents!: number;

  @Field(() => Int)
  pensionCents!: number;

  @Field(() => Int)
  otherCents!: number;

  @Field(() => Int)
  netCents!: number;

  @Field({ description: 'YYYY-MM-DD' })
  periodStart!: string;

  @Field({ description: 'YYYY-MM-DD' })
  periodEnd!: string;

  @Field({ description: 'YYYY-MM-DD' })
  payDate!: string;

  @Field(() => PayRunStatus)
  runStatus!: PayRunStatus;
}

@ObjectType()
export class PayRun {
  @Field(() => Int)
  id!: number;

  @Field()
  label!: string;

  @Field({ description: 'YYYY-MM-DD' })
  periodStart!: string;

  @Field({ description: 'YYYY-MM-DD' })
  periodEnd!: string;

  @Field({ description: 'YYYY-MM-DD' })
  payDate!: string;

  @Field(() => PayRunStatus)
  status!: PayRunStatus;

  @Field()
  locked!: boolean;

  @Field()
  createdAt!: Date;

  @Field(() => Date, { nullable: true })
  calculatedAt?: Date | null;

  @Field(() => Date, { nullable: true })
  approvedAt?: Date | null;

  @Field(() => Date, { nullable: true })
  paidAt?: Date | null;

  @Field(() => Int)
  employeeCount!: number;

  @Field(() => Int)
  grossCents!: number;

  @Field(() => Int)
  netCents!: number;

  @Field(() => [Payslip])
  payslips?: Payslip[];
}

@InputType()
export class CreatePayRunInput {
  @Field({ description: 'Pay period month, YYYY-MM' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Month must be YYYY-MM' })
  month!: string;

  @Field({ nullable: true, description: 'YYYY-MM-DD, defaults to the last day of the month' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pay date must be YYYY-MM-DD' })
  payDate?: string;
}
