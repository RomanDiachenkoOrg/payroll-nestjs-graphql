import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';
import { Role } from '../common/enums';

@ObjectType('User')
export class UserModel {
  @Field(() => Int)
  id!: number;

  @Field()
  email!: string;

  @Field(() => Role)
  role!: Role;

  @Field(() => Int, { nullable: true })
  employeeId!: number | null;

  @Field(() => Int, { nullable: true })
  departmentId!: number | null;

  @Field()
  active!: boolean;

  @Field(() => Date, { nullable: true })
  lastLoginAt?: Date | null;
}

@ObjectType()
export class AuthPayload {
  @Field({ description: 'JWT to send as "Authorization: Bearer <token>"' })
  accessToken!: string;

  @Field(() => UserModel)
  user!: UserModel;
}

@InputType()
export class LoginInput {
  @Field()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @Field()
  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  password!: string;
}
