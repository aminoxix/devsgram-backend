import { IsOptional, IsString, Length } from 'class-validator';

export class CreateLiveRoomDTO {
  @IsOptional()
  @IsString()
  @Length(1, 100)
  title?: string;
}
