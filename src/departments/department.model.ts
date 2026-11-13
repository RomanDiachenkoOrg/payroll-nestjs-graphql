import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

@ObjectType()
export class Department {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field()
  costCenter!: string;

  @Field(() => Int, { description: 'Number of active employees' })
  activeEmployees!: number;

  @Field(() => Int, { description: 'Number of employees including inactive ones' })
  totalEmployees!: number;

  @Field()
  createdAt!: Date;
}

@InputType()
export class DepartmentInput {
  @Field()
  @IsString()
  @IsNotEmpty({ message: 'Name is required' })
  @MaxLength(80)
  name!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  costCenter?: string;
}
