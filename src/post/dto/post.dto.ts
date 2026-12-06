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

  // Set to post into a community channel instead of the public feed.
  // PostService verifies the author is a member of that channel's
  // community before accepting it.
  @IsOptional()
  @IsString()
  channelId?: string;
}
