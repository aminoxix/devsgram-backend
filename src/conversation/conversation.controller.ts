import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { CreateConversationDTO, SendMessageDTO } from './dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller('conversation')
@UseGuards(JwtAuthGuard)
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Get()
  listMine(@CurrentUser() user: SafeUser) {
    return this.conversationService.listMine(user.id);
  }

  @Post()
  findOrCreate(@Body() dto: CreateConversationDTO, @CurrentUser() user: SafeUser) {
    return this.conversationService.findOrCreate(user.id, dto.participantIds);
  }

  @Get(':conversationId/messages')
  listMessages(
    @Param('conversationId') conversationId: string,
    @CurrentUser() user: SafeUser,
  ) {
    return this.conversationService.listMessages(conversationId, user.id);
  }

  @Post(':conversationId/message')
  sendMessage(
    @Param('conversationId') conversationId: string,
    @Body() dto: SendMessageDTO,
    @CurrentUser() user: SafeUser,
  ) {
    return this.conversationService.sendMessage(conversationId, user.id, dto);
  }
}
