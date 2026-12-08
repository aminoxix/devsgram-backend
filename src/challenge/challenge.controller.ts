import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ChallengeService } from './challenge.service';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';
import { SubmitChallengeDTO } from './dto';

@Controller('challenge')
@UseGuards(JwtAuthGuard)
export class ChallengeController {
  constructor(private readonly challengeService: ChallengeService) {}

  @Get('today')
  today(@CurrentUser() user: SafeUser) {
    return this.challengeService.today(user.id);
  }

  @Post(':id/submit')
  submit(
    @Param('id') id: string,
    @Body() dto: SubmitChallengeDTO,
    @CurrentUser() user: SafeUser,
  ) {
    return this.challengeService.submit(id, user.id, dto.code);
  }
}
