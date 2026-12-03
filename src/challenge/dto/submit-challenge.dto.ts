import { IsNotEmpty, IsString } from 'class-validator';

export class SubmitChallengeDTO {
  @IsString()
  @IsNotEmpty()
  code: string;
}
