import { IsEnum, IsNotEmpty, IsString, IsUrl } from 'class-validator';
import { StoryMediaType } from '@prisma/client';

export class CreateStoryDTO {
  @IsNotEmpty()
  @IsString()
  @IsUrl()
  mediaUrl: string;

  @IsNotEmpty()
  @IsEnum(StoryMediaType)
  mediaType: StoryMediaType;
}
