import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JoinResult, LiveRoomService, PublicLiveRoom, RosterEntry } from './live-room.service';
import { CreateLiveRoomDTO } from './dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller()
@UseGuards(JwtAuthGuard)
export class LiveRoomController {
  constructor(private readonly liveRoomService: LiveRoomService) {}

  @Post('community/:communityId/live-room')
  create(
    @Param('communityId') communityId: string,
    @Body() dto: CreateLiveRoomDTO,
    @CurrentUser() user: SafeUser,
  ): Promise<JoinResult> {
    return this.liveRoomService.create(communityId, dto, user.id);
  }

  @Get('community/:communityId/live-room')
  getActive(
    @Param('communityId') communityId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<PublicLiveRoom | null> {
    return this.liveRoomService.getActive(communityId, user.id);
  }

  @Get('live-room/:roomId/participants')
  getRoster(
    @Param('roomId') roomId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<RosterEntry[]> {
    return this.liveRoomService.getRoster(roomId, user.id);
  }

  @Post('live-room/:roomId/join')
  join(@Param('roomId') roomId: string, @CurrentUser() user: SafeUser): Promise<JoinResult> {
    return this.liveRoomService.join(roomId, user.id);
  }

  @Post('live-room/:roomId/leave')
  leave(@Param('roomId') roomId: string, @CurrentUser() user: SafeUser): Promise<string> {
    return this.liveRoomService.leave(roomId, user.id);
  }

  @Post('live-room/:roomId/raise-hand')
  raiseHand(@Param('roomId') roomId: string, @CurrentUser() user: SafeUser): Promise<string> {
    return this.liveRoomService.raiseHand(roomId, user.id);
  }

  @Post('live-room/:roomId/participants/:userId/promote')
  promote(
    @Param('roomId') roomId: string,
    @Param('userId') userId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<string> {
    return this.liveRoomService.promote(roomId, userId, user.id);
  }

  @Post('live-room/:roomId/participants/:userId/demote')
  demote(
    @Param('roomId') roomId: string,
    @Param('userId') userId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<string> {
    return this.liveRoomService.demote(roomId, userId, user.id);
  }

  @Post('live-room/:roomId/end')
  end(@Param('roomId') roomId: string, @CurrentUser() user: SafeUser): Promise<string> {
    return this.liveRoomService.end(roomId, user.id);
  }
}
