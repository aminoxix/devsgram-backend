import { Controller, Get, UseGuards } from '@nestjs/common';
import { ChallengeService } from './challenge.service';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';

@Controller('leaderboard')
@UseGuards(JwtAuthGuard)
export class LeaderboardController {
  constructor(private readonly challengeService: ChallengeService) {}

  @Get()
  leaderboard() {
    return this.challengeService.leaderboard();
  }
}
