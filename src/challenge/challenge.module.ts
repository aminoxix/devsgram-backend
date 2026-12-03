import { Module } from '@nestjs/common';
import { ChallengeService } from './challenge.service';
import { ChallengeController } from './challenge.controller';
import { LeaderboardController } from './leaderboard.controller';

@Module({
  providers: [ChallengeService],
  controllers: [ChallengeController, LeaderboardController],
})
export class ChallengeModule {}
