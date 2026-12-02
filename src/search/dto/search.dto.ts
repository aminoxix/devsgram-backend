import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SearchQueryDTO {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}
