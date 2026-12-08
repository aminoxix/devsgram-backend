import { ArrayMinSize, IsArray, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateConversationDTO {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  participantIds: string[];
}

export class SendMessageDTO {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  content: string;
}
