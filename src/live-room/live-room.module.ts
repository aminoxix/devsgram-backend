import { Module } from '@nestjs/common';
import { LiveRoomService } from './live-room.service';
import { LiveRoomController } from './live-room.controller';
import { CommunityModule } from 'src/community/community.module';

@Module({
  imports: [CommunityModule],
  providers: [LiveRoomService],
  controllers: [LiveRoomController],
})
export class LiveRoomModule {}
