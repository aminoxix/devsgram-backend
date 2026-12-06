import { IsNotEmpty, IsOptional, IsString, IsUrl, Length } from 'class-validator';

export class CreateReelDTO {
  @IsNotEmpty()
  @IsString()
  @IsUrl()
  videoUrl: string;

  @IsOptional()
  @IsString()
  @IsUrl()
  thumbnailUrl?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  caption?: string;
}
