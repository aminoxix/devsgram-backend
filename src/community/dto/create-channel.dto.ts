import { IsString, Length, Matches } from 'class-validator';

export class CreateChannelDTO {
  @IsString()
  @Length(2, 40)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'name must be lowercase letters, numbers, and hyphens only',
  })
  name: string;
}
