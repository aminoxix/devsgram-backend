import { IsEmail, IsNotEmpty, IsOptional, IsString, Length } from 'class-validator';

export class SignupUserDTO {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  password: string;

  @IsOptional()
  @IsString()
  username?: string;
}

export class LoginUserDTO {
  // Email or username -- AuthService matches either field in one query
  // rather than guessing which kind this is, so a single field covers both
  // without the client declaring one. There's no username format spec to
  // validate against (SignupUserDTO.username has none either), but a
  // length bound still rejects degenerate input (empty/whitespace-only,
  // a multi-KB string) before it reaches the DB, same as @IsEmail() used
  // to for the old email-only field.
  @IsNotEmpty()
  @IsString()
  @Length(1, 254)
  identifier: string;

  @IsNotEmpty()
  password: string;
}
