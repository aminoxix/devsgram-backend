import { Module } from '@nestjs/common';
import { ReelService } from './reel.service';
import { ReelController } from './reel.controller';

@Module({
  providers: [ReelService],
  controllers: [ReelController],
})
export class ReelModule {}
