import { IsNotEmpty, IsString, Length } from 'class-validator';

export class CreatePortfolioDTO {
  @IsNotEmpty()
  @IsString()
  @Length(1, 80)
  title: string;
}
