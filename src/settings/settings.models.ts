import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsInt, IsOptional, Max, Min, ValidateNested } from 'class-validator';

@ObjectType()
export class TaxBracket {
  @Field(() => Int)
  lowerCents!: number;

  @Field(() => Int, { nullable: true, description: 'null = no upper limit' })
  upperCents!: number | null;

  @Field(() => Int, { description: 'Basis points, 1500 = 15%' })
  rateBp!: number;
}

@ObjectType()
export class PayrollRates {
  @Field(() => [TaxBracket])
  brackets!: TaxBracket[];

  @Field(() => Int)
  socialBp!: number;

  @Field(() => Int)
  pensionBp!: number;
}

@ObjectType()
export class DeductionType {
  @Field(() => Int)
  id!: number;

  @Field()
  code!: string;

  @Field()
  name!: string;

  @Field()
  kind!: string;

  @Field(() => Int)
  rateBp!: number;

  @Field()
  description!: string;
}

@InputType()
export class TaxBracketInput {
  @Field(() => Int)
  @IsInt()
  @Min(0)
  lowerCents!: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  upperCents?: number | null;

  @Field(() => Int)
  @IsInt()
  @Min(0)
  @Max(10000)
  rateBp!: number;
}

@InputType()
export class UpdateRatesInput {
  @Field(() => [TaxBracketInput])
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TaxBracketInput)
  brackets!: TaxBracketInput[];

  @Field(() => Int)
  @IsInt()
  @Min(0)
  @Max(10000)
  socialBp!: number;

  @Field(() => Int)
  @IsInt()
  @Min(0)
  @Max(10000)
  pensionBp!: number;
}
