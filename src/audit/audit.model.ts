import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

@ObjectType('AuditLog')
export class AuditLogEntry {
  @Field(() => Int)
  id!: number;

  @Field(() => Int, { nullable: true })
  userId!: number | null;

  @Field()
  actor!: string;

  @Field()
  action!: string;

  @Field()
  entity!: string;

  @Field(() => Int, { nullable: true })
  entityId!: number | null;

  @Field()
  details!: string;

  @Field()
  createdAt!: Date;
}

@InputType()
export class AuditFilterInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  action?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  entity?: string;

  @Field({ nullable: true, description: 'Substring of the user email' })
  @IsOptional()
  @IsString()
  actor?: string;

  @Field(() => Int, { nullable: true, defaultValue: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
