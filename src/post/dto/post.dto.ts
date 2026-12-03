import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class PostDTO {
  @IsOptional()
  id: string;

  @IsNotEmpty()
  title: string;

  @IsString()
  content: string;

  @IsOptional()
  @IsString()
  authorId?: string;

  @IsArray()
  assets: string[];

  @IsOptional()
  @IsArray()
  tags?: string[];

  @IsBoolean()
  published: boolean;
}
