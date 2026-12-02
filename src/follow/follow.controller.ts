import { Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { FollowService } from './follow.service';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller('user/:userId')
export class FollowController {
  constructor(private readonly followService: FollowService) {}

  @UseGuards(JwtAuthGuard)
  @Post('follow')
  follow(@Param('userId') userId: string, @CurrentUser() user: SafeUser) {
    return this.followService.follow(user.id, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('follow')
  unfollow(@Param('userId') userId: string, @CurrentUser() user: SafeUser) {
    return this.followService.unfollow(user.id, userId);
  }

  @Get('followers')
  followers(@Param('userId') userId: string) {
    return this.followService.followers(userId);
  }

  @Get('following')
  following(@Param('userId') userId: string) {
    return this.followService.following(userId);
  }
}
